import React, { useContext, useState } from "react"
import { useNavigate } from "react-router"

import {
  AppearanceStyleType,
  Button,
  Heading,
  LinkButton,
  MultiLineAddress,
  OrDivider,
  SidebarBlock,
  t,
} from "@bloom-housing/ui-components"
import { RailsListing } from "../listings/SharedHelpers"
import {
  acceptingPaperApplications,
  getFcfsSalesListingState,
  isFcfsSalesListing,
  isHabitatListing,
  isOpen,
  isRental,
  paperApplicationURLs,
  habitatLinkHref,
} from "../../util/listingUtil"
import { getSfGovUrl, renderInlineMarkup, withoutLinkDestinations } from "../../util/languageUtil"
import "./ListingDetailsApply.scss"
import { getAddProfilePath, getSignInPath, localizedPath } from "../../util/routeUtil"
import { ListingState } from "../listings/ListingState"
import { useFeatureFlag } from "../../hooks/useFeatureFlag"
import { UNLEASH_FLAG } from "../constants"
import UserContext from "../../authentication/context/UserContext"
import { useAuthSession } from "../../authentication/session/AuthSessionProvider"

export interface ListingDetailsApplyProps {
  listing: RailsListing
}

const FcfsBmrSalesHowToApply = ({ listingId }: { listingId: string }) => (
  <SidebarBlock
    className="fcfs-bmr-how-to-apply"
    title={t("listings.apply.howToApply")}
    priority={2}
  >
    <div className="fcfs-bmr-how-to-apply__list">
      <ol className="numbered-list text-black text-base">
        <li>{t("listings.fcfs.bmrSales.howToApply.step1")}</li>
        <li>{t("listings.fcfs.bmrSales.howToApply.step2")}</li>
        <li>{t("listings.fcfs.bmrSales.howToApply.step3")}</li>
      </ol>
    </div>
    <Button
      styleType={AppearanceStyleType.primary}
      className={"w-full"}
      transition={true}
      onClick={() => (window.location.href = localizedPath(`listings/${listingId}/how-to-apply`))}
      ariaLabel={t("listings.fcfs.bmrSales.howToApply.aria")}
    >
      {t("t.getStarted")}
    </Button>
  </SidebarBlock>
)

const ordinalHeader = (ordinal: number, title: string) => {
  return (
    <Heading priority={2} className={"text-gray-950 text-xl -mt-2 mb-3"}>
      <span className={"text-blue-500 mr-2"}>{ordinal}</span>
      {title}
    </Heading>
  )
}

const ApplyButton = ({ href }: { href: string }) => (
  <LinkButton
    styleType={AppearanceStyleType.primary}
    className={"w-full"}
    transition={true}
    href={href}
  >
    {t("label.applyOnline")}
  </LinkButton>
)

const ApplyButtonDev = ({
  href,
  buttonName,
}: {
  href: string
  buttonName?: string
  redButton?: boolean
}) => (
  <LinkButton
    styleType={AppearanceStyleType.alert}
    className={"w-full mt-4"}
    transition={true}
    href={href}
  >
    {buttonName}
  </LinkButton>
)

const ApplyButtonWithLocationState = ({
  href,
  state,
}: {
  href: string
  state: Record<string, unknown>
}) => {
  const navigate = useNavigate()

  return (
    <Button
      styleType={AppearanceStyleType.primary}
      className={"w-full"}
      transition={true}
      onClick={() => {
        void navigate(href, { state })
      }}
    >
      {t("label.applyOnline")}
    </Button>
  )
}

const ClerkApplyOnlineButton = ({ applyLink }: { applyLink: string }) => {
  const { status } = useAuthSession()
  const { profile, initialStateLoaded } = useContext(UserContext)
  const isSignedIn = status.kind === "signedIn"

  if (isSignedIn && profile) return <ApplyButton href={applyLink} />
  if (status.kind === "signedOut")
    return <ApplyButtonWithLocationState href={getSignInPath()} state={{ returnUrl: applyLink }} />
  if (isSignedIn && initialStateLoaded && !profile)
    return (
      <ApplyButtonWithLocationState href={getAddProfilePath()} state={{ returnUrl: applyLink }} />
    )

  return null
}

/**
 * If the React form engine is enabled, link to the React application.
 * If Clerk is enabled and the user has an incomplete profile, redirect to the add profile page.
 * Otherwise, link to the Angular application.
 */
const ApplyOnlineButton = ({ listingId }: { listingId: string }) => {
  const { unleashFlag: clerkEnabled, flagsReady } = useFeatureFlag(UNLEASH_FLAG.CLERK_AUTH, false)
  const { unleashFlag: listingApplyRewrite } = useFeatureFlag(
    UNLEASH_FLAG.LISTING_APPLY_REWRITE,
    false
  )
  const applyLinkAngular = localizedPath(`listings/${listingId}/apply-welcome/intro`)
  const applyLinkReact = localizedPath(`listings/${listingId}/apply/intro`)
  const applyLinkFormEngine = localizedPath(`listings/${listingId}/apply-form-engine/intro`)

  const reactApplyButtons = (
    <>
      <ApplyButtonDev href={applyLinkReact} buttonName="APPLY WITH ANGU-LATER" />
      <ApplyButtonDev href={applyLinkFormEngine} buttonName="APPLY WITH FORM ENGINE" />
    </>
  )

  if (flagsReady && clerkEnabled) {
    return (
      <>
        <ClerkApplyOnlineButton applyLink={applyLinkAngular} />
        {listingApplyRewrite && reactApplyButtons}
      </>
    )
  }

  return (
    <>
      <ApplyButton href={applyLinkAngular} />
      {flagsReady && listingApplyRewrite && reactApplyButtons}
    </>
  )
}

