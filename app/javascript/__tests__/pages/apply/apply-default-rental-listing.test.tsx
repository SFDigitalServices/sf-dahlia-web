/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { screen } from "@testing-library/react"
import { t } from "@bloom-housing/ui-components"
import userEvent from "@testing-library/user-event"
import { useNavigate, useParams } from "react-router"
import ApplyDefaultRentalListing from "../../../pages/apply/apply-default-rental-listing"
import { useFeatureFlag } from "../../../hooks/useFeatureFlag"
import { getListingDetailPath } from "../../../util/routeUtil"
import {
  mockWindowLocation,
  renderAndLoadAsync,
  restoreWindowLocation,
} from "../../__util__/renderUtils"
import { openRentalListing } from "../../data/RailsRentalListing/listing-rental-open"
import { preferences } from "../../data/RailsListingPreferences/lottery-preferences-default"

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
  useNavigate: jest.fn(),
  useParams: jest.fn(),
}))

describe("<ApplyDefaultRentalListing />", () => {
  let originalLocation: Location
  const navigate = jest.fn()

  beforeEach(() => {
    originalLocation = mockWindowLocation()
    ;(useNavigate as jest.Mock).mockReturnValue(navigate)
    ;(useParams as jest.Mock).mockReturnValue({ id: "a0123", step: "intro" })
    axios.get
      .mockResolvedValueOnce({ data: { listing: openRentalListing } })
      .mockResolvedValueOnce({ data: { preferences } })
  })

  afterEach(() => {
    jest.restoreAllMocks()
    restoreWindowLocation(originalLocation)
  })

  it("navigates to another configured apply step", async () => {
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: true,
    })
    const user = userEvent.setup()

    await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />, undefined, [
      "/listings/a0123/apply/intro",
    ])
    await user.click(screen.getByText("Begin"))

    expect(navigate).toHaveBeenCalledWith("/listings/a0123/apply/overview")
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

  it("generates navigation sections from the configured steps", async () => {
    ;(useParams as jest.Mock).mockReturnValue({ id: "a0123", step: "name" })
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: true,
    })

    await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />)

    expect(screen.getByText(t("shortFormNav.you"))).not.toBeNull()
    expect(screen.getByText(t("shortFormNav.household"))).not.toBeNull()
    expect(screen.getByText(t("shortFormNav.income"))).not.toBeNull()
    expect(screen.getByText(t("shortFormNav.preferences"))).not.toBeNull()
    expect(screen.getByText(t("shortFormNav.review"))).not.toBeNull()
  })

  it("keeps later sections unavailable when an uncompleted section fails validation", async () => {
    ;(useParams as jest.Mock).mockReturnValue({ id: "a0123", step: "name" })
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: true,
    })
    const user = userEvent.setup()

    await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />)
    await user.click(screen.getByRole("button", { name: t("t.next") }))

    expect(screen.queryByRole("button", { name: t("shortFormNav.household") })).toBeNull()
  })

  it("makes later sections unavailable when a completed section becomes invalid", async () => {
    ;(useParams as jest.Mock).mockReturnValue({
      id: "a0123",
      step: "alternate-contact-phone-address",
    })
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: true,
    })
    const user = userEvent.setup()
    const { rerender } = await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />)

    await user.click(screen.getByRole("button", { name: "Next" }))
    ;(useParams as jest.Mock).mockReturnValue({ id: "a0123", step: "name" })
    rerender(<ApplyDefaultRentalListing assetPaths={{}} />)

    expect(screen.getByRole("button", { name: t("shortFormNav.household") })).not.toBeNull()

    await user.click(screen.getByRole("button", { name: t("t.next") }))
    await user.click(screen.getByRole("button", { name: t("t.next") }))

    expect(screen.queryByRole("button", { name: t("shortFormNav.household") })).toBeNull()
  })

  it("renders a placeholder for an additional configured step", async () => {
    ;(useParams as jest.Mock).mockReturnValue({ id: "a0123", step: "review-application" })
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: true,
    })

    await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />)

    expect(screen.getByText("Review Application Step")).not.toBeNull()
  })

  it("navigates to the next configured placeholder step", async () => {
    ;(useParams as jest.Mock).mockReturnValue({ id: "a0123", step: "household-overview" })
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: true,
    })
    const user = userEvent.setup()

    await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />)
    await user.click(screen.getByText("Next"))

    expect(navigate).toHaveBeenCalledWith("/listings/a0123/apply/household-members")
  })

  it("redirects to listing details when the feature flag is off", async () => {
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: false,
    })

    await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />)

    expect(window.location.assign).toHaveBeenCalledWith(`${getListingDetailPath()}/a0123`)
  })

  it("redirects invalid steps to the 404 page", async () => {
    ;(useParams as jest.Mock).mockReturnValue({ id: "a0123", step: "invalid-step" })
    ;(useFeatureFlag as jest.Mock).mockReturnValue({
      flagsReady: true,
      unleashFlag: true,
    })

    await renderAndLoadAsync(<ApplyDefaultRentalListing assetPaths={{}} />)

    expect(window.location.assign).toHaveBeenCalledWith("/404.html")
  })
})
