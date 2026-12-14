# frozen_string_literal: true

# RESTful JSON API to query for short form actions
class Api::V1::ShortFormController < ApiController
  include ClerkOrDeviseAuth
  include HousingCounselorSession

  class ApplicantContactUnavailableError < StandardError; end

  rescue_from HousingCounselorSession::VerificationUnavailableError do
    end_hc_session
    render json: { error: 'hc_session_ended' }, status: :unauthorized
  end
  rescue_from HousingCounselorSession::AccessDeniedError do
    end_hc_session
    render json: { error: 'hc_session_ended' }, status: :forbidden
  end

  before_action :authenticate_user!,
                only: %i[
                  show_application
                  update_application
                  delete_application
                ]
  # With the Clerk and required logins flags on, guests can't use any of the application.
  before_action :require_sign_in!,
                only: %i[
                  submit_application
                  upload_proof
                  delete_proof
                  validate_household
                  lending_institutions
                  lending_institutions_dalp
                ]
  before_action :reverify_hc_session!, only: %i[
    submit_application update_application claim_submitted_application
    delete_application upload_proof delete_proof
  ]
  # Must run after reverify_hc_session!, so a delegated submit whose Clerk lookup
  # fails ends the HC session instead of returning this generic 503.
  # With the Clerk flag on, a signed-in user's submit needs a Salesforce contact id.
  # TODO(DAH-4366): CLERK MIGRATION - DEVISE TECH DEBT TO REMOVE
  before_action :authenticate_submit!, only: :submit_application

  def validate_household
    response = Force::ShortFormService.check_household_eligibility(
      params[:listing_id],
      eligibility_params,
    )
    render json: response
  end

  ####### - File upload functions
  def upload_proof
    # get rid of any previous uploads for this preference
    # (e.g. from an abandoned session or if you unchecked the box)
    destroy_files_for_listing_preference
    @uploaded_file = UploadedFile.create_and_resize(uploaded_file_attrs)
    if @uploaded_file
      render json: {
        success: true,
        created_at: @uploaded_file.created_at,
        name: @uploaded_file.name,
      }
    else
      render json: { success: false, errors: @uploaded_file.errors.messages }
    end
  end

  def delete_proof
    success = destroy_files_for_listing_preference
    if success
      render json: { success: true }
    else
      render json: { success: false, errors: 'not found' }
    end
  end

  ####### - Short Form Application RESTful actions
  def show_application
    @application = Force::ShortFormService.get(params[:id])
    return render_unauthorized_error unless user_can_access?(@application)

    map_listing_to_application
    render json: { application: @application }
  end

  def show_listing_application_for_user
    return render json: { application: {} } unless current_user.present?

    find_listing_application
    find_application_files
    render json: {
      application: @application,
      files: @files,
    }
  end

  def submit_application
    # TODO: remove hotfix for preventing POST autosaves that don't come from
    # the initial entry into the application Name page
    return if params['autosave'] == 'true' && params['initialSave'] != 'true'

    response =
      Force::ShortFormService.create_or_update(application_payload, applicant_attrs)
    if response.present?
      Rails.logger.info(
        'ShortFormController#submit_application: ' \
        "locale='#{params[:locale]}', " \
        "listingID='#{params.dig('application', 'listingID')}', " \
        "lotteryNumber='#{response['lotteryNumber']}'",
      )
      process_submit_app_response(response)
      render json: response
    else
      # handles rare case where salesforce returns a 200 OK with a blank response
      # only seen on QA and full
      render json: { error: 'Empty Response from Salesforce' }, status: 500
    end
  rescue Faraday::ClientError => e
    handle_submit_error(e)
  end

  def update_application
    return if params['autosave'] == 'true' && autosave_disabled

    @application = Force::ShortFormService.get(application_params[:id])
    return render_unauthorized_error unless user_can_access?(@application)
    return render_unauthorized_error unless draft?(@application)

    # calls same underlying method for submit
    submit_application
  end

  def claim_submitted_application
    @application = Force::ShortFormService.get(application_params[:id])
    return render_unauthorized_error unless user_can_claim?(@application)

    # calls same underlying method for submit
    submit_application
  end

  def delete_application
    @application = Force::ShortFormService.get(params[:id])
    return render_unauthorized_error unless user_can_access?(@application)
    return render_unauthorized_error unless draft?(@application)

    # current user may be the applicant or a delegated housing counselor
    # we want a record of who deleted the application
    begin
      result =
        Force::ShortFormService.delete(
          params[:id],
          current_user.salesforce_contact_id,
        )
    rescue StandardError => e
      Rails.logger.error(
        'ShortFormController#delete_application failed: ' \
        "applicationId='#{params[:id]}', " \
        "salesforceContactId='#{current_user.salesforce_contact_id}', " \
        "error='#{e.class}: #{e.message}'",
      )
      raise
    end
    Rails.logger.info(
      'ShortFormController#delete_application: ' \
      "applicationId='#{params[:id]}', " \
      "#{current_user.salesforce_contact_id}",
    )
    render json: result
  end

  def lending_institutions
    lending_institutions = Force::ShortFormService.lending_institutions
    render json: lending_institutions
  end

  def lending_institutions_dalp
    lending_institutions = Force::ShortFormService.lending_institutions_dalp
    render json: lending_institutions
  end

  def files
    uploaded_files = Force::ShortFormService.files(params[:id])
    local_files = UploadedFile.where(application_id: params[:id])
    status = uploaded_files.size == local_files.size ? 'uploaded' : 'missing'
    render json: { status: status }
  end

  private

  # With the Clerk flag off (Devise), guests can still apply:
  # required logins is Clerk-only.
  # TODO(DAH-4366): CLERK MIGRATION - DEVISE TECH DEBT TO REMOVE (drop clerk_auth?)
  def require_sign_in!
    return unless clerk_auth? && !current_user
    return unless ClerkOrDeviseAuth.required_logins?(request.remote_ip)

    render json: { message: 'Sign in required' }, status: :unauthorized
  end

  def authenticate_submit!
    # guests can submit (unless require_sign_in! stopped them)
    return unless clerk_auth? && current_user
    return if current_user.salesforce_contact_id.present?

    # Without a contact id Salesforce would file the application unlinked from the
    # user. Usually a Clerk outage, where retrying works. A user with no profile
    # can't get here: the Angular route guard sends them to add-profile first.
    # A 5xx shows the generic error alert in Angular.
    render json: { message: 'Missing Salesforce contact ID' },
           status: :service_unavailable
  end

  def process_submit_app_response(response)
    attach_files_and_send_confirmation(response)
    return unless current_user && application_complete

    delete_draft_application(application_params[:listingID])
  end

  def autosave_disabled
    ENV['AUTOSAVE'] == 'false'
  end

  def application_complete
    application_params[:status] == 'submitted'
  end

  def delete_draft_application(listing_id)
    applications = Force::ShortFormService.get_for_user(user_contact_id)

    duplicate_draft_applications = applications.select do |app|
      app['listingID'] == listing_id && app['status'].casecmp('draft').zero?
    end

    duplicate_draft_applications.each do |app|
      Force::ShortFormService.delete(app['id'], current_user.salesforce_contact_id)
    end
  end

  def attach_files_and_send_confirmation(response)
    email_draft_link(response) if first_time_draft?
    if draft_application? && user_signed_in?
      attach_temp_files_to_user
    elsif initial_submission?
      send_attached_files(response.try(:[], 'id'))
      send_submit_app_confirmation(response)
    end
  end

  def draft_application?
    application_params[:status].casecmp('draft').zero?
  end

  def first_time_draft?
    draft_application? && !application_params['id']
  end

  def initial_submission?
    return false if params[:action].to_s == 'claim_submitted_application'

    application_params[:status] == 'submitted'
  end

  def send_attached_files(application_id)
    if user_signed_in?
      files = UploadedFile.where(
        user_id: file_owner_ids,
        listing_id: application_params[:listingID],
      )
    else
      upload_params = uploaded_file_params.merge(
        user_id: nil,
        listing_id: application_params[:listingID],
      )
      files = UploadedFile.where(upload_params)
    end
    files.each do |file|
      Rails.logger.info(
        'ShortFormController#send_attached_files: [' \
        "'#{application_id}', " \
        "'#{file.id}'" \
        ']',
      )
    end
    Force::ShortFormService.queue_file_attachments(application_id, files)
  end

  # A draft started under Devise has its files under the Devise user id: also look
  # those up, linked to the Clerk user by Salesforce contact id. Loading, replacing,
  # and submitting files must all use this, or a resumed draft hides its proofs and
  # submits replaced ones.
  # TODO(DAH-4366): CLERK MIGRATION - DEVISE TECH DEBT TO REMOVE
  def file_owner_ids
    @file_owner_ids ||=
      if acting_for_applicant?
        [applicant_web_app_id, *devise_user_ids_for(user_contact_id)]
      elsif clerk_user_with_contact_id?
        devise_ids = devise_user_ids_for(current_user.salesforce_contact_id)
        [current_user.id, *devise_ids]
      else
        current_user.id
      end
  end

  # Proofs belong to the application's owner, so a counselor's uploads are
  # stored under the applicant they act for.
  def file_owner_id
    acting_for_applicant? ? applicant_web_app_id : current_user.id
  end

  # The id the applicant's own uploads are stored under: their last web save
  # wrote it to the Contact.
  def applicant_web_app_id
    web_app_id = applicant_contact['webAppID']
    return web_app_id if web_app_id.present?

    raise HousingCounselorSession::VerificationUnavailableError
  end

  def clerk_user_with_contact_id?
    current_user.is_a?(ClerkService::User) && current_user.salesforce_contact_id.present?
  end

  def devise_user_ids_for(contact_id)
    User.where(salesforce_contact_id: contact_id).pluck(:id).map(&:to_s)
  end

  def attach_temp_files_to_user
    files = UploadedFile.where(uploaded_file_params)
    files.update_all(user_id: file_owner_id)
  end

  def send_submit_app_confirmation(response)
    listing_id = application_params[:listingID]
    Rails.logger.info(
      'ShortFormController#send_submit_app_confirmation: ' \
      "Sending email from messaging service for #{listing_id}",
    )
    DahliaBackend::MessageService.send_application_confirmation(
      application_params,
      response,
      params[:locale],
    )
  end

  def email_draft_link(response)
    Emailer.draft_application_saved(
      locale: params[:locale],
      email: application_params[:primaryApplicant][:email],
      listing_id: application_params[:listingID],
      first_name: response['primaryApplicant']['firstName'],
      last_name: response['primaryApplicant']['lastName'],
    ).deliver_later
  end

  def map_listing_to_application
    listing = Force::ListingService.listing(@application['listingID'])
    @application['listing'] = listing
  end

  def find_listing_application
    opts = {
      contact_id: user_contact_id,
      listing_id: params[:listing_id],
      autofill: params[:autofill],
    }
    @application = Force::ShortFormService.find_listing_application(opts)
  end

  def find_application_files
    @files = UploadedFile.where(
      user_id: file_owner_ids,
      listing_id: params[:listing_id],
    )
  end

  def user_can_access?(application)
    return false if application.empty?

    return false if user_contact_id.blank?

    Force::ShortFormService.user_owns_app?(user_contact_id, application)
  end

  def user_can_claim?(application)
    # check if they are claiming a submitted application with a newly created account;
    # current session key should match the session that was used to create the application
    uid = params[:temp_session_id]
    Force::ShortFormService.can_claim?(uid, application)
  end

  def draft?(application)
    Force::ShortFormService.draft?(application)
  end

  def render_unauthorized_error
    render json: { error: 'unauthorized' }, status: 401
  end

  def handle_submit_error(e)
    if e.message.include?('APEX_ERROR') && e.message.exclude?('UNABLE_TO_LOCK_ROW')
      return render_err(e, status: 500, external_capture: true)
    end

    raise e.class, e.message
  end

  def applicant_attrs
    return delegated_applicant_attrs if acting_for_applicant?

    attrs = { contactId: user_contact_id, webAppID: current_user_id }
    return attrs unless current_user.present? && hc_session_feature_enabled?

    attrs.merge(housingCounselingAgencyId: own_contact['housingCounselingAgencyId'])
  end

  def delegated_applicant_attrs
    contact = applicant_contact
    {
      contactId: user_contact_id,
      webAppID: applicant_web_app_id,
      housingCounselingAgencyId: contact['housingCounselingAgencyId'],
    }
  end

  def own_contact
    contact = Force::AccountService.get(user_contact_id)
    return contact if contact.present?

    raise ApplicantContactUnavailableError
  end

  # Salesforce blanks Contact fields that /shortForm omits, so these are sent
  # back from the applicant's stored Contact. Losing housingCounselingAgencyId
  # would revoke the counselor's access on their first save.
  def applicant_contact
    @applicant_contact ||= Force::AccountService.get(user_contact_id)
    return @applicant_contact if @applicant_contact.present?

    raise HousingCounselorSession::VerificationUnavailableError
  end

  def acting_for_applicant?
    current_user.present? && current_hc_session!.present?
  end

  def application_payload
    return application_params unless current_user.present? && hc_session_feature_enabled?

    contact_id = current_user.salesforce_contact_id
    application_params.merge(submittedBy: contact_id, submittedById: contact_id)
  end

  def user_contact_id
    if current_user
      # app_id is applicant contact id
      current_hc_session!&.dig(:app_id) || current_user.salesforce_contact_id
    elsif unconfirmed_user_with_temp_session_id
      @unconfirmed_user.salesforce_contact_id
    end
  end

  def unconfirmed_user_with_temp_session_id
    return false if params[:temp_session_id].blank?

    @unconfirmed_user = User.find_by_temp_session_id(params[:temp_session_id])
    return unless @unconfirmed_user

    params.delete :temp_session_id
    @unconfirmed_user.update(temp_session_id: nil)
  end

  def current_user_id
    if current_user
      current_user.id
    elsif @unconfirmed_user
      @unconfirmed_user.id
    end
  end

  def destroy_files_for_listing_preference
    file_params = {
      session_uid: uploaded_file_params[:session_uid],
      listing_id: uploaded_file_params[:listing_id],
      listing_preference_id: uploaded_file_params[:listing_preference_id],
      document_type: uploaded_file_params[:document_type],
    }
    %i[address rent_burden_index].each do |field|
      file_params[field] = uploaded_file_params[field] if uploaded_file_params[field]
    end
    rent_burden_type = uploaded_file_params[:rent_burden_type]
    if user_signed_in?
      file_params.delete(:session_uid)
      file_params[:user_id] = file_owner_ids
    end
    uploaded_files = UploadedFile.where(file_params)
    uploaded_files = uploaded_files.send(rent_burden_type) if rent_burden_type
    uploaded_files.destroy_all
  end

  def eligibility_params
    params.require(:eligibility)
          .permit(%i[householdsize incomelevel childrenUnder6])
          .to_h
  end

  def uploaded_file_params
    params.require(:uploaded_file)
          .permit(%i[file session_uid listing_id listing_preference_id
                     document_type address rent_burden_type rent_burden_index])
          .to_h
  end

  def application_params
    params.require(:application)
          .permit(
            :id,
            :applicationLanguage,
            {
              primaryApplicant: %i[
                contactId
                appMemberId
                language
                phone
                firstName
                lastName
                middleName
                noPhone
                phoneType
                additionalPhone
                alternatePhone
                alternatePhoneType
                email
                noEmail
                noAddress
                hasAltMailingAddress
                workInSf
                languageOther
                gender
                genderOther
                primaryLanguage
                otherLanguage
                raceEthnicity
                asianOther
                blackOther
                indigenousOther
                latinoOther
                menaOther
                pacificIslanderOther
                whiteOther
                sexualOrientation
                sexualOrientationOther
                isVeteran
                indigenousCentralSouthAmericaGroup
                indigenousNativeAmericanGroup
                hiv
                dob
                address
                city
                state
                zip
                mailingAddress
                mailingCity
                mailingState
                mailingZip
                preferenceAddressMatch
                xCoordinate
                yCoordinate
                whichComponentOfLocatorWasUsed
                candidateScore
                hasCompletedHomebuyerEducation
                isFirstTimeHomebuyer
                hasMinimumCreditScore
                hasLoanPreapproval
                isSFUSDEmployee
                jobClassification
                isPlusHousingProgramParticipant
              ],
            },
            {
              alternateContact: %i[
                appMemberId
                language
                alternateContactType
                alternateContactTypeOther
                firstName
                lastName
                agency
                phone
                email
                languageOther
                mailingAddress
                mailingCity
                mailingState
                mailingZip
              ],
            },
            {
              householdMembers: %i[
                appMemberId
                firstName
                lastName
                middleName
                hasSameAddressAsApplicant
                noAddress
                workInSf
                relationship
                dob
                address
                city
                state
                zip
                preferenceAddressMatch
                xCoordinate
                yCoordinate
                whichComponentOfLocatorWasUsed
                candidateScore
                isVeteran
              ],
            },
            :listingID,
            {
              shortFormPreferences: %i[
                listingPreferenceID
                recordTypeDevName
                appMemberID
                certificateNumber
                naturalKey
                preferenceProof
                optOut
                individualPreference
                shortformPreferenceID
                address
                city
                state
                zip
              ],
            },
            :answeredCommunityScreening,
            :adaPrioritiesSelected,
            :householdVouchersSubsidies,
            :referral,
            :hasPublicHousing,
            :hasMilitaryService,
            :hasDevelopmentalDisability,
            :annualIncome,
            :monthlyIncome,
            :totalMonthlyRent,
            :agreeToTerms,
            :applicationSubmissionType,
            :applicationSubmittedDate,
            :status,
            :externalSessionId,
            :formMetadata,
            :hasCompletedHomebuyerEducation,
            :isFirstTimeHomebuyer,
            :hasMinimumCreditScore,
            :hasLoanPreapproval,
            :lendingAgent,
            :homebuyerEducationAgency,
            :isNonPrimaryMemberVeteran,
            :plusHousingProgramNumber,
          )
          .to_h
  end

  def uploaded_file_attrs
    attrs = {
      session_uid: uploaded_file_params[:session_uid],
      listing_id: uploaded_file_params[:listing_id],
      listing_preference_id: uploaded_file_params[:listing_preference_id],
      document_type: uploaded_file_params[:document_type],
      file: uploaded_file_params[:file],
      name: uploaded_file_params[:file].original_filename,
      content_type: uploaded_file_params[:file].content_type,
      address: uploaded_file_params[:address],
      rent_burden_type: uploaded_file_params[:rent_burden_type],
      rent_burden_index: uploaded_file_params[:rent_burden_index],
    }
    attrs[:user_id] = file_owner_id if user_signed_in?
    attrs
  end
end
