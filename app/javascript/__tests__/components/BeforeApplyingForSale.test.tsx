import React from "react"
import { render, screen } from "@testing-library/react"
import { BeforeApplyingForSale, BeforeApplyingType } from "../../components/BeforeApplyingForSale"

describe("BeforeApplyingForSale", () => {
  it("display Before Applying when type is directory", () => {
    const { asFragment } = render(
      <BeforeApplyingForSale beforeApplyingType={BeforeApplyingType.DIRECTORY} />
    )

    expect(asFragment()).toMatchSnapshot()
  })

  it("display Before Applying when type is listing detail", () => {
    const { asFragment } = render(
      <BeforeApplyingForSale beforeApplyingType={BeforeApplyingType.LISTING_DETAILS} />
    )

    expect(asFragment()).toMatchSnapshot()
  })

  it("display Before Applying when type is Habitat listing detail", () => {
    const { asFragment } = render(
      <BeforeApplyingForSale beforeApplyingType={BeforeApplyingType.LISTING_DETAILS_HABITAT} />
    )

    expect(asFragment()).toMatchSnapshot()
  })

  // Given a Habitat listing with a Building Selection Criteria URL
  // When I view the "Before applying" list in the Eligibility section
  // Then "our full list of requirements" links to that URL
  it("links the Habitat full list of requirements to the Building Selection Criteria URL", () => {
    const buildingSelectionCriteriaUrl = "https://example.org/building-selection-criteria"

    render(
      <BeforeApplyingForSale
        beforeApplyingType={BeforeApplyingType.LISTING_DETAILS_HABITAT}
        buildingSelectionCriteriaUrl={buildingSelectionCriteriaUrl}
      />
    )

    expect(screen.getByRole("link", { name: "our full list of requirements" })).toHaveAttribute(
      "href",
      buildingSelectionCriteriaUrl
    )
  })

  // Given a Habitat listing whose Building Selection Criteria URL is valid but not in normal form
  // When I view the "Before applying" list in the Eligibility section
  // Then "our full list of requirements" links to the normalized URL, so the raw text can't change
  //   the markup or the destination
  it.each([
    ["has a trailing newline", "https://example.org/criteria\n", "https://example.org/criteria"],
    ["contains a double quote and <", 'https://example.org/a"b<c', "https://example.org/a%22b%3Cc"],
    ["contains a plain &", "https://example.org/x?a=1&b=2", "https://example.org/x?a=1&b=2"],
    [
      "contains a literal &amp;",
      "https://example.org/x?a=1&amp;b=2",
      "https://example.org/x?a=1&amp;b=2",
    ],
  ])(
    "links the Habitat full list of requirements to the normalized URL when the Building Selection Criteria URL %s",
    (_case, buildingSelectionCriteriaUrl, expectedHref) => {
      render(
        <BeforeApplyingForSale
          beforeApplyingType={BeforeApplyingType.LISTING_DETAILS_HABITAT}
          buildingSelectionCriteriaUrl={buildingSelectionCriteriaUrl}
        />
      )

      expect(screen.getByRole("link", { name: "our full list of requirements" })).toHaveAttribute(
        "href",
        expectedHref
      )
    }
  )

  // Given a Habitat listing whose Building Selection Criteria URL is not set or malformed
  // When I view the "Before applying" list in the Eligibility section
  // Then "our full list of requirements" still looks like a link but goes nowhere (no href),
  //   instead of sending applicants to another listing's Habitat page
  it.each([
    ["not set", undefined],
    ["blank", ""],
    ["not http(s)", "javascript:alert(1)"],
    ["missing a scheme", "habitatgsf.org/criteria"],
    ["containing a single quote", "https://example.org/a'b"],
  ])(
    "the Habitat full list of requirements goes nowhere when the Building Selection Criteria URL is %s",
    (_case, url) => {
      render(
        <BeforeApplyingForSale
          beforeApplyingType={BeforeApplyingType.LISTING_DETAILS_HABITAT}
          buildingSelectionCriteriaUrl={url}
        />
      )

      expect(
        screen.queryByRole("link", { name: "our full list of requirements" })
      ).not.toBeInTheDocument()
      const deadEndLink = screen.getByText("our full list of requirements")
      expect(deadEndLink.tagName).toBe("A")
      expect(deadEndLink).not.toHaveAttribute("href")
    }
  )
})
