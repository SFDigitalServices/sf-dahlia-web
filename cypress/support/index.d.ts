/* eslint-disable @typescript-eslint/no-explicit-any */
// <reference types="cypress" />
// export {}

declare global {
  namespace Cypress {
    interface Chainable {
      findAndClickMenuItem(href: string): Chainable<any>

      signIn(email?: string, userOverrides?: { phone?: string | null }): Chainable<any>

      isInViewport(): Chainable<any>
    }
  }
  interface Window {
    ACCOUNT_INFORMATION_PAGES_REACT: boolean
  }
}
