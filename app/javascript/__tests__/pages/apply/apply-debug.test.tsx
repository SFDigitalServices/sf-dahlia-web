import React from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ApplyDebug from "../../../pages/apply/components/ApplyDebug"
import { openRentalListing } from "../../data/RailsRentalListing/listing-rental-open"
import { preferences } from "../../data/RailsListingPreferences/lottery-preferences-default"

describe("<ApplyDebug />", () => {
  const onStepChange = jest.fn()
  const props = {
    currentStep: "intro" as const,
    steps: ["intro", "overview", "name"] as Array<"intro" | "overview" | "name">,
    hideLayout: true,
    listing: openRentalListing,
    preferences,
    formData: { testField: "test value" },
    onStepChange,
  }

  beforeEach(() => {
    onStepChange.mockClear()
  })

  it("shows steps and navigates to another step", async () => {
    const user = userEvent.setup()
    render(<ApplyDebug {...props} />)

    await user.click(screen.getByRole("button", { name: /show steps/i }))
    await user.click(screen.getByRole("button", { name: "overview" }))

    expect(onStepChange).toHaveBeenCalledWith("overview")
  })

  it("shows schema-free step and form data", async () => {
    const user = userEvent.setup()
    render(<ApplyDebug {...props} />)

    await user.click(screen.getByRole("button", { name: /show step info/i }))
    await user.click(screen.getByRole("button", { name: /show form data/i }))

    expect(screen.getByText(/"slug": "intro"/)).not.toBeNull()
    expect(screen.getByText(/"testField": "test value"/)).not.toBeNull()
  })

  it("shows and hides preference data", async () => {
    const user = userEvent.setup()
    render(<ApplyDebug {...props} />)

    await user.click(screen.getByRole("button", { name: /show preference data/i }))
    expect(screen.getByText(/"listingPreferenceID": "a0l4U00001c7x5mQAA"/)).not.toBeNull()

    await user.click(screen.getByRole("button", { name: /hide preference data/i }))
    expect(screen.queryByText(/"listingPreferenceID": "a0l4U00001c7x5mQAA"/)).toBeNull()
  })

  it("shows and hides listing data", async () => {
    const user = userEvent.setup()
    render(<ApplyDebug {...props} />)
    const listingData = `"listingID": "${openRentalListing.listingID}"`

    await user.click(screen.getByRole("button", { name: /show listing data/i }))
    expect(screen.getByText(listingData, { exact: false })).not.toBeNull()

    await user.click(screen.getByRole("button", { name: /hide listing data/i }))
    expect(screen.queryByText(listingData, { exact: false })).toBeNull()
  })

  it("links to the equivalent legacy Angular form", () => {
    render(<ApplyDebug {...props} />)

    expect(screen.getByRole("link", { name: /angular form/i })).toHaveAttribute(
      "href",
      `/listings/${openRentalListing.listingID}/apply-welcome/intro`
    )
  })
})
