# frozen_string_literal: true

require 'rails_helper'

RSpec.describe Force::HousingCounselorService do
  let(:request_instance) { instance_double(Force::Request) }

  before do
    allow(Force::Request).to receive(:new).and_return(request_instance)
  end

  describe '.agencies' do
    it 'fetches housing counseling agencies from Salesforce' do
      agencies = [{ 'id' => '123', 'name' => 'Test Agency A', 'shortName' => 'A' }]
      expect(request_instance)
        .to receive(:cached_get)
        .with('/housingCounselingAgencies/')
        .and_return(agencies)

      expect(described_class.agencies).to eq(agencies)
    end
  end

  describe '.authorize_access' do
    let(:counselor_contact_id) { 'hc123' }
    let(:applicant_contact_id) { '003ABC' }
    let(:agency_id) { 'agency1' }
    let(:counselor_contact) do
      {
        'id' => counselor_contact_id,
        'isHousingCounselor' => true,
        'inactiveContact' => false,
      }
    end
    let(:applicant) { { 'housingCounselingAgencyId' => agency_id } }

    def stub_agencies(contact = counselor_contact)
      allow(request_instance).to receive(:get)
        .with("/housingCounselingAgencies/#{counselor_contact_id}")
        .and_return(
          [{ 'id' => agency_id, 'housingCounselors' => Array.wrap(contact) }],
        )
    end

    before do
      stub_agencies
      allow(Force::AccountService).to receive(:get)
        .with(applicant_contact_id).and_return(applicant)
    end

    it 'returns contact ids when the counselor has access to the applicant' do
      expect(
        described_class.authorize_access(applicant_contact_id:, counselor_contact_id:),
      ).to eq(applicant_contact_id:, counselor_contact_id:)
    end

    it 'returns nil when the applicant contact id is blank' do
      expect(
        described_class.authorize_access(
          applicant_contact_id: nil,
          counselor_contact_id:,
        ),
      ).to be_nil
    end

    it 'returns nil when the contact is missing from housingCounselors' do
      stub_agencies([])

      expect(
        described_class.authorize_access(applicant_contact_id:, counselor_contact_id:),
      ).to be_nil
    end

    it 'returns nil when the logged in user is not a housing counselor' do
      stub_agencies(counselor_contact.merge('isHousingCounselor' => false))

      expect(
        described_class.authorize_access(applicant_contact_id:, counselor_contact_id:),
      ).to be_nil
    end

    it 'returns nil when the housing counselor is inactive' do
      stub_agencies(counselor_contact.merge('inactiveContact' => true))

      expect(
        described_class.authorize_access(applicant_contact_id:, counselor_contact_id:),
      ).to be_nil
    end

    it 'returns nil when the applicant did not grant access to an agency' do
      allow(Force::AccountService).to receive(:get)
        .with(applicant_contact_id)
        .and_return('housingCounselingAgencyId' => nil)

      expect(
        described_class.authorize_access(applicant_contact_id:, counselor_contact_id:),
      ).to be_nil
    end

    it 'returns nil when agency ids do not match' do
      allow(Force::AccountService).to receive(:get)
        .with(applicant_contact_id)
        .and_return('housingCounselingAgencyId' => 'other-agency')

      expect(
        described_class.authorize_access(applicant_contact_id:, counselor_contact_id:),
      ).to be_nil
    end

    it 'returns nil when housingCounselingAgencies is not found' do
      allow(request_instance).to receive(:get)
        .and_raise(Restforce::NotFoundError, 'Could not find a match for URL')

      expect(
        described_class.authorize_access(applicant_contact_id:, counselor_contact_id:),
      ).to be_nil
    end

    it 'returns nil when the applicant contact is not found' do
      allow(Force::AccountService).to receive(:get)
        .and_raise(Restforce::NotFoundError, 'Could not find a match for URL')

      expect(
        described_class.authorize_access(applicant_contact_id:, counselor_contact_id:),
      ).to be_nil
    end
  end

  describe '.housing_counselor?' do
    let(:contact_id) { 'hc123' }

    def stub_agencies_listing(counselors)
      allow(request_instance).to receive(:get)
        .with("/housingCounselingAgencies/#{contact_id}")
        .and_return([{ 'id' => 'agency1', 'housingCounselors' => counselors }])
    end

    # Given a contact listed in an agency with isHousingCounselor true
    # When the email rule asks whether they are a housing counselor
    # Then the answer is yes
    it 'returns true when the contact is listed as a housing counselor' do
      stub_agencies_listing([{ 'id' => contact_id, 'isHousingCounselor' => true }])

      expect(described_class.housing_counselor?(contact_id)).to be(true)
    end

    # Given a contact listed in an agency with isHousingCounselor false
    # Then the answer is no
    it 'returns false when the contact is listed but is not a housing counselor' do
      stub_agencies_listing([{ 'id' => contact_id, 'isHousingCounselor' => false }])

      expect(described_class.housing_counselor?(contact_id)).to be(false)
    end

    # Given an agency that lists other counselors but not this contact
    # Then the answer is no
    it 'returns false when the contact is not in any agency' do
      stub_agencies_listing([{ 'id' => 'someone-else', 'isHousingCounselor' => true }])

      expect(described_class.housing_counselor?(contact_id)).to be(false)
    end

    # Given Salesforce has no agencies for this contact
    # Then the answer is no
    it 'returns false when Salesforce returns not found' do
      allow(request_instance).to receive(:get)
        .and_raise(Restforce::NotFoundError, 'Could not find a match for URL')

      expect(described_class.housing_counselor?(contact_id)).to be(false)
    end

    # Given a user without a Salesforce contact
    # Then the answer is no, without asking Salesforce
    it 'returns false without calling Salesforce when the contact id is blank' do
      allow(request_instance).to receive(:get)

      expect(described_class.housing_counselor?('')).to be(false)
      expect(request_instance).not_to have_received(:get)
    end
  end
end