const habitatFulfillEligibilityRequirements = (buildingSelectionCriteriaUrl?: string) => {
  const href = habitatLinkHref(buildingSelectionCriteriaUrl)
  return href
    ? t("listings.apply.fulfillEligibilityRequirements", { url: href })
    : withoutLinkDestinations(t("listings.apply.fulfillEligibilityRequirements"))
}

const StandardHowToApply = ({
  listingId,
  isListingRental,
  isHabitatListing,
  acceptingPaperApps,
  buildingSelectionCriteriaUrl,
}: {
  listingId: string
  isListingRental: boolean
  isHabitatListing: boolean
  acceptingPaperApps: boolean
  buildingSelectionCriteriaUrl?: string
}) => {
  const [paperApplicationsOpen, setPaperApplicationsOpen] = useState(false)

  return (
    <SidebarBlock title={t("listings.apply.howToApply")} priority={2}>
      {!isListingRental && (
        <>
          <p className={"mb-4"}>
            {renderInlineMarkup(
              isHabitatListing
                ? habitatFulfillEligibilityRequirements(buildingSelectionCriteriaUrl)
                : t("listings.apply.fulfillEligibilityRequirements", {
                    url: getSfGovUrl(
                      "https://sf.gov/determine-if-you-can-buy-affordable-housing-program"
                    ),
                  })
            )}
          </p>
          {!isHabitatListing && (
            <p className={"mb-4"}>{t("listings.apply.eligibilityRequirementDescription")}</p>
          )}
        </>
      )}
      <ApplyOnlineButton listingId={listingId} />
      {process.env.COVID_UPDATE && (
        <div className={"mt-4"}>
          <Heading priority={2} className={"text-base text-gray-800 font-sans"}>
            {t("listings.apply.covidUpdate")}
          </Heading>
          <div className={"text-gray-700 text-base mt-2"}>
            {t("listings.apply.covidUpdateInfo")}
          </div>
        </div>
      )}
      {acceptingPaperApps && (
        <>
          <OrDivider bgColor={"white"} />
          {ordinalHeader(1, t("listings.apply.getAPaperApplication"))}
          {t("listings.apply.paperApplicationsMustBeMailed")}
          <Button
            className={"w-full mt-4"}
            transition={true}
            icon={"arrowDown"}
            iconPlacement={"right"}
            onClick={() => setPaperApplicationsOpen(!paperApplicationsOpen)}
          >
            {t("label.downloadApplication")}
          </Button>
          {paperApplicationsOpen && acceptingPaperApplications && (
            <div className={"flex w-full items-center justify-center flex-col"}>
              {paperApplicationURLs(isListingRental).map((app) => {
                return (
                  <span className={"pt-4"} key={app.languageString}>
                    <LinkButton
                      href={app.fileURL}
                      unstyled
                      className={"m-0 no-underline"}
                      newTab={true}
                    >
                      {app.languageString}
                    </LinkButton>
                  </span>
                )
              })}
            </div>
          )}
        </>
      )}
    </SidebarBlock>
  )
}

export const ListingDetailsApply = ({ listing }: ListingDetailsApplyProps) => {
  const isFcfsBmrSales = isFcfsSalesListing(listing)
  const listingState = getFcfsSalesListingState(listing)

  // FCFS BMR Sales rely on listing states
  // Other listings use the isOpen function
  if (isFcfsBmrSales ? listingState === ListingState.Closed : !isOpen(listing)) return null

  const isListingRental = isRental(listing)

  const acceptingPaperApps = acceptingPaperApplications(listing)

  const howToApplyBlock = isFcfsBmrSales ? (
    <FcfsBmrSalesHowToApply listingId={listing.listingID} />
  ) : (
    <StandardHowToApply
      listingId={listing.listingID}
      isListingRental={isListingRental}
      isHabitatListing={isHabitatListing(listing)}
      acceptingPaperApps={acceptingPaperApps}
      buildingSelectionCriteriaUrl={listing.Building_Selection_Criteria}
    />
  )

  const submitPaperApplicationBlocks = (
    <>
      <SidebarBlock className={"bg-blue-100"} priority={2}>
        {ordinalHeader(2, t("listings.apply.submitAPaperApplication"))}
        {t("listings.apply.includeAnEnvelope")}
      </SidebarBlock>
      <SidebarBlock
        className={"bg-blue-100"}
        styleType={"capsWeighted"}
        title={t("listings.apply.sendByUsMail")}
        priority={2}
      >
        <div className={"mb-2 text-gray-950 text-base"}>
          <MultiLineAddress
            address={{
              placeName: listing.Application_Organization,
              street: listing.Application_Street_Address,
              city: listing.Application_City,
              zipCode: listing.Application_Postal_Code,
              state: listing.Application_State,
            }}
          />
        </div>
        {t("listings.apply.applicationsMustBeReceivedByDeadline")}
      </SidebarBlock>
      <SidebarBlock className={"bg-blue-100"} priority={2}>
        {t("listings.doNotApplyOneAndPaperOrMultiple")}
      </SidebarBlock>
    </>
  )

  return (
    <div className="md:px-0 px-2">
      {howToApplyBlock}
      {!isFcfsBmrSales && acceptingPaperApps && submitPaperApplicationBlocks}
    </div>
  )
}
