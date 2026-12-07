import React from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { Desktop, ListingDetails } from "@bloom-housing/ui-components"
import { ListingDetailsHabitat } from "../../../modules/listingDetails/ListingDetailsHabitat"
import { ListingDetailsInfoSession } from "../../../modules/listingDetailsAside/ListingDetailsInfoSession"
import { MobileListingDetailsSeeTheUnit } from "../../../modules/listingDetailsAside/MobileListingDetailsSeeTheUnit"
import { habitatListing } from "../../data/RailsSaleListing/listing-sale-habitat"
import { openSaleListing } from "../../data/RailsSaleListing/listing-sale-open"

describe("information session link", () => {
  const listing = { ...habitatListing, Information_Sessions: openSaleListing.Information_Sessions }
  let animationFrames: FrameRequestCallback[]

  const renderPage = (mobile: boolean, withSessions = true) => {
    const pageListing = withSessions ? listing : { ...listing, Information_Sessions: [] }
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query.includes("max-width") ? mobile : !mobile,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }))

    return render(
      <>
        <ListingDetailsHabitat listing={pageListing} />
        <Desktop>
          <ListingDetailsInfoSession listing={pageListing} />
        </Desktop>
        <ListingDetails>
          <MobileListingDetailsSeeTheUnit listing={pageListing} imageSrc="listing-units.svg" />
        </ListingDetails>
      </>
    )
  }

  beforeEach(() => {
    animationFrames = []
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      animationFrames.push(callback)
      return animationFrames.length
    })
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("opens the mobile accordion and scrolls to the session, including on repeated clicks", () => {
    const { container } = renderPage(true)
    const link = container.querySelector('a[href="#information-sessions"]')
    const target = container.querySelector("#information-sessions")
    const scrollIntoView = jest.spyOn(target, "scrollIntoView")
    const button = screen.getByRole("button", { name: /see the unit/i })
    expect(container.querySelectorAll("#information-sessions")).toHaveLength(1)
    expect(button).toHaveAttribute("aria-expanded", "false")

    fireEvent.click(link)
    expect(button).toHaveAttribute("aria-expanded", "true")
    act(() => animationFrames.shift()(0))
    expect(scrollIntoView).toHaveBeenCalledTimes(1)

    fireEvent.click(link)
    expect(button).toHaveAttribute("aria-expanded", "true")
    act(() => animationFrames.shift()(0))
    expect(scrollIntoView).toHaveBeenCalledTimes(2)

    fireEvent.click(button)
    expect(button).toHaveAttribute("aria-expanded", "false")
    fireEvent.click(link)
    expect(button).toHaveAttribute("aria-expanded", "true")
  })

  it("leaves desktop fragment navigation to the browser", () => {
    const { container } = renderPage(false)
    expect(container.querySelectorAll("#information-sessions")).toHaveLength(1)
    fireEvent.click(container.querySelector('a[href="#information-sessions"]'))
    expect(window.requestAnimationFrame).not.toHaveBeenCalled()
  })

  it("does not intercept modified clicks", () => {
    const { container } = renderPage(true)
    const button = screen.getByRole("button", { name: /see the unit/i })
    fireEvent.click(container.querySelector('a[href="#information-sessions"]'), { ctrlKey: true })
    expect(button).toHaveAttribute("aria-expanded", "false")
    expect(window.requestAnimationFrame).not.toHaveBeenCalled()
  })

  it("does nothing when there are no information sessions", () => {
    const { container } = renderPage(true, false)
    fireEvent.click(container.querySelector('a[href="#information-sessions"]'))
    expect(window.requestAnimationFrame).not.toHaveBeenCalled()
  })
})
