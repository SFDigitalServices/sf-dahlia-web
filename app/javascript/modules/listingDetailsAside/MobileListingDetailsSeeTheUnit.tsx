import React, { useEffect } from "react"
import { ListingDetailItem, t, Mobile } from "@bloom-housing/ui-components"
import { RailsListing } from "../listings/SharedHelpers"
import { ListingDetailsSeeTheUnit } from "./ListingDetailsSeeTheUnit"
import { ListingDetailsInfoSession } from "./ListingDetailsInfoSession"

export interface ListingDetailsSidebarProps {
  listing: RailsListing
  imageSrc: string
}

export const MobileListingDetailsSeeTheUnit = ({
  listing,
  imageSrc,
}: ListingDetailsSidebarProps) => {
  useEffect(() => {
    const openInformationSessions = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element) ||
        !event.target.closest('a[href="#information-sessions"]')
      ) {
        return
      }

      const target = document.querySelector<HTMLElement>(
        '[data-accordion-component="AccordionItemPanel"] #information-sessions'
      )
      const panel = target?.closest<HTMLElement>('[data-accordion-component="AccordionItemPanel"]')
      const button = panel?.parentElement?.querySelector<HTMLElement>(
        '[data-accordion-component="AccordionItemButton"]'
      )
      if (!target || !button) return

      if (button.getAttribute("aria-expanded") === "false") button.click()
      window.requestAnimationFrame(() => target.scrollIntoView())
    }

    document.addEventListener("click", openInformationSessions)
    // Clean up the event listener on unmount
    return () => document.removeEventListener("click", openInformationSessions)
  }, [])

  return (
    listing && (
      <Mobile>
        <ListingDetailItem
          imageAlt={""}
          imageSrc={imageSrc}
          title={t("label.seeTheUnit")}
          hideHeader={true}
          desktopClass="header-hidden"
          subtitle=""
        >
          <ListingDetailsInfoSession listing={listing} />
          <ListingDetailsSeeTheUnit listing={listing} />
        </ListingDetailItem>
      </Mobile>
    )
  )
}
