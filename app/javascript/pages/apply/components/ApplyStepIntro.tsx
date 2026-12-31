import React from "react"
import { t } from "@bloom-housing/ui-components"
import { Button, Heading, Message } from "@bloom-housing/ui-seeds"
import fallbackImg from "../../../../assets/images/bg@1200.jpg"
import type { RailsListing } from "../../../modules/listings/SharedHelpers"
import { formatTimeOfDay, localizedFormat } from "../../../util/languageUtil"
import { getListingAddressString } from "../../../util/listingUtil"
import { getSignInPath } from "../../../util/routeUtil"
import styles from "../../form/components/ListingApplyIntro.module.scss"

interface ApplyStepIntroProps {
  listing: RailsListing
  onNext: () => void
}

const ApplyStepIntro = ({ listing, onNext }: ApplyStepIntroProps) => {
  const imageUrl =
    listing?.Listing_Images?.length > 0
      ? listing.Listing_Images[0].displayImageURL
      : (listing?.imageURL ?? fallbackImg)

  return (
    <div className={styles["listing-apply-intro"]}>
      <Heading priority={1} size="2xl" className={styles["listing-apply-intro-title"]}>
        {t("a1Intro.title")}
      </Heading>
      <div className={styles["listing-apply-intro-image"]}>
        <div className={styles["listing-apply-intro-image-text"]}>
          <p className={styles["listing-apply-intro-name"]}>{listing.Name}</p>
          <p className={styles["listing-apply-intro-address"]}>
            {getListingAddressString(listing)}
          </p>
        </div>
        <img src={imageUrl} alt={listing.Name} />
      </div>
      <Message variant="primary-inverse" className={styles["listing-apply-intro-message"]}>
        {t("listingDetails.applicationsDeadline.withDateTime", {
          date: localizedFormat(listing.Application_Due_Date, "LL"),
          time: formatTimeOfDay(listing.Application_Due_Date),
        })}
      </Message>
      <Heading priority={2} size="xl">
        {t("languages.choose")}
      </Heading>
      <div className={styles["listing-apply-intro-buttons"]}>
        <Button variant="primary-outlined" onClick={onNext}>
          Begin
        </Button>
        <Button variant="primary-outlined" onClick={onNext}>
          Empezar
        </Button>
        <Button variant="primary-outlined" onClick={onNext}>
          開始
        </Button>
        <Button variant="primary-outlined" onClick={onNext}>
          Magsimula
        </Button>
      </div>
      <hr />
      <div className={styles["listing-apply-intro-footer"]}>
        <Heading priority={2} size="2xl">
          {t("createAccount.alreadyHaveAccount")}
        </Heading>
        <p>{t("a1Intro.signInSaveTime")}</p>
        <Button variant="primary-outlined" href={getSignInPath()}>
          {t("label.signIn")}
        </Button>
      </div>
    </div>
  )
}

export default ApplyStepIntro
