import React from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ApplyDebug from "../../../pages/apply/components/ApplyDebug"
import { openRentalListing } from "../../data/RailsRentalListing/listing-rental-open"

describe("<ApplyDebug />", () => {
  const onStepChange = jest.fn()
  const props = {
    currentStep: "intro" as const,
    steps: ["intro", "overview", "name"] as Array<"intro" | "overview" | "name">,
    hideLayout: true,
    listing: openRentalListing,
    formData: { testField: "test value" },
    completedSections: { "shortFormNav.you": true },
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

  it("shows schema-free step, form, and section data", async () => {
    const user = userEvent.setup()
    render(<ApplyDebug {...props} />)

    await user.click(screen.getByRole("button", { name: /show step info/i }))
    await user.click(screen.getByRole("button", { name: /show form data/i }))
    await user.click(screen.getByRole("button", { name: /show completed sections/i }))

    expect(screen.getByText(/"slug": "intro"/)).not.toBeNull()
    expect(screen.getByText(/"testField": "test value"/)).not.toBeNull()
    expect(screen.getByText(/"shortFormNav.you": true/)).not.toBeNull()
  })

  it("links to the equivalent legacy Angular form", () => {
    render(<ApplyDebug {...props} />)

    expect(screen.getByRole("link", { name: /angular form/i })).toHaveAttribute(
      "href",
      `/listings/${openRentalListing.listingID}/apply-welcome/intro`
    )
  })
})
