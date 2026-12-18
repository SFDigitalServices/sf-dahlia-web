/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { screen } from "@testing-library/react"
import { useParams } from "react-router"
import ApplyDefaultRentalListing from "../../../pages/apply/apply-default-rental-listing"
import { useFeatureFlag } from "../../../hooks/useFeatureFlag"
import { getListingDetailPath } from "../../../util/routeUtil"
import {
  mockWindowLocation,
  renderAndLoadAsync,
  restoreWindowLocation,
} from "../../__util__/renderUtils"
import { openRentalListing } from "../../data/RailsRentalListing/listing-rental-open"

const axios = require("axios")

jest.mock("axios")

jest.mock("react-helmet-async", () => ({
  HelmetProvider: ({ children }: { children: React.ReactNode }) => children,
  Helmet: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock("../../../hooks/useFeatureFlag", () => ({
  useFeatureFlag: jest.fn(),
}))

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useParams: jest.fn(),
}))

describe("<ApplyDefaultRentalListing />", () => {
  let originalLocation: Location

  beforeEach(() => {
    originalLocation = mockWindowLocation()
    ;(useParams as jest.Mock).mockReturnValue({ id: "a0123", step: "intro" })
    axios.get.mockResolvedValueOnce({ data: { listing: openRentalListing } })
  })

  afterEach(() => {
    jest.restoreAllMocks()
    restoreWindowLocation(originalLocation)
  })

  it("renders the requested application page without a JSON schema", async () => {
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: true,
    })

    await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />, undefined, [
      "/listings/a0123/apply/intro",
    ])

    expect(screen.getByText("Begin")).not.toBeNull()
    expect(screen.getByText(openRentalListing.Name)).not.toBeNull()
  })

  it("redirects to listing details when the feature flag is off", async () => {
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: false,
    })

    await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />)

    expect(window.location.assign).toHaveBeenCalledWith(`${getListingDetailPath()}/a0123`)
  })
})
