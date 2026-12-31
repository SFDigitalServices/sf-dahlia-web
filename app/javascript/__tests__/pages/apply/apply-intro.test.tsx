import React from "react"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ApplyStepIntro from "../../../pages/apply/components/ApplyStepIntro"
import { openRentalListing } from "../../data/RailsRentalListing/listing-rental-open"
import { renderAndLoadAsync } from "../../__util__/renderUtils"

describe("<ApplyStepIntro />", () => {
  it("continues from each language button", async () => {
    const onNext = jest.fn()
    const user = userEvent.setup()

    await renderAndLoadAsync(<ApplyStepIntro listing={openRentalListing} onNext={onNext} />)

    for (const label of ["Begin", "Empezar", "開始", "Magsimula"]) {
      await user.click(screen.getByText(label))
    }

    expect(onNext).toHaveBeenCalledTimes(4)
  })
})
