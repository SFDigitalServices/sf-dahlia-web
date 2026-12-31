import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { t } from "@bloom-housing/ui-components"
import { FormProvider, useForm } from "react-hook-form"
import ApplySectionEmail, {
  EMAIL_FIELD,
  NO_EMAIL_FIELD,
} from "../../../pages/apply/components/ApplySectionEmail"

const EmailSectionForm = () => {
  const formMethods = useForm({
    defaultValues: {
      [EMAIL_FIELD]: "invalid",
      [NO_EMAIL_FIELD]: false,
    },
  })
  const handleSubmit = formMethods.handleSubmit(jest.fn())

  return (
    <FormProvider {...formMethods}>
      {/* eslint-disable-next-line @typescript-eslint/no-misused-promises */}
      <form onSubmit={handleSubmit}>
        <ApplySectionEmail />
        <button type="submit">Submit</button>
      </form>
    </FormProvider>
  )
}

describe("<ApplySectionEmail />", () => {
  it("clears the email value and error when no email is selected", async () => {
    const user = userEvent.setup()
    render(<EmailSectionForm />)
    const emailInput = screen.getByRole("textbox")
    const noEmailCheckbox = screen.getByRole("checkbox", {
      name: t("label.applicantNoEmail"),
    })

    await user.click(screen.getByRole("button", { name: "Submit" }))
    expect(await screen.findByText(t("error.email"))).toBeInTheDocument()

    await user.click(noEmailCheckbox)

    expect(emailInput).toBeDisabled()
    expect(emailInput).toHaveValue("")
    await waitFor(() => {
      expect(screen.queryByText(t("error.email"))).not.toBeInTheDocument()
    })

    await user.click(noEmailCheckbox)
    expect(emailInput).not.toBeDisabled()
  })
})
