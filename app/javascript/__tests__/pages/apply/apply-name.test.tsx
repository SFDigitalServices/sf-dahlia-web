import React from "react"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { t } from "@bloom-housing/ui-components"
import ApplyStepName from "../../../pages/apply/components/ApplyStepName"
import { renderAndLoadAsync } from "../../__util__/renderUtils"

describe("<ApplyStepName />", () => {
  it("validates and saves applicant information", async () => {
    const onNext = jest.fn()
    const user = userEvent.setup()

    await renderAndLoadAsync(
      <ApplyStepName
        formData={{}}
        onBack={jest.fn()}
        onNext={onNext}
        onSectionCompletionChange={jest.fn()}
      />
    )

    await user.type(screen.getByLabelText(t("label.firstName.sentenceCase")), "Jane")
    await user.type(screen.getByLabelText(t("label.lastName.sentenceCase")), "Doe")
    await user.type(screen.getByLabelText(t("label.dobMonth")), "1")
    await user.type(screen.getByLabelText(t("label.dobDay")), "2")
    await user.type(screen.getByLabelText(t("label.dobYear")), "1990")
    await user.type(
      screen.getByRole("textbox", { name: t("label.applicantEmail") }),
      "jane@example.com"
    )
    await user.click(screen.getByText(t("t.next")))

    expect(onNext).toHaveBeenCalledWith(
      expect.objectContaining({
        primaryApplicant: expect.objectContaining({
          firstName: "Jane",
          lastName: "Doe",
          birthMonth: "1",
          birthDate: "2",
          birthYear: "1990",
          email: "jane@example.com",
        }),
      })
    )
  })
})
