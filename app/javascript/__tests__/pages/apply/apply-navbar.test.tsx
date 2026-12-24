import React from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { t } from "@bloom-housing/ui-components"
import ApplyNavbar, { type ApplySectionInfo } from "../../../pages/apply/components/ApplyNavbar"

const sectionMap: ApplySectionInfo[] = [
  { name: "shortFormNav.you", stepSlugs: ["you-step"] },
  { name: "shortFormNav.household", stepSlugs: ["household-step"] },
  { name: "shortFormNav.income", stepSlugs: ["income-step"] },
]

describe("<ApplyNavbar />", () => {
  it("navigates to the first step of an accessible section", async () => {
    const onNavigate = jest.fn()
    const user = userEvent.setup()

    render(
      <ApplyNavbar
        sectionMap={sectionMap}
        currentSectionName="shortFormNav.you"
        completedSections={{ "shortFormNav.you": true }}
        onNavigate={onNavigate}
      />
    )

    await user.click(screen.getByRole("button", { name: t("shortFormNav.household") }))

    expect(onNavigate).toHaveBeenCalledWith("household-step")
  })

  it("allows earlier completed sections and blocks later sections when current is incomplete", () => {
    render(
      <ApplyNavbar
        sectionMap={sectionMap}
        currentSectionName="shortFormNav.household"
        completedSections={{
          "shortFormNav.you": true,
          "shortFormNav.household": false,
          "shortFormNav.income": true,
        }}
        onNavigate={jest.fn()}
      />
    )

    expect(screen.getByRole("button", { name: t("shortFormNav.you") })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: t("shortFormNav.income") })).not.toBeInTheDocument()
    expect(screen.getByText(t("shortFormNav.income"))).toHaveAttribute("aria-disabled", "true")
  })
})
