require 'rails_helper'

RSpec.describe AccountController do
  describe '#account' do
    it 'loads account page successfully' do
      get :account
      expect(response).to be_ok
    end

    it 'renders the account template' do
      get :account
      expect(response).to render_template 'account'
    end

    it 'renders in react by default' do
      get :account
      expect(response).to render_template 'layouts/application-react'
    end
  end

  describe '#applications' do
    it 'loads applications page successfully' do
      get :applications
      expect(response).to be_ok
    end

    it 'renders the applications template' do
      get :applications
      expect(response).to render_template 'applications'
    end

    it 'renders in react by default' do
      get :applications
      expect(response).to render_template 'layouts/application-react'
    end
  end

  describe '#settings' do
    it 'loads settings page successfully' do
      get :settings
      expect(response).to be_ok
    end

    it 'renders the settings template' do
      get :settings
      expect(response).to render_template 'settings'
    end

    it 'renders in react by default' do
      get :settings
      expect(response).to render_template 'layouts/application-react'
    end
  end

  describe '#contact' do
    it 'loads contact page successfully' do
      get :contact
      expect(response).to be_ok
    end

    it 'renders the contact template' do
      get :contact
      expect(response).to render_template 'contact'
    end

    it 'renders in react by default' do
      get :contact
      expect(response).to render_template 'layouts/application-react'
    end
  end
end