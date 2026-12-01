import React from "react"
import { render, screen } from "@testing-library/react"
import { useAuth } from "@clerk/react"
import { userEvent } from "@testing-library/user-event"
import { MemoryRouter, useNavigate } from "react-router"
import { ListingDetailsApply } from "../../../modules/listingDetailsAside/ListingDetailsApply"
import { openSaleListing } from "../../data/RailsSaleListing/listing-sale-open"
import { closedRentalListing } from "../../data/RailsRentalListing/listing-rental-closed"
import { habitatListing } from "../../data/RailsSaleListing/listing-sale-habitat"
import { setupUserContext } from "../../__util__/accountUtils"
import { getAddProfilePath, getSignInPath, localizedPath } from "../../../util/routeUtil"
import { useFeatureFlag } from "../../../hooks/useFeatureFlag"
import { UNLEASH_FLAG } from "../../../modules/constants"
import { AuthSessionProvider } from "../../../authentication/session/AuthSessionProvider"

jest.mock("../../../hooks/useFeatureFlag", () => ({
  useFeatureFlag: jest.fn(),
}))

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useNavigate: jest.fn(),
}))

const openHabitatListingWith = (buildingSelectionCriteria: string) => ({
  ...habitatListing,
  Application_Due_Date: "2032-12-02T01:00:00.000+0000",
  Building_Selection_Criteria: buildingSelectionCriteria,
})

