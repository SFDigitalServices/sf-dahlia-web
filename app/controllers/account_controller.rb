# Controller for the Account Information pages
class AccountController < ApplicationController
  def account
    render_account_page('account')
  end

  def applications
    render_account_page('applications')
  end

  def settings
    render_account_page('settings')
  end

  def contact
    render_account_page('contact')
  end

  protected

  def use_react_app
    true
  end

  private

  def render_account_page(page)
    @account_information_props = react_app_props
    render page
  end
end