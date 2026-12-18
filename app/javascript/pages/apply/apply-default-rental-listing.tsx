import React, { useCallback, useEffect, useState } from "react"
import { LoadingOverlay } from "@bloom-housing/ui-components"
import { useLocation, useNavigate, useParams } from "react-router"
import { getListing } from "../../api/listingApiService"
import Layout from "../../layouts/Layout"
import withAppSetup from "../../layouts/withAppSetup"
import { useFeatureFlag } from "../../hooks/useFeatureFlag"
import { UNLEASH_FLAG } from "../../modules/constants"
import type { RailsListing } from "../../modules/listings/SharedHelpers"
import { AppPages, getListingDetailPath } from "../../util/routeUtil"
import { getSeniorBuildingAgeRequirement } from "../../util/listingUtil"
import ApplyDebug from "./components/ApplyDebug"
import ApplyPageLayout from "./components/ApplyPageLayout"
import ApplyStepIntro from "./components/ApplyStepIntro"
import ApplyStepName from "./components/ApplyStepName"
import ApplyStepOverview from "./components/ApplyStepOverview"
import "../form/overrides.scss"

export type ApplyFormData = Record<string, unknown>

type ApplyStepSlug = "intro" | "overview" | "name"
const APPLY_STEPS: ApplyStepSlug[] = ["intro", "overview", "name"]

interface ApplyDefaultRentalListingProps {
  assetPaths: unknown
}

const isApplyStepSlug = (slug: string | undefined): slug is ApplyStepSlug =>
  slug === "intro" || slug === "overview" || slug === "name"

const ApplyDefaultRentalListing = (_: ApplyDefaultRentalListingProps) => {
  const { id: listingId, step } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [listing, setListing] = useState<RailsListing>(null)
  const [formData, setFormData] = useState<ApplyFormData>({})
  const [completedSections, setCompletedSections] = useState<Record<string, boolean>>({})
  const currentStep: ApplyStepSlug = isApplyStepSlug(step) ? step : "intro"

  const { flagsReady, unleashFlag: listingApplyRewrite } = useFeatureFlag(
    UNLEASH_FLAG.LISTING_APPLY_REWRITE,
    false
  )
  const { unleashFlag: applyDebug } = useFeatureFlag(
    UNLEASH_FLAG.LISTING_APPLY_REWRITE_DEBUG,
    false
  )

  useEffect(() => {
    if (flagsReady && !listingApplyRewrite) {
      window.location.assign(`${getListingDetailPath()}/${listingId}`)
    }
  }, [flagsReady, listingApplyRewrite, listingId])

  useEffect(() => {
    void getListing(listingId).then((listingData: RailsListing) => {
      setListing(listingData)
    })
  }, [listingId])

  const goToStep = useCallback(
    (slug: ApplyStepSlug) => {
      const pathSegments = location.pathname.split("/")
      pathSegments[pathSegments.length - 1] = slug
      void navigate(pathSegments.join("/"))
      window.scrollTo(0, 0)
    },
    [location.pathname, navigate]
  )

  const saveFormData = useCallback((data: ApplyFormData) => {
    setFormData((previousData) => ({ ...previousData, ...data }))
  }, [])

  const setSectionCompletion = useCallback((sectionName: string, isComplete: boolean) => {
    setCompletedSections((previousSections) => {
      if (previousSections[sectionName] === isComplete) return previousSections
      return {
        ...previousSections,
        [sectionName]: isComplete,
      }
    })
  }, [])
  const setApplicantSectionCompletion = useCallback(
    (isComplete: boolean) => setSectionCompletion("shortFormNav.you", isComplete),
    [setSectionCompletion]
  )
  const renderCurrentPage = () => {
    if (!listing) return null

    switch (currentStep) {
      case "intro":
        return <ApplyStepIntro listing={listing} onNext={() => goToStep("overview")} />
      case "overview":
        return <ApplyStepOverview onNext={() => goToStep("name")} />
      case "name":
        return (
          <ApplyStepName
            formData={formData}
            seniorBuildingAgeRequirement={getSeniorBuildingAgeRequirement(listing)}
            onBack={() => goToStep("overview")}
            onSectionCompletionChange={setApplicantSectionCompletion}
            onSubmit={saveFormData}
          />
        )
    }
  }

  let currentSectionName: string | undefined
  if (currentStep === "name") currentSectionName = "shortFormNav.you"

  return (
    <LoadingOverlay isLoading={!flagsReady || !listing}>
      <Layout title={listing?.Name ? `${listing.Name} Application` : null}>
        {listing && listingApplyRewrite && (
          <>
            {applyDebug && (
              <ApplyDebug
                currentStep={currentStep}
                steps={APPLY_STEPS}
                currentSectionName={currentSectionName}
                hideLayout={currentStep === "intro"}
                listing={listing}
                formData={formData}
                completedSections={completedSections}
                onStepChange={goToStep}
              />
            )}
            <ApplyPageLayout
              listing={listing}
              currentSectionName={currentSectionName}
              completedSections={completedSections}
              hideLayout={currentStep === "intro"}
              onNavigate={goToStep}
            >
              {renderCurrentPage()}
            </ApplyPageLayout>
          </>
        )}
      </Layout>
    </LoadingOverlay>
  )
}

export default withAppSetup(ApplyDefaultRentalListing, {
  pageName: AppPages.ListingApplyForm,
})