describe("ListingDetailsApply", () => {
  let mockNavigate: jest.Mock

  beforeEach(() => {
    mockNavigate = jest.fn()
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    ;(useFeatureFlag as jest.Mock).mockImplementation((flagName: string) => ({
      flagsReady: true,
      unleashFlag: flagName === UNLEASH_FLAG.FORM_ENGINE,
    }))
  })

  it("does not render if listing is closed", () => {
    const { asFragment } = render(
      <MemoryRouter>
        <ListingDetailsApply listing={closedRentalListing} />
      </MemoryRouter>
    )

    expect(asFragment()).toMatchSnapshot()
  })

  it("renders if listing is open", () => {
    const { asFragment } = render(
      <MemoryRouter>
        <ListingDetailsApply listing={openSaleListing} />
      </MemoryRouter>
    )

    expect(asFragment()).toMatchSnapshot()
  })

  it(
    "displays habitat link for eligibility requirements when listing is habitat and is" + " open",
    () => {
      const openHabitatListing = {
        ...habitatListing,
        Application_Due_Date: "2032-12-02T01:00:00.000+0000",
      }

      const { asFragment } = render(
        <MemoryRouter>
          <ListingDetailsApply listing={openHabitatListing} />
        </MemoryRouter>
      )

      expect(asFragment()).toMatchSnapshot()
    }
  )

  describe("Habitat eligibility requirements link", () => {
    const renderEligibilityRequirementsLink = (
      listing: React.ComponentProps<typeof ListingDetailsApply>["listing"]
    ) => {
      render(
        <MemoryRouter>
          <ListingDetailsApply listing={listing} />
        </MemoryRouter>
      )
      return screen.getByRole("link", { name: "eligibility requirements" })
    }

    // Given a Habitat listing with a Building Selection Criteria URL
    // When I view the listing's "How to apply" section
    // Then "eligibility requirements" links to that URL, with the text unchanged
    it("links to the Building Selection Criteria URL when staff provide one", () => {
      const buildingSelectionCriteriaUrl = "https://example.org/building-selection-criteria"

      const link = renderEligibilityRequirementsLink(
        openHabitatListingWith(buildingSelectionCriteriaUrl)
      )

      expect(link).toHaveAttribute("href", buildingSelectionCriteriaUrl)
    })

    // Given a Habitat listing whose Building Selection Criteria URL is blank ("")
    // When I view the listing's "How to apply" section
    // Then "eligibility requirements" links to the current Habitat URL
    it("links to the fallback URL when Building Selection Criteria URL is blank", () => {
      const link = renderEligibilityRequirementsLink(openHabitatListingWith(""))

      expect(link).toHaveAttribute("href", "https://habitatgsf.org/amber-drive-sf/")
    })

    // Given a Habitat listing whose Building Selection Criteria URL is not http(s)
    // When I view the listing's "How to apply" section
    // Then "eligibility requirements" links to the current Habitat URL, never the unsafe value
    it("links to the fallback URL when Building Selection Criteria URL is not http(s)", () => {
      const link = renderEligibilityRequirementsLink(openHabitatListingWith("javascript:alert(1)"))

      expect(link).toHaveAttribute("href", "https://habitatgsf.org/amber-drive-sf/")
    })

    // Given a Habitat listing whose Building Selection Criteria URL has no scheme ("habitatgsf.org/criteria")
    // When I view the listing's "How to apply" section
    // Then "eligibility requirements" links to the current Habitat URL
    it("links to the fallback URL when Building Selection Criteria URL has no scheme", () => {
      const link = renderEligibilityRequirementsLink(
        openHabitatListingWith("habitatgsf.org/criteria")
      )

      expect(link).toHaveAttribute("href", "https://habitatgsf.org/amber-drive-sf/")
    })

    // Given a Habitat listing whose Building Selection Criteria URL contains a single quote
    // When I view the listing's "How to apply" section
    // Then "eligibility requirements" links to the current Habitat URL, not a truncated href
    it("links to the fallback URL when Building Selection Criteria URL contains a single quote", () => {
      const link = renderEligibilityRequirementsLink(
        openHabitatListingWith("https://example.org/a'b")
      )

      expect(link).toHaveAttribute("href", "https://habitatgsf.org/amber-drive-sf/")
    })

    // Given a non-Habitat sale listing with a Building Selection Criteria URL
    // When I view the listing's "How to apply" section
    // Then "eligibility requirements" still links to the sf.gov eligibility page
    it("keeps the sf.gov eligibility link for non-Habitat sale listings", () => {
      const link = renderEligibilityRequirementsLink({
        ...openSaleListing,
        Building_Selection_Criteria: "https://example.org/building-selection-criteria",
      })

      expect(link).toHaveAttribute(
        "href",
        "https://sf.gov/determine-if-you-can-buy-affordable-housing-program"
      )
    })
  })

  describe("when Clerk auth is enabled", () => {
    beforeEach(() => {
      ;(useFeatureFlag as jest.Mock).mockImplementation((flagName: string) => ({
        flagsReady: true,
        unleashFlag: flagName === UNLEASH_FLAG.CLERK_AUTH,
      }))
    })

    it("redirects signed out users to sign in", async () => {
      const user = userEvent.setup()
      setupUserContext({ loggedIn: false })

      render(<ListingDetailsApply listing={openSaleListing} />, { wrapper: AuthSessionProvider })

      await user.click(screen.getByRole("button", { name: /apply online/i }))

      expect(mockNavigate).toHaveBeenCalledWith(getSignInPath(), {
        state: {
          returnUrl: localizedPath(`listings/${openSaleListing.listingID}/apply-welcome/intro`),
        },
      })
    })

    it("redirects signed in users without a completed profile to the add profile page", () => {
      setupUserContext({ loggedIn: true, hasProfile: false })

      render(<ListingDetailsApply listing={openSaleListing} />, { wrapper: AuthSessionProvider })

      expect(screen.getByRole("link", { name: /apply online/i })).toHaveAttribute(
        "href",
        getAddProfilePath()
      )
    })

    it("does not render apply online while signed-in profile state is still loading", () => {
      const context = setupUserContext({ loggedIn: true, hasProfile: false })
      context.initialStateLoaded = false
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
      })

      render(<ListingDetailsApply listing={openSaleListing} />, { wrapper: AuthSessionProvider })

      expect(screen.queryByRole("link", { name: /apply online/i })).toBeNull()
    })

    it("uses the listing application link for signed in users with a profile", () => {
      setupUserContext({ loggedIn: true, hasProfile: true })
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
      })

      render(<ListingDetailsApply listing={openSaleListing} />, { wrapper: AuthSessionProvider })

      expect(screen.getByRole("link", { name: /apply online/i }).getAttribute("href")).toBe(
        `/listings/${openSaleListing.listingID}/apply-welcome/intro`
      )
    })

    it("does not render apply online while Clerk auth is loading", () => {
      setupUserContext({ loggedIn: false })
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: false,
        isSignedIn: false,
      })

      render(<ListingDetailsApply listing={openSaleListing} />, { wrapper: AuthSessionProvider })

      expect(screen.queryByRole("link", { name: /apply online/i })).toBeNull()
    })
  })
})
