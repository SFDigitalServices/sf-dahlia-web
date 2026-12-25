import { staticUserData, interceptUnleashFlags } from "../../support/util"

describe("Accounts Overview", () => {
  beforeEach(() => {
    interceptUnleashFlags()
    cy.window().then((win) => {
      win.ACCOUNT_INFORMATION_PAGES_REACT = true
    })
  })

  afterEach(() => {
    // Sign out by clearing session
    cy.clearCookies()
    cy.clearLocalStorage()
  })

  it("should display the contact info card", () => {
    cy.signIn()
    cy.url().should("include", "/account")

    cy.get(".seeds-card").should("be.visible")
    cy.get(".seeds-card").contains(staticUserData.firstName)
    cy.get(".seeds-card").contains(staticUserData.email)
    cy.get(".seeds-card").contains(staticUserData.phone)
  })

  it("should show Add phone number when user has no phone", () => {
    cy.signIn("test@test.com", { phone: null })
    cy.url().should("include", "/account")

    cy.get(".seeds-card").should("be.visible")
    cy.get(".seeds-card").contains("Add phone number").should("be.visible")
  })

  it("should allow editing the contact info", () => {
    cy.signIn()
    cy.visit("/account/contact")

    cy.get("#phone").should("have.value", staticUserData.phone)
    cy.get("#phoneType").should("have.value", staticUserData.phoneType)

    cy.get("input#phone").clear().type("0")
    cy.contains("button", "Save phone number").click()
    cy.contains("Enter a 10-digit phone number").should("be.visible")

    cy.intercept("PUT", "/api/v1/account/update", (request) => {
      expect(request.body.contact.phone).to.eq("415-111-2222")
      request.reply({ contact: { ...staticUserData, phone: "415-111-2222" } })
    }).as("updatePhone")
    cy.get("input#phone").clear().type("4151112222")
    cy.contains("button", "Save phone number").click()
    cy.wait("@updatePhone")
    cy.contains("Phone number updated").should("be.visible")

    cy.get("#noPhone").check()
    cy.get("input#phone").should("be.disabled")

    cy.contains("Back to account overview").click()
    cy.url().should("include", "/account")
  })
})
