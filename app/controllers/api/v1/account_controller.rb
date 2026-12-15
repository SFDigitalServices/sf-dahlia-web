# frozen_string_literal: true

# RESTful JSON API to retrieve data for My Account
class Api::V1::AccountController < ApiController
  include Clerk::Authenticatable
  include HousingCounselorSession

  rescue_from HousingCounselorSession::VerificationUnavailableError do
    render json: { error: 'unauthorized' }, status: :unauthorized
  end
  rescue_from HousingCounselorSession::AccessDeniedError do
    render json: { error: 'forbidden' }, status: :forbidden
  end

  before_action :authenticate_user!, except: %i[confirm check_account]
  before_action :reject_write_while_delegated,
                only: %i[update create_profile update_housing_counselor]
  before_action :reject_housing_counselor_email_change, only: %i[update]
  before_action :reject_housing_counselor_self_share, only: %i[update_housing_counselor]
  before_action :reject_housing_counselor_agency_change, only: %i[update]

  def my_applications
    contact_id = effective_contact_id.presence
    unless contact_id
      render json: { error: 'Could not get Salesforce contact ID' }, status: :not_found
      return
    end

    applications = map_listings_to_applications(current_user_applications(contact_id))
    render json: { applications: }
  end

  def update
    contact = account_params

    unless AccountValidationService.valid_dob?(account_params[:DOB])
      render json: { error: 'Invalid DOB' }, status: :unprocessable_entity
      return
    end

    contact[:contactID] = current_user.salesforce_contact_id
    contact[:webAppID] = current_user.id
    salesforce_contact = Force::AccountService.create_or_update(contact.as_json)
    begin
      if current_user.is_a?(ClerkService::User)
        Emailer.account_update(current_user).deliver_now
      else
        Emailer.account_update(current_user).deliver_later
      end
    rescue StandardError => e
      Sentry.capture_exception(e)
    end
    render json: { contact: salesforce_contact }
  end

  def profile
    delegated_contact_id = current_hc_session!&.dig(:app_id)
    contact_id = (delegated_contact_id || current_user.salesforce_contact_id).presence
    contact = contact_id &&
              Force::AccountService.get(contact_id, { user_token_validation: true })
    if contact.blank?
      render json: { error: 'Could not get Salesforce contact ID' }, status: :not_found
      return
    end

    render json: {
      success: true,
      data: contact.merge(
        'id' => current_user.id,
        'uid' => contact['email'],
        'isDelegated' => delegated_contact_id.present?,
      ),
    }
  end

  def create_profile
    contact_params =
      params.require(:contact).permit(:firstName, :middleName, :lastName, :DOB)
    unless AccountValidationService.valid_dob?(contact_params[:DOB])
      render json: { error: 'User has invalid DOB' }, status: :unprocessable_entity
      return
    end

    email = current_user.email
    if email.blank?
      render json: { error: 'User has missing email' }, status: :unprocessable_entity
      return
    end

    contact = contact_params.as_json.merge(
      'email' => email,
      'webAppID' => current_user.id,
    )
    salesforce_contact = Force::AccountService.create_or_update(contact)
    contact_id = salesforce_contact.present? ? salesforce_contact['contactId'] : nil
    if contact_id.blank?
      render json: { error: 'User has missing Salesforce contact ID' },
             status: :bad_gateway
      return
    end

    ClerkService.store_salesforce_contact_id(current_user.id, contact_id)
    render json: { contact: salesforce_contact }
  end

  def update_housing_counselor
    contact = account_params
    access = contact[:housingCounselingAgencyId].presence
    agency_id = access
    # If no agency id exists, get the current agency id from Salesforce for the revoke emails
    unless agency_id
      current_agency = Force::AccountService.get(current_user.salesforce_contact_id)
      agency_id = current_agency && current_agency['housingCounselingAgencyId']
    end

    contact[:contactID] = current_user.salesforce_contact_id
    contact[:webAppID] = current_user.id
    salesforce_contact = Force::AccountService.create_or_update(contact.as_json)

    DahliaBackend::MessageService.send_housing_counselor_access(
      housing_counselor_action: access ? 'ACCESS_GRANTED' : 'ACCESS_REVOKED',
      contact_id: current_user.salesforce_contact_id,
      agency_id: agency_id,
    )

    render json: { contact: salesforce_contact }
  end

  def check_account
    if User.find_by_email(params[:email]&.downcase)
      render json: { account_exists: true }
    else
      render json: { account_exists: false }
    end
  end

  # this method is probably not used anywhere
  def confirm
    unless Rails.env.development? || ENV['SAUCE_URL']
      return render plain: 'Forbidden', status: 403
    end

    user = User.find_by_email(params[:email])
    if user
      user.confirm
      render plain: 'OK'
    else
      render plain: 'User not found'
    end
  end

  private

  # Authentication for #my_applications stays whatever it already is
  # (Devise, unchanged) - this only adds "and if that signed-in user is
  # also a housing counselor per their hc_session cookie, use the
  # delegated applicant's contact instead of their own."
  def current_user_applications(contact_id)
    Force::ShortFormService.get_for_user(contact_id)
  end

  # The applicant contact ID a housing counselor is currently delegated
  # access to, per their hc_session cookie, or the signed-in user's own
  # contact ID otherwise. current_hc_session! raises rather than silently
  # falling back to the signed-in user's own contact ID when an hc_session
  # cookie exists but access could not be confirmed - either because
  # Salesforce/Clerk couldn't be reached, or because Salesforce explicitly
  # denied access. Neither case should be treated the same as "no delegated
  # session."
  def effective_contact_id
    current_hc_session!&.dig(:app_id) || current_user.salesforce_contact_id
  end

  # HC delegate access only ever grants read access to the applicant's data
  # (see #profile). Write actions must stay blocked while delegated: the
  # account-settings form is hydrated from #profile. An hc_session that can't
  # be bound to a Clerk session is treated the same way, since the form may
  # still hold applicant data.
  def reject_write_while_delegated
    return unless current_hc_session! || hc_session_unbound?

    render json: { error: 'forbidden' }, status: :forbidden
  end

  def reject_housing_counselor_email_change
    return unless hc_session_feature_enabled?
    return unless changes_stored_email?
    return unless signed_in_as_housing_counselor?

    render json: { error: 'forbidden' }, status: :forbidden
  end

  def reject_housing_counselor_agency_change
    return unless hc_session_feature_enabled?
    return unless changes_stored_agency?
    return unless signed_in_as_housing_counselor?

    render json: { error: 'forbidden' }, status: :forbidden
  end

  # A missing agency counts as blank: Salesforce /Person blanks fields the request
  # leaves out, so leaving it out would clear a stored agency.
  def changes_stored_agency?
    return false if current_user.salesforce_contact_id.blank?

    account_params[:housingCounselingAgencyId].to_s != stored_contact_agency.to_s
  end

  def stored_contact_agency
    stored_contact&.dig('housingCounselingAgencyId')
  end

  def reject_housing_counselor_self_share
    return unless hc_session_feature_enabled?
    return unless signed_in_as_housing_counselor?

    render json: { error: 'forbidden' }, status: :forbidden
  end

  # Only a value that differs from the stored Salesforce email (the record this request
  # overwrites) is a change. A blank or missing email counts: Salesforce /Person blanks
  # fields the request leaves out, so either would clear the stored email.
  def changes_stored_email?
    return false if current_user.salesforce_contact_id.blank?

    !account_params[:email].to_s.casecmp?(stored_contact_email.to_s)
  end

  def stored_contact_email
    stored_contact&.dig('email')
  end

  # The email and agency guards both compare against this record on every settings
  # save, so it is fetched from Salesforce once per request.
  def stored_contact
    return @stored_contact if defined?(@stored_contact)

    @stored_contact = Force::AccountService.get(current_user.salesforce_contact_id)
  end

  def signed_in_as_housing_counselor?
    return @signed_in_as_housing_counselor if defined?(@signed_in_as_housing_counselor)

    @signed_in_as_housing_counselor =
      Force::HousingCounselorService.housing_counselor?(
        current_user.salesforce_contact_id,
      )
  end

  def authenticate_user!(*)
    return authenticate_clerk_or_devise_user!(*) if action_name == 'update'
    return super unless %w[profile create_profile
                           update_housing_counselor my_applications].include?(action_name)

    @clerk_user_id = clerk&.user_id
    if @clerk_user_id.blank?
      # my_applications accepts either credential while the Clerk flag rolls out:
      # use the Clerk session when one is present, otherwise fall back to Devise.
      return super if action_name == 'my_applications'

      return render json: { error: 'Invalid Clerk session' }, status: :unauthorized
    end

    require_salesforce_contact_id! if action_name == 'update_housing_counselor'
  end

  def require_salesforce_contact_id!
    return if current_user.salesforce_contact_id.present?

    render json: { error: 'Could not get Salesforce contact ID' }, status: :not_found
  end

  def authenticate_clerk_or_devise_user!(*)
    clerk_user_id = clerk&.user_id
    return method(:authenticate_user!).super_method.call(*) if clerk_user_id.blank?

    @clerk_user_id = clerk_user_id
    require_salesforce_contact_id!
  end

  def current_user
    return super if @clerk_user_id.blank?

    @current_user ||= ClerkService::User.new(@clerk_user_id)
  end

  def map_listings_to_applications(applications)
    listing_ids = applications.collect { |a| a['listingID'] }.uniq.sort
    listings = Force::ListingService.listings(ids: listing_ids.join(','))
    applications.each do |app|
      app['listing'] = listings.find { |l| l['listingID'] == app['listingID'] }
    end
  end

  def account_params
    params
      .require(:contact)
      .permit(
        :firstName,
        :middleName,
        :lastName,
        :DOB,
        :email,
        :phone,
        :phoneType,
        :alternatePhone,
        :alternatePhoneType,
        :housingCounselingAgencyId,
      )
  end
end
