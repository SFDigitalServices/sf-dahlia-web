require 'rails_helper'

RSpec.describe Api::V1::AccountController, type: :controller do
  let(:user) { create(:user) }
  let(:clerk_sid) { 'sess_current' }
  let(:counselor_clerk_user_id) { 'user_counselor' }

  def stub_clerk(user_id:, sid: clerk_sid)
    allow(controller).to receive(:clerk)
      .and_return(double(user_id:, session: { 'sub' => user_id, 'sid' => sid }.compact))
  end

  before do
    stub_const('JsonWebTokenService::SECRET_KEY', 'test_secret')
    stub_const('JsonWebTokenService::ALGORITHM', 'HS256')
    stub_const('JsonWebTokenService::ALLOWED_ALGORITHMS', ['HS256'])

    # The whole housing-counselor feature stays behind an Unleash flag in
    # production (off by default - see spec_helper.rb); turn it on here so
    # the delegation examples below exercise the real behavior. The
    # flag-off behavior itself is covered under 'when the feature flag is
    # disabled'.
    allow(Rails.configuration.unleash).to receive(:is_enabled?)
      .with(HousingCounselorSession::FEATURE_FLAG).and_return(true)
    allow(ClerkService).to receive(:revoke_session)

    allow(Force::AccountService).to receive(:create_or_update)
    allow(Emailer).to receive_message_chain(:account_update, :deliver_later)
    allow(DahliaBackend::MessageService).to receive(:send_housing_counselor_access)
  end

  describe 'GET #my_applications' do
    let(:clerk_user_id) { 'user_abc123' }
    let(:contact_id) { 'contact_abc123' }

    before do
      allow(Force::ShortFormService).to receive(:get_for_user).and_return([])
      allow(Force::ListingService).to receive(:listings).and_return([])
    end

    context 'with a Clerk session' do
      before do
        stub_clerk(user_id: clerk_user_id)
        allow(ClerkService).to receive(:salesforce_contact_id)
          .with(clerk_user_id)
          .and_return(contact_id)
      end

      it 'returns the Clerk user applications' do
        get :my_applications

        expect(response).to have_http_status(:ok)
        expect(JSON.parse(response.body)).to eq('applications' => [])
        expect(Force::ShortFormService).to have_received(:get_for_user).with(contact_id)
      end

      it 'returns not found when the Clerk user has no Salesforce contact ID' do
        allow(ClerkService).to receive(:salesforce_contact_id)
          .with(clerk_user_id)
          .and_raise(ClerkService::NotFoundError, 'User has no Salesforce contact id')

        get :my_applications

        expect(response).to have_http_status(:not_found)
        expect(JSON.parse(response.body))
          .to eq('error' => 'Could not get Salesforce contact ID')
        expect(Force::ShortFormService).not_to have_received(:get_for_user)
      end

      context 'when signed in as a housing counselor with a valid hc_session cookie' do
        let(:applicant_contact_id) { '003XYZ' }

        before do
          request.cookies['hc_session'] = JsonWebTokenService.encode_token(
            { 'typ' => 'hc_session', 'hcId' => contact_id, 'appId' => applicant_contact_id,
              'sid' => clerk_sid },
            exp: 2.hours.from_now,
          )
        end

        it "returns the delegated applicant's applications rather than the " \
           "counselor's own" do
          get :my_applications

          expect(response).to have_http_status(:ok)
          expect(Force::ShortFormService)
            .to have_received(:get_for_user).with(applicant_contact_id)
        end
      end

      context 'when the hc_session cookie belongs to a different signed-in user' do
        before do
          request.cookies['hc_session'] = JsonWebTokenService.encode_token(
            { 'typ' => 'hc_session', 'hcId' => 'someone_elses_contact_id',
              'appId' => '003XYZ', 'sid' => clerk_sid },
            exp: 2.hours.from_now,
          )
        end

        it "ignores and discards the foreign cookie, returning the signed-in user's " \
           'own applications' do
          get :my_applications

          expect(response).to have_http_status(:ok)
          expect(Force::ShortFormService).to have_received(:get_for_user).with(contact_id)
          expect(cookies[:hc_session]).to be_blank
        end
      end

      context 'when the hc_session cookie has expired and access has since been ' \
              'legitimately revoked' do
        let(:applicant_contact_id) { '003XYZ' }

        before do
          request.cookies['hc_session'] = JsonWebTokenService.encode_token(
            { 'typ' => 'hc_session', 'hcId' => contact_id, 'appId' => applicant_contact_id,
              'sid' => clerk_sid },
            exp: 1.hour.ago,
          )
          allow(Force::HousingCounselorService).to receive(:authorize_access)
            .and_return(nil)
        end

        it "returns forbidden rather than falling back to the counselor's own " \
           'applications' do
          get :my_applications

          expect(response).to have_http_status(:forbidden)
          expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
          expect(Force::ShortFormService).not_to have_received(:get_for_user)
          expect(cookies[:hc_session]).to be_blank
        end
      end

      # Regression coverage for a confirmed code-review finding: a transient
      # Salesforce failure while refreshing an expired hc_session cookie used
      # to be silently treated the same as "no hc_session," so this fell back
      # to showing the housing counselor their own applications instead of
      # erroring - a silent identity mix-up. It must return unauthorized
      # instead of ever falling back in this case.
      context 'when the hc_session cookie has expired and Salesforce raises a ' \
              'transient error during the re-check' do
        let(:applicant_contact_id) { '003XYZ' }

        before do
          request.cookies['hc_session'] = JsonWebTokenService.encode_token(
            { 'typ' => 'hc_session', 'hcId' => contact_id, 'appId' => applicant_contact_id,
              'sid' => clerk_sid },
            exp: 1.hour.ago,
          )
          allow(Force::HousingCounselorService).to receive(:authorize_access)
            .and_raise(Faraday::TimeoutError, 'timed out')
        end

        it 'returns unauthorized rather than silently falling back to the ' \
           "counselor's own applications" do
          get :my_applications

          expect(response).to have_http_status(:unauthorized)
          expect(JSON.parse(response.body)).to eq('error' => 'unauthorized')
          expect(Force::ShortFormService).not_to have_received(:get_for_user)
          expect(cookies[:hc_session]).to be_blank
          expect(ClerkService).to have_received(:revoke_session).with(clerk_sid)
        end
      end
    end

    # TODO(DAH-4366): CLERK MIGRATION - DEVISE TECH DEBT TO REMOVE
    # Goes with the flag, along with the my_applications fallback in the controller.
    context 'without a Clerk session' do
      before { allow(controller).to receive(:clerk).and_return(nil) }

      it 'falls back to Devise and rejects an unauthenticated request' do
        get :my_applications

        expect(response).to have_http_status(:unauthorized)
        expect(Force::ShortFormService).not_to have_received(:get_for_user)
      end

      it 'returns the Devise user applications' do
        devise_user = create(:user, salesforce_contact_id: contact_id)
        allow(controller).to receive(:current_user).and_return(devise_user)

        get :my_applications

        expect(response).to have_http_status(:ok)
        expect(Force::ShortFormService).to have_received(:get_for_user).with(contact_id)
      end

      # Delegation is Clerk-only: a Devise-only request can't show which
      # Clerk session the cookie belongs to.
      context 'and the request carries an hc_session cookie' do
        before do
          allow(controller).to receive(:current_user)
            .and_return(create(:user, salesforce_contact_id: contact_id))
          request.cookies['hc_session'] = JsonWebTokenService.encode_token(
            { 'typ' => 'hc_session', 'hcId' => contact_id, 'appId' => '003XYZ',
              'sid' => clerk_sid },
            exp: 2.hours.from_now,
          )
        end

        it "returns the signed-in user's own applications and leaves the cookie in place" do
          get :my_applications

          expect(response).to have_http_status(:ok)
          expect(Force::ShortFormService).to have_received(:get_for_user).with(contact_id)
          expect(cookies[:hc_session]).to be_present
        end
      end
    end
  end

  describe 'PUT #update' do
    let(:contact_params) { { DOB: '2000-01-01' } }

    before do
      allow(controller).to receive(:current_user).and_return(user)
      allow(Force::AccountService).to receive(:get)
        .and_return('email' => 'applicant@example.com')
      allow(Force::HousingCounselorService).to receive(:housing_counselor?)
        .and_return(false)
    end

    context 'when DOB is valid' do
      it 'updates the account and returns the contact' do
        put :update, params: { contact: contact_params }

        expect(response).to have_http_status(:ok)
        expect(Force::AccountService).to have_received(:create_or_update)
        expect(Emailer).to have_received(:account_update)
        expect(DahliaBackend::MessageService).not_to have_received(:send_housing_counselor_access)
      end
    end

    context 'when DOB is invalid' do
      let(:contact_params) { { DOB: '1800-02-03' } }

      it 'returns an error' do
        put :update, params: { contact: contact_params }

        expect(response).to have_http_status(:unprocessable_entity)
        expect(response.body).to match(/Invalid DOB/)
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(Emailer).not_to have_received(:account_update)
      end
    end
    context 'when signed in with Clerk' do
      let(:clerk_user_id) { 'user_abc123' }
      let(:contact_id) { '003ABC' }

      before do
        allow(controller).to receive(:current_user).and_call_original
        stub_clerk(user_id: clerk_user_id)
        allow(ClerkService).to receive(:salesforce_contact_id)
          .with(clerk_user_id)
          .and_return(contact_id)
        allow(Emailer).to receive_message_chain(:account_update, :deliver_now)
      end

      it 'updates the account and emails the Clerk user' do
        put :update, params: { contact: contact_params }

        expect(response).to have_http_status(:ok)
        expect(Force::AccountService).to have_received(:create_or_update).with(
          hash_including('contactID' => contact_id, 'webAppID' => clerk_user_id),
        )
        expect(Emailer).to have_received(:account_update).with(instance_of(ClerkService::User))
      end

      context 'when sending the email fails' do
        let(:error) { StandardError.new('email failed') }

        before do
          allow(Emailer).to receive(:account_update).and_raise(error)
          allow(Sentry).to receive(:capture_exception)
        end

        it 'reports sentry error and responds ok' do
          put :update, params: { contact: contact_params }

          expect(response).to have_http_status(:ok)
          expect(Sentry).to have_received(:capture_exception).with(error)
        end
      end

      # DAH-4320: for security, a housing counselor can't move their own
      # account to another (e.g. personal) email address.
      context 'when the signed-in user is a housing counselor acting as themselves' do
        let(:stored_email) { 'counselor@agency.example' }
        let(:email_change_params) { contact_params.merge(email: 'personal@example.com') }

        before do
          allow(Force::AccountService).to receive(:get)
            .with(contact_id)
            .and_return('email' => stored_email)
          allow(Force::HousingCounselorService).to receive(:housing_counselor?)
            .with(contact_id)
            .and_return(true)
        end

        # Given the housing counselor flag is on
        #   And a housing counselor signed in as themselves
        # When a request to change their email reaches the server
        # Then it is refused (403) and Salesforce is not updated
        it 'refuses an email change and does not update Salesforce' do
          put :update, params: { contact: email_change_params }

          expect(response).to have_http_status(:forbidden)
          expect(Force::AccountService).not_to have_received(:create_or_update)
        end

        # Given the housing counselor flag is on
        #   And a housing counselor signed in as themselves
        # When they save their name, phone, or date of birth (email unchanged)
        # Then the save succeeds, without asking Salesforce whether they are a counselor
        it 'saves other settings when the email is unchanged' do
          put :update, params: { contact: contact_params.merge(email: stored_email) }

          expect(response).to have_http_status(:ok)
          expect(Force::AccountService).to have_received(:create_or_update)
          expect(Force::HousingCounselorService).not_to have_received(:housing_counselor?)
        end

        # Given a housing counselor signed in as themselves
        # When the request's email differs from their stored email only in capitalization
        # Then it is treated as unchanged and the save succeeds
        it 'treats an email differing only in capitalization as unchanged' do
          put :update,
              params: { contact: contact_params.merge(email: stored_email.upcase) }

          expect(response).to have_http_status(:ok)
          expect(Force::AccountService).to have_received(:create_or_update)
        end

        # Given a housing counselor whose Clerk sign-in email differs from their
        #   Salesforce email (drift, or a second address mid-change in Clerk)
        # When they save settings with their Salesforce email
        # Then it saves: the rule compares with the Salesforce email it would overwrite
        it 'compares with the stored Salesforce email, not the Clerk sign-in email' do
          allow(ClerkService).to receive(:email_address).and_return('other@agency.example')

          put :update, params: { contact: contact_params.merge(email: stored_email) }

          expect(response).to have_http_status(:ok)
          expect(Force::AccountService).to have_received(:create_or_update)
        end

        # Given a housing counselor signed in as themselves
        # When a request tries to blank out their email
        # Then it is refused like any other email change
        it 'refuses a blank email' do
          put :update, params: { contact: contact_params.merge(email: '') }

          expect(response).to have_http_status(:forbidden)
          expect(Force::AccountService).not_to have_received(:create_or_update)
        end

        # Assumes Salesforce /Person blanks a field the request leaves out, so a
        # missing email would clear the stored one.
        # Given a housing counselor signed in as themselves
        #   And their stored email is counselor@agency.example
        # When they save settings without sending an email
        # Then it is refused (403) and Salesforce is not updated
        it 'refuses a save that leaves out the email' do
          put :update, params: { contact: contact_params }

          expect(response).to have_http_status(:forbidden)
          expect(Force::AccountService).not_to have_received(:create_or_update)
        end

        # DAH-4317: every settings save also sends the agency, so #update must not
        # become a way around the rule that a counselor can't share their own account.
        context 'when their stored contact is shared with an agency' do
          let(:stored_agency_id) { '123' }
          let(:agency_change_params) do
            contact_params.merge(email: stored_email, housingCounselingAgencyId: '456')
          end

          before do
            allow(Force::AccountService).to receive(:get)
              .with(contact_id)
              .and_return(
                'email' => stored_email,
                'housingCounselingAgencyId' => stored_agency_id,
              )
          end

          # Given the housing counselor flag is on
          #   And a housing counselor signed in as themselves
          #   And their stored contact has agency '123'
          # When they save settings with agency '456' (email unchanged)
          # Then it is refused (403) and Salesforce is not updated
          it 'refuses an agency change and does not update Salesforce' do
            put :update, params: { contact: agency_change_params }

            expect(response).to have_http_status(:forbidden)
            expect(Force::AccountService).not_to have_received(:create_or_update)
          end

          # Assumes Salesforce /Person blanks a field the request leaves out, so a
          # missing agency would clear the stored one (an unshare).
          # Given a housing counselor signed in as themselves
          #   And their stored contact has agency '123'
          # When they save settings without sending an agency (email unchanged)
          # Then it is refused (403) and Salesforce is not updated
          it 'refuses a save that leaves out the agency' do
            put :update, params: { contact: contact_params.merge(email: stored_email) }

            expect(response).to have_http_status(:forbidden)
            expect(Force::AccountService).not_to have_received(:create_or_update)
          end

          # Given the housing counselor flag is on
          #   And a housing counselor signed in as themselves
          #   And their stored contact has agency '123'
          # When they save their name, phone, or DOB (agency and email unchanged)
          # Then the save succeeds, without asking Salesforce whether they are a counselor
          it 'saves other settings when the agency is unchanged' do
            put :update, params: {
              contact: contact_params.merge(
                email: stored_email,
                housingCounselingAgencyId: stored_agency_id,
              ),
            }

            expect(response).to have_http_status(:ok)
            expect(Force::AccountService).to have_received(:create_or_update)
            expect(Force::HousingCounselorService)
              .not_to have_received(:housing_counselor?)
          end
        end

        # Fails closed through ApiController's catch-all: the save never happens.
        # The response body (error class and message) is the pre-existing
        # render_err behavior, tracked separately (DAH-4230 follow-up ticket 10).
        context 'when a lookup the email rule depends on fails' do
          before { allow(Sentry).to receive(:capture_exception) }

          # Given a housing counselor signed in as themselves
          #   And Salesforce times out while checking whether they are a counselor
          # When they try to change their email
          # Then the change is refused and Salesforce is not updated
          it 'refuses the change when the counselor lookup times out' do
            allow(Force::HousingCounselorService).to receive(:housing_counselor?)
              .and_raise(Faraday::TimeoutError)

            put :update, params: { contact: email_change_params }

            expect(response).to have_http_status(:gateway_timeout)
            expect(Force::AccountService).not_to have_received(:create_or_update)
          end

          # Given a housing counselor signed in as themselves
          #   And Salesforce times out while reading their stored email
          # When they try to change their email
          # Then the change is refused and Salesforce is not updated
          it 'refuses the change when the stored email lookup times out' do
            allow(Force::AccountService).to receive(:get).and_raise(Faraday::TimeoutError)

            put :update, params: { contact: email_change_params }

            expect(response).to have_http_status(:gateway_timeout)
            expect(Force::AccountService).not_to have_received(:create_or_update)
          end
        end

        context 'and the housing counselor flag is off' do
          before do
            allow(Rails.configuration.unleash).to receive(:is_enabled?)
              .with(HousingCounselorSession::FEATURE_FLAG).and_return(false)
          end

          # Given the housing counselor flag is off
          #   And a housing counselor signed in as themselves
          # When they change their email
          # Then it works as today, and no extra Salesforce lookup is made
          it 'lets them change their email without any extra lookup' do
            put :update, params: { contact: email_change_params }

            expect(response).to have_http_status(:ok)
            expect(Force::AccountService).to have_received(:create_or_update)
            expect(Force::AccountService).not_to have_received(:get)
            expect(Force::HousingCounselorService)
              .not_to have_received(:housing_counselor?)
          end

          # DAH-4317
          # Given the housing counselor flag is off
          #   And a housing counselor signed in as themselves
          # When they save settings with a different agency
          # Then it works as today, and no extra Salesforce lookup is made
          it 'lets them change their agency without any extra lookup' do
            put :update, params: {
              contact: contact_params.merge(
                email: stored_email,
                housingCounselingAgencyId: '456',
              ),
            }

            expect(response).to have_http_status(:ok)
            expect(Force::AccountService).to have_received(:create_or_update)
            expect(Force::AccountService).not_to have_received(:get)
            expect(Force::HousingCounselorService)
              .not_to have_received(:housing_counselor?)
          end
        end
      end

      # Given the housing counselor flag is on
      #   And an applicant who is not a housing counselor
      # When they change their email
      # Then it works as today
      context 'when the signed-in user is not a housing counselor' do
        before do
          allow(Force::AccountService).to receive(:get)
            .with(contact_id)
            .and_return('email' => 'applicant@example.com')
          allow(Force::HousingCounselorService).to receive(:housing_counselor?)
            .with(contact_id)
            .and_return(false)
        end

        it 'lets them change their email' do
          put :update, params: { contact: contact_params.merge(email: 'new@example.com') }

          expect(response).to have_http_status(:ok)
          expect(Force::AccountService).to have_received(:create_or_update)
        end

        # DAH-4317
        # Given an applicant whose stored Salesforce contact comes back empty
        # When they save settings with a new email and an agency
        # Then the stored contact is read from Salesforce once, not once per guard
        it 'reads an empty stored contact from Salesforce once' do
          allow(Force::AccountService).to receive(:get).and_return(nil)

          put :update, params: {
            contact: contact_params.merge(
              email: 'new@example.com',
              housingCounselingAgencyId: '456',
            ),
          }

          expect(response).to have_http_status(:ok)
          expect(Force::AccountService).to have_received(:get).once
        end

        # DAH-4317
        # Given an applicant who is not a housing counselor
        # When they save settings with a new email and a different agency
        # Then Salesforce is asked whether they are a counselor once, not once per guard
        it 'asks Salesforce whether they are a counselor once' do
          put :update, params: {
            contact: contact_params.merge(
              email: 'new@example.com',
              housingCounselingAgencyId: '456',
            ),
          }

          expect(response).to have_http_status(:ok)
          expect(Force::HousingCounselorService)
            .to have_received(:housing_counselor?).once
        end
      end
    end

    # Regression coverage for a confirmed code-review finding: #update always
    # writes to current_user's own Salesforce contact, but the account
    # settings form is hydrated from #profile, which returns the delegated
    # applicant's data during an hc_session. Without this guard, an HC
    # submitting that form would silently overwrite their own Salesforce
    # contact with the applicant's data.
    context 'when signed in as an HC with an active hc_session cookie' do
      before do
        stub_clerk(user_id: counselor_clerk_user_id)
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => user.salesforce_contact_id,
            'appId' => '003XYZ', 'sid' => clerk_sid },
          exp: 2.hours.from_now,
        )
      end

      it 'returns forbidden and does not perform the update' do
        put :update, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(Emailer).not_to have_received(:account_update)
      end

      context 'and the feature flag is disabled' do
        before do
          allow(Rails.configuration.unleash).to receive(:is_enabled?)
            .with(HousingCounselorSession::FEATURE_FLAG).and_return(false)
        end

        it 'is no longer blocked - the write proceeds as normal' do
          put :update, params: { contact: contact_params }

          expect(response).to have_http_status(:ok)
          expect(Force::AccountService).to have_received(:create_or_update)
        end
      end
    end

    context 'when the hc_session cookie has expired and access has since been ' \
            'legitimately revoked' do
      before do
        stub_clerk(user_id: counselor_clerk_user_id)
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => user.salesforce_contact_id,
            'appId' => '003XYZ', 'sid' => clerk_sid },
          exp: 1.hour.ago,
        )
        allow(Force::HousingCounselorService).to receive(:authorize_access)
          .and_return(nil)
      end

      it 'returns forbidden and does not perform the update' do
        put :update, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(Emailer).not_to have_received(:account_update)
      end
    end

    context 'when the hc_session cookie has expired and Salesforce raises a ' \
            'transient error during the re-check' do
      before do
        stub_clerk(user_id: counselor_clerk_user_id)
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => user.salesforce_contact_id,
            'appId' => '003XYZ', 'sid' => clerk_sid },
          exp: 1.hour.ago,
        )
        allow(Force::HousingCounselorService).to receive(:authorize_access)
          .and_raise(Faraday::TimeoutError, 'timed out')
      end

      it 'returns unauthorized and does not perform the update' do
        put :update, params: { contact: contact_params }

        expect(response).to have_http_status(:unauthorized)
        expect(JSON.parse(response.body)).to eq('error' => 'unauthorized')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(Emailer).not_to have_received(:account_update)
        expect(cookies[:hc_session]).to be_blank
        expect(ClerkService).to have_received(:revoke_session).with(clerk_sid)
      end
    end

    # Delegation is Clerk-only, so a write without a Clerk session can't be
    # matched to the cookie. Fail closed: the form may hold applicant data.
    context 'without a Clerk session but with an hc_session cookie' do
      before do
        allow(controller).to receive(:clerk).and_return(nil)
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => user.salesforce_contact_id,
            'appId' => '003XYZ', 'sid' => clerk_sid },
          exp: 2.hours.from_now,
        )
      end

      it 'returns forbidden, does not perform the update, and keeps the cookie' do
        put :update, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(Emailer).not_to have_received(:account_update)
        expect(cookies[:hc_session]).to be_present
      end
    end

    # The form may have been hydrated with applicant data under the earlier
    # Clerk session, so the write fails closed even though the cookie is discarded.
    context 'when the hc_session cookie belongs to a different Clerk session' do
      before do
        stub_clerk(user_id: counselor_clerk_user_id)
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => user.salesforce_contact_id,
            'appId' => '003XYZ', 'sid' => 'sess_other' },
          exp: 2.hours.from_now,
        )
      end

      it 'returns forbidden, does not perform the update, and discards the cookie' do
        put :update, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(Emailer).not_to have_received(:account_update)
        expect(cookies[:hc_session]).to be_blank
      end
    end
  end

  describe 'PUT #update_housing_counselor' do
    let(:clerk_user_id) { 'user_abc123' }
    let(:contact_id) { user.salesforce_contact_id }
    let(:salesforce_contact) do
      {
        'firstName' => 'Test',
        'housingCounselingAgencyId' => '123',
      }
    end
    let(:contact_params) do
      {
        firstName: 'Test',
        lastName: 'User',
        email: 'test@test.com',
        DOB: '2000-01-01',
        housingCounselingAgencyId: '123',
      }
    end

    before do
      stub_clerk(user_id: clerk_user_id)
      allow(ClerkService).to receive(:salesforce_contact_id)
        .with(clerk_user_id)
        .and_return(contact_id)
      allow(Force::AccountService).to receive(:create_or_update).and_return(salesforce_contact)
      # The DAH-4320 email rule also guards this action; by default the email is
      # unchanged and the user isn't a counselor.
      allow(Force::AccountService).to receive(:get)
        .and_return('email' => contact_params[:email])
      allow(Force::HousingCounselorService).to receive(:housing_counselor?).and_return(false)
    end

    # DAH-4320: this action accepts the same contact fields as #update, so it must not
    # become a way around the email rule. Since DAH-4317 the self-share guard refuses
    # every counselor request here, whatever email they send.
    # Given the housing counselor flag is on
    #   And a housing counselor signed in as themselves
    # When they send a different email with an agency-access change
    # Then it is refused, Salesforce is not updated, and no access emails are sent
    context 'when a housing counselor acting as themselves sends a different email' do
      before do
        allow(Force::HousingCounselorService).to receive(:housing_counselor?)
          .with(contact_id)
          .and_return(true)
      end

      it 'refuses the save and sends no access emails' do
        put :update_housing_counselor,
            params: { contact: contact_params.merge(email: 'personal@example.com') }

        expect(response).to have_http_status(:forbidden)
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(DahliaBackend::MessageService)
          .not_to have_received(:send_housing_counselor_access)
      end
    end

    # DAH-4317: a counselor's own account can't be shared or unshared with an agency.
    # Given the housing counselor flag is on
    #   And a housing counselor signed in as themselves
    # When they share their account with an agency (email unchanged)
    # Then it is refused, Salesforce is not updated, and no access emails are sent
    context 'when a housing counselor acting as themselves shares their account' do
      before do
        allow(Force::HousingCounselorService).to receive(:housing_counselor?)
          .with(contact_id)
          .and_return(true)
      end

      it 'refuses the share and sends no access emails' do
        put :update_housing_counselor, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(DahliaBackend::MessageService)
          .not_to have_received(:send_housing_counselor_access)
      end

      it 'refuses an unshare and sends no access emails' do
        put :update_housing_counselor,
            params: { contact: contact_params.merge(housingCounselingAgencyId: '') }

        expect(response).to have_http_status(:forbidden)
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(DahliaBackend::MessageService)
          .not_to have_received(:send_housing_counselor_access)
      end

      context 'and the housing counselor flag is off' do
        before do
          allow(Rails.configuration.unleash).to receive(:is_enabled?)
            .with(HousingCounselorSession::FEATURE_FLAG).and_return(false)
        end

        # Given the housing counselor flag is off
        #   And a housing counselor signed in as themselves
        # When they share their account with an agency
        # Then it works as today, without asking Salesforce whether they are a counselor
        it 'shares their account and sends the access email' do
          put :update_housing_counselor, params: { contact: contact_params }

          expect(response).to have_http_status(:ok)
          expect(Force::AccountService).to have_received(:create_or_update)
          expect(DahliaBackend::MessageService)
            .to have_received(:send_housing_counselor_access)
          expect(Force::HousingCounselorService)
            .not_to have_received(:housing_counselor?)
        end
      end
    end

    # DAH-4317: the self-share guard can't tell a counselor from an applicant without
    # Salesforce, so a failed lookup refuses the share rather than letting it through.
    # Given the housing counselor flag is on
    #   And the Salesforce counselor lookup times out
    # When a signed-in user shares their account with an agency
    # Then it is refused with a gateway timeout, Salesforce is not updated, and no
    #   access emails are sent
    context 'when the housing counselor lookup times out' do
      before do
        allow(Force::HousingCounselorService).to receive(:housing_counselor?)
          .and_raise(Faraday::TimeoutError)
      end

      it 'refuses the share and sends no access emails' do
        put :update_housing_counselor, params: { contact: contact_params }

        expect(response).to have_http_status(:gateway_timeout)
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(DahliaBackend::MessageService)
          .not_to have_received(:send_housing_counselor_access)
      end
    end

    context 'when Clerk session is missing' do
      before { allow(controller).to receive(:clerk).and_return(nil) }

      it 'returns unauthorized' do
        put :update_housing_counselor, params: { contact: contact_params }

        expect(response).to have_http_status(:unauthorized)
        expect(JSON.parse(response.body)).to eq('error' => 'Invalid Clerk session')
        expect(Force::AccountService).not_to have_received(:create_or_update)
      end
    end

    context 'when the user has no Salesforce contact ID' do
      before do
        allow(ClerkService).to receive(:salesforce_contact_id)
          .and_raise(ClerkService::NotFoundError, 'User has no Salesforce contact id')
        allow(Force::AccountService).to receive(:get)
      end

      it 'returns not found' do
        put :update_housing_counselor, params: { contact: contact_params }

        expect(response).to have_http_status(:not_found)
        expect(JSON.parse(response.body)).to eq('error' => 'Could not get Salesforce contact ID')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(Force::AccountService).not_to have_received(:get)
        expect(DahliaBackend::MessageService).not_to have_received(:send_housing_counselor_access)
      end
    end

    it 'grants housing counselor access and sends the messaging service request' do
      put :update_housing_counselor, params: { contact: contact_params }

      expect(response).to have_http_status(:ok)
      expect(JSON.parse(response.body)).to eq('contact' => salesforce_contact)
      expect(Force::AccountService).to have_received(:create_or_update).with(
        hash_including(
          'firstName' => 'Test',
          'lastName' => 'User',
          'email' => 'test@test.com',
          'DOB' => '2000-01-01',
          'housingCounselingAgencyId' => '123',
          'contactID' => contact_id,
          'webAppID' => clerk_user_id,
        ),
      )
      expect(DahliaBackend::MessageService).to have_received(:send_housing_counselor_access).with(
        housing_counselor_action: 'ACCESS_GRANTED',
        contact_id: contact_id,
        agency_id: '123',
      )
      expect(Emailer).not_to have_received(:account_update)
    end

    # DAH-4317: the self-share guard refuses every counselor request here, so a share
    # needs no stored-contact comparison.
    # Given an applicant who is not a housing counselor (flag on)
    # When they share their account with an agency
    # Then the share succeeds without reading their stored contact from Salesforce
    it 'shares without reading the stored contact' do
      put :update_housing_counselor, params: { contact: contact_params }

      expect(response).to have_http_status(:ok)
      expect(Force::AccountService).not_to have_received(:get)
    end

    it 'revokes housing counselor access and sends the messaging service request' do
      allow(Force::AccountService).to receive(:get).and_return(
        { 'housingCounselingAgencyId' => '123' },
      )

      put :update_housing_counselor, params: {
        contact: contact_params.merge(housingCounselingAgencyId: ''),
      }

      expect(Force::AccountService).to have_received(:create_or_update).with(
        hash_including(
          'firstName' => 'Test',
          'housingCounselingAgencyId' => '',
          'contactID' => contact_id,
        ),
      )
      expect(DahliaBackend::MessageService).to have_received(:send_housing_counselor_access).with(
        housing_counselor_action: 'ACCESS_REVOKED',
        contact_id: contact_id,
        agency_id: '123',
      )
      expect(Emailer).not_to have_received(:account_update)
    end

    context 'when signed in as an HC with an active hc_session cookie' do
      before do
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => contact_id, 'appId' => '003XYZ',
            'sid' => clerk_sid },
          exp: 2.hours.from_now,
        )
      end

      it 'returns forbidden and does not update Salesforce' do
        put :update_housing_counselor, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(DahliaBackend::MessageService)
          .not_to have_received(:send_housing_counselor_access)
      end
    end

    context 'when the hc_session cookie has expired and access has since been ' \
            'legitimately revoked' do
      before do
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => contact_id, 'appId' => '003XYZ',
            'sid' => clerk_sid },
          exp: 1.hour.ago,
        )
        allow(Force::HousingCounselorService).to receive(:authorize_access)
          .and_return(nil)
      end

      it 'returns forbidden and does not update Salesforce' do
        put :update_housing_counselor, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(DahliaBackend::MessageService)
          .not_to have_received(:send_housing_counselor_access)
      end
    end

    context 'when the hc_session cookie has expired and Salesforce raises a ' \
            'transient error during the re-check' do
      before do
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => contact_id, 'appId' => '003XYZ',
            'sid' => clerk_sid },
          exp: 1.hour.ago,
        )
        allow(Force::HousingCounselorService).to receive(:authorize_access)
          .and_raise(Faraday::TimeoutError, 'timed out')
      end

      it 'returns unauthorized and does not update Salesforce' do
        put :update_housing_counselor, params: { contact: contact_params }

        expect(response).to have_http_status(:unauthorized)
        expect(JSON.parse(response.body)).to eq('error' => 'unauthorized')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(DahliaBackend::MessageService)
          .not_to have_received(:send_housing_counselor_access)
        expect(cookies[:hc_session]).to be_blank
        expect(ClerkService).to have_received(:revoke_session).with(clerk_sid)
      end
    end

    context 'when the Clerk session has no sid and the request carries an hc_session cookie' do
      before do
        stub_clerk(user_id: clerk_user_id, sid: nil)
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => contact_id, 'appId' => '003XYZ',
            'sid' => clerk_sid },
          exp: 2.hours.from_now,
        )
      end

      it 'returns forbidden, does not update Salesforce, and keeps the cookie' do
        put :update_housing_counselor, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(DahliaBackend::MessageService)
          .not_to have_received(:send_housing_counselor_access)
        expect(cookies[:hc_session]).to be_present
      end
    end
  end

  describe 'GET #profile' do
    let(:clerk_user_id) { 'user_abc123' }
    let(:contact_id) { '003ABC' }
    let(:salesforce_contact) do
      {
        'email' => 'test@example.com',
        'firstName' => 'Test',
        'lastName' => 'User',
      }
    end

    before do
      stub_clerk(user_id: clerk_user_id)
      allow(ClerkService).to receive(:salesforce_contact_id)
        .with(clerk_user_id)
        .and_return(contact_id)
      allow(Force::AccountService).to receive(:get).and_return(salesforce_contact)
    end

    context 'when Clerk session is missing' do
      before { allow(controller).to receive(:clerk).and_return(nil) }

      it 'returns unauthorized' do
        get :profile

        expect(response).to have_http_status(:unauthorized)
        expect(JSON.parse(response.body)).to eq('error' => 'Invalid Clerk session')
        expect(Force::AccountService).not_to have_received(:get)
      end
    end

    context 'when the Salesforce contact exists' do
      it 'returns the account profile' do
        get :profile

        expect(response).to have_http_status(:ok)
        expect(JSON.parse(response.body)).to eq(
          'success' => true,
          'data' => salesforce_contact.merge(
            'id' => clerk_user_id,
            'uid' => 'test@example.com',
            'isDelegated' => false,
          ),
        )
        expect(Force::AccountService).to have_received(:get).with(
          contact_id,
          { user_token_validation: true },
        )
      end
    end

    context 'when the user has no Salesforce contact ID' do
      before do
        allow(ClerkService).to receive(:salesforce_contact_id)
          .and_raise(ClerkService::NotFoundError, 'User has no Salesforce contact id')
      end

      it 'returns not found' do
        get :profile

        expect(response).to have_http_status(:not_found)
        expect(JSON.parse(response.body)).to eq('error' => 'Could not get Salesforce contact ID')
        expect(Force::AccountService).not_to have_received(:get)
      end
    end

    context 'when Salesforce does not return a contact ID' do
      before { allow(Force::AccountService).to receive(:get).and_return(nil) }

      it 'returns not found' do
        get :profile

        expect(response).to have_http_status(:not_found)
        expect(JSON.parse(response.body)).to eq('error' => 'Could not get Salesforce contact ID')
      end
    end

    context 'when signed in as a housing counselor with a valid hc_session cookie' do
      let(:hc_contact_id) { contact_id }
      let(:applicant_contact_id) { '003XYZ' }

      def set_hc_session_cookie(hc_id:, app_id:, exp: 2.hours.from_now)
        request.cookies['hc_session'] =
          JsonWebTokenService.encode_token(
            { 'typ' => 'hc_session', 'hcId' => hc_id, 'appId' => app_id,
              'sid' => clerk_sid }, exp:
          )
      end

      it 'returns the delegated applicant profile rather than the housing ' \
         "counselor's own" do
        set_hc_session_cookie(hc_id: hc_contact_id, app_id: applicant_contact_id)

        get :profile

        expect(response).to have_http_status(:ok)
        expect(Force::AccountService).to have_received(:get).with(
          applicant_contact_id,
          { user_token_validation: true },
        )
      end

      it 'marks the profile as delegated' do
        set_hc_session_cookie(hc_id: hc_contact_id, app_id: applicant_contact_id)

        get :profile

        expect(JSON.parse(response.body)['data']['isDelegated']).to be(true)
      end

      context 'and the feature flag is disabled' do
        before do
          allow(Rails.configuration.unleash).to receive(:is_enabled?)
            .with(HousingCounselorSession::FEATURE_FLAG).and_return(false)
        end

        it "returns the housing counselor's own profile, ignoring the cookie " \
           'entirely' do
          set_hc_session_cookie(hc_id: hc_contact_id, app_id: applicant_contact_id)

          get :profile

          expect(response).to have_http_status(:ok)
          expect(Force::AccountService).to have_received(:get).with(
            hc_contact_id,
            { user_token_validation: true },
          )
          expect(JSON.parse(response.body)['data']['isDelegated']).to be(false)
        end
      end

      context 'and the cookie has expired but Salesforce still grants access' do
        it 'refreshes the cookie via Salesforce and still returns the applicant ' \
           'profile' do
          set_hc_session_cookie(
            hc_id: hc_contact_id, app_id: applicant_contact_id, exp: 1.hour.ago,
          )
          allow(Force::HousingCounselorService).to receive(:authorize_access).and_return(
            { applicant_contact_id:, counselor_contact_id: hc_contact_id },
          )

          get :profile

          expect(response).to have_http_status(:ok)
          expect(Force::AccountService).to have_received(:get).with(
            applicant_contact_id,
            { user_token_validation: true },
          )
          expect(cookies[:hc_session]).to be_present
        end
      end

      context 'and the cookie has expired and access has since been legitimately ' \
              'revoked' do
        it "returns forbidden rather than falling back to the counselor's own " \
           'profile' do
          set_hc_session_cookie(
            hc_id: hc_contact_id, app_id: applicant_contact_id, exp: 1.hour.ago,
          )
          allow(Force::HousingCounselorService).to receive(:authorize_access)
            .and_return(nil)

          get :profile

          expect(response).to have_http_status(:forbidden)
          expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
          expect(Force::AccountService).not_to have_received(:get)
          expect(cookies[:hc_session]).to be_blank
        end
      end

      # Regression coverage for a confirmed code-review finding: a transient
      # Salesforce failure while refreshing an expired hc_session cookie used
      # to be silently treated the same as "no hc_session," so profile fell
      # back to showing the housing counselor their own Salesforce contact
      # instead of erroring - a silent identity mix-up. It must now render
      # unauthorized instead of ever falling back in this case. It fails closed:
      # the cookie is discarded and the Clerk session revoked, so there is no
      # signed-in counselor left to fall back to on a later request.
      context 'and the cookie has expired and Salesforce raises a transient error ' \
              'during the re-check' do
        it 'returns unauthorized rather than silently falling back to the ' \
           "counselor's own profile" do
          set_hc_session_cookie(
            hc_id: hc_contact_id, app_id: applicant_contact_id, exp: 1.hour.ago,
          )
          allow(Force::HousingCounselorService).to receive(:authorize_access)
            .and_raise(Faraday::TimeoutError, 'timed out')

          get :profile

          expect(response).to have_http_status(:unauthorized)
          expect(JSON.parse(response.body)).to eq('error' => 'unauthorized')
          expect(Force::AccountService).not_to have_received(:get)
          expect(cookies[:hc_session]).to be_blank
          expect(ClerkService).to have_received(:revoke_session).with(clerk_sid)
        end
      end
    end
  end

  describe 'POST #create_profile' do
    let(:clerk_user_id) { 'user_abc123' }
    let(:contact_params) do
      {
        firstName: 'Test',
        middleName: 'Q',
        lastName: 'User',
        DOB: '2000-01-01',
      }
    end
    let(:salesforce_contact) do
      { 'contactId' => '003ABC', 'email' => 'test@example.com' }
    end

    before do
      stub_clerk(user_id: clerk_user_id)
      allow(ClerkService).to receive(:email_address)
        .with(clerk_user_id)
        .and_return('test@example.com')
      allow(ClerkService).to receive(:store_salesforce_contact_id)
      allow(Force::AccountService).to receive(:create_or_update).and_return(salesforce_contact)
    end

    context 'when Clerk session is missing' do
      before { allow(controller).to receive(:clerk).and_return(nil) }

      it 'returns unauthorized' do
        post :create_profile, params: { contact: contact_params }

        expect(response).to have_http_status(:unauthorized)
        expect(JSON.parse(response.body)).to eq('error' => 'Invalid Clerk session')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(ClerkService).not_to have_received(:store_salesforce_contact_id)
      end
    end

    context 'when the profile passes validation' do
      it 'creates the Salesforce contact and stores the contact ID' do
        post :create_profile, params: { contact: contact_params }

        expect(response).to have_http_status(:ok)
        expect(JSON.parse(response.body)).to eq('contact' => salesforce_contact)
        expect(Force::AccountService).to have_received(:create_or_update).with(
          hash_including(
            'firstName' => 'Test',
            'middleName' => 'Q',
            'lastName' => 'User',
            'DOB' => '2000-01-01',
            'email' => 'test@example.com',
            'webAppID' => clerk_user_id,
          ),
        )
        expect(ClerkService).to have_received(:store_salesforce_contact_id).with(
          clerk_user_id,
          '003ABC',
        )
      end
    end

    context 'when DOB is invalid' do
      let(:contact_params) { { firstName: 'Test', lastName: 'User', DOB: '1800-02-03' } }

      it 'returns an error' do
        post :create_profile, params: { contact: contact_params }

        expect(response).to have_http_status(:unprocessable_entity)
        expect(JSON.parse(response.body)).to eq('error' => 'User has invalid DOB')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(ClerkService).not_to have_received(:store_salesforce_contact_id)
      end
    end

    context 'when the user has no email' do
      before { allow(ClerkService).to receive(:email_address).and_return(nil) }

      it 'returns an error' do
        post :create_profile, params: { contact: contact_params }

        expect(response).to have_http_status(:unprocessable_entity)
        expect(JSON.parse(response.body)).to eq('error' => 'User has missing email')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(ClerkService).not_to have_received(:store_salesforce_contact_id)
      end
    end

    context 'when Salesforce does not return a contact ID' do
      before { allow(Force::AccountService).to receive(:create_or_update).and_return({}) }

      it 'returns a bad gateway error' do
        post :create_profile, params: { contact: contact_params }

        expect(response).to have_http_status(:bad_gateway)
        expect(JSON.parse(response.body)).to eq(
          'error' => 'User has missing Salesforce contact ID',
        )
        expect(ClerkService).not_to have_received(:store_salesforce_contact_id)
      end
    end

    context 'when signed in as an HC with an active hc_session cookie' do
      let(:hc_contact_id) { '003HC' }

      before do
        allow(ClerkService).to receive(:salesforce_contact_id)
          .with(clerk_user_id)
          .and_return(hc_contact_id)
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => hc_contact_id, 'appId' => '003XYZ',
            'sid' => clerk_sid },
          exp: 2.hours.from_now,
        )
      end

      it 'returns forbidden and does not create the profile' do
        post :create_profile, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(ClerkService).not_to have_received(:store_salesforce_contact_id)
      end
    end

    context 'when the hc_session cookie has expired and access has since been ' \
            'legitimately revoked' do
      let(:hc_contact_id) { '003HC' }

      before do
        allow(ClerkService).to receive(:salesforce_contact_id)
          .with(clerk_user_id)
          .and_return(hc_contact_id)
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => hc_contact_id, 'appId' => '003XYZ',
            'sid' => clerk_sid },
          exp: 1.hour.ago,
        )
        allow(Force::HousingCounselorService).to receive(:authorize_access)
          .and_return(nil)
      end

      it 'returns forbidden and does not create the profile' do
        post :create_profile, params: { contact: contact_params }

        expect(response).to have_http_status(:forbidden)
        expect(JSON.parse(response.body)).to eq('error' => 'forbidden')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(ClerkService).not_to have_received(:store_salesforce_contact_id)
      end
    end

    context 'when the hc_session cookie has expired and Salesforce raises a ' \
            'transient error during the re-check' do
      let(:hc_contact_id) { '003HC' }

      before do
        allow(ClerkService).to receive(:salesforce_contact_id)
          .with(clerk_user_id)
          .and_return(hc_contact_id)
        request.cookies['hc_session'] = JsonWebTokenService.encode_token(
          { 'typ' => 'hc_session', 'hcId' => hc_contact_id, 'appId' => '003XYZ',
            'sid' => clerk_sid },
          exp: 1.hour.ago,
        )
        allow(Force::HousingCounselorService).to receive(:authorize_access)
          .and_raise(Faraday::TimeoutError, 'timed out')
      end

      it 'returns unauthorized and does not create the profile' do
        post :create_profile, params: { contact: contact_params }

        expect(response).to have_http_status(:unauthorized)
        expect(JSON.parse(response.body)).to eq('error' => 'unauthorized')
        expect(Force::AccountService).not_to have_received(:create_or_update)
        expect(ClerkService).not_to have_received(:store_salesforce_contact_id)
        expect(cookies[:hc_session]).to be_blank
        expect(ClerkService).to have_received(:revoke_session).with(clerk_sid)
      end
    end
  end
end
