import "@testing-library/cypress/add-commands"
import { userObjectGenerator } from "./util"

// Any commands added here must also have a type definition added to cypress/support/index.d.ts

Cypress.Commands.add("findAndClickMenuItem", (href: string) => {
  cy.findByRole("navigation", { name: "main navigation" })
    .find(`a[href*="${href}"]`)
    .first()
    .click()
})

Cypress.Commands.add(
  "signIn",
  (email: string = "test@test.com", userOverrides?: { phone?: string | null }) => {
    cy.intercept("/api/v1/auth/sign_in", userObjectGenerator({ email, ...userOverrides }))
    cy.intercept("/api/v1/auth/validate_token", userObjectGenerator({ email, ...userOverrides }))

    cy.visit("/sign-in")
    cy.contains("Sign in")
    cy.get("input[name=email]").should("not.be.disabled").type("test@test.com")
    cy.get("input[name=password]").should("not.be.disabled").type("password123")
    cy.get("button[type=submit]").click()

    // Wait for the redirect after successful authentication
    cy.url().should("not.include", "/sign-in")
  }
)

Cypress.Commands.addQuery("isInViewport", () => {
  return (subject) => {
    const { top, left } = subject[0].getBoundingClientRect()
    expect(top).to.be.at.least(0)
    expect(left).to.be.at.least(0)
  }
})
