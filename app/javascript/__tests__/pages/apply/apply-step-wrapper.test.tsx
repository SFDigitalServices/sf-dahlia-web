/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { t } from "@bloom-housing/ui-components"
import { useFormContext } from "react-hook-form"
import ApplyStepWrapper from "../../../pages/apply/components/ApplyStepWrapper"

const RequiredField = () => {
  const { register } = useFormContext()

  return (
    <input aria-label="Required field" name="requiredField" ref={register({ required: true })} />
  )
}

describe("<ApplyStepWrapper />", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("handles and clears validation errors", async () => {
    const onSectionCompletionChange = jest.fn()
    const user = userEvent.setup()

    render(
      <ApplyStepWrapper
        title="b1Name.title"
        defaultValues={{}}
        onBack={jest.fn()}
        onNext={jest.fn()}
        onSectionCompletionChange={onSectionCompletionChange}
      >
        <RequiredField />
      </ApplyStepWrapper>
    )

    await user.click(screen.getByRole("button", { name: t("t.next") }))

    await waitFor(() => {
      expect(screen.getByText(t("error.formSubmission"))).toBeInTheDocument()
    })
    expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    })
    expect(onSectionCompletionChange).toHaveBeenCalledWith(false)

    await user.click(screen.getByRole("button", { name: t("t.close") }))

    await waitFor(() => {
      expect(screen.queryByText(t("error.formSubmission"))).not.toBeInTheDocument()
    })
  })
})
