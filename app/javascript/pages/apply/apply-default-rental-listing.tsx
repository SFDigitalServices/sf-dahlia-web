import React, { useCallback, useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router"
import { LoadingOverlay } from "@bloom-housing/ui-components"
import { Button } from "@bloom-housing/ui-seeds"
import { getListing, getPreferences } from "../../api/listingApiService"
import { AppPages, getListingDetailPath, localizedPath } from "../../util/routeUtil"
import { getSeniorBuildingAgeRequirement } from "../../util/listingUtil"
import { useFeatureFlag } from "../../hooks/useFeatureFlag"
import Layout from "../../layouts/Layout"
import withAppSetup from "../../layouts/withAppSetup"
import { UNLEASH_FLAG } from "../../modules/constants"
import type { RailsListing } from "../../modules/listings/SharedHelpers"
import type { RailsListingPreference } from "../../api/types/rails/listings/RailsListingPreferences"
import ApplyDebug from "./components/ApplyDebug"
import ApplyPageLayout from "./components/ApplyPageLayout"
import ApplyStepIntro from "./components/ApplyStepIntro"
import ApplyStepName from "./components/ApplyStepName"
import ApplyStepOverview from "./components/ApplyStepOverview"
import "../form/overrides.scss"

export type ApplyFormData = Record<string, unknown>

interface ApplyStepDefinition {
  slug: string
  sectionName?: string
  hideLayout?: boolean
  render: (listing: RailsListing, preferences: RailsListingPreference[]) => React.ReactNode
}

interface ApplyDefaultRentalListingProps {
  assetPaths: unknown
}

const ApplyDefaultRentalListing = (_: ApplyDefaultRentalListingProps) => {
  const { id: listingId, step } = useParams()
  const navigate = useNavigate()
  const [listing, setListing] = useState<RailsListing>()
  const [preferences, setPreferences] = useState<RailsListingPreference[]>([])
  const [formData, setFormData] = useState<ApplyFormData>({})
  const [completedSections, setCompletedSections] = useState<Record<string, boolean>>({})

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

  // load listing data
  useEffect(() => {
    void getListing(listingId).then((listingData: RailsListing) => {
      setListing(listingData)
    })
  }, [listingId])

  // load preference data
  useEffect(() => {
    if (!listingId) return
    void getPreferences(listingId).then((preferencesData: RailsListingPreference[]) => {
      setPreferences(preferencesData)
    })
  }, [listingId])

  const goToStep = useCallback(
    (slug: string) => {
      void navigate(localizedPath(`listings/${listingId}/apply/${slug}`))
      window.scrollTo(0, 0)
    },
    [listingId, navigate]
  )

  // Set and reset section completion only if they were previously completed,
  // which is indicated by their presence in the `completedSections` object.
  // This is to enable behavior where the progress bar makes sections inaccessible if
  // one of the steps in the section has an error or becomes incomplete.
  const setSectionCompletion = useCallback((sectionName: string, isComplete: boolean) => {
    setCompletedSections((prevCompletedSections) => {
      if (
        prevCompletedSections[sectionName] === undefined ||
        prevCompletedSections[sectionName] === isComplete
      )
        return prevCompletedSections
      return {
        ...prevCompletedSections,
        [sectionName]: isComplete,
      }
    })
  }, [])

  const addCompletedSection = (sectionName: string) => {
    setCompletedSections((prev) => ({ ...prev, [sectionName]: true }))
  }

  const applySteps: ApplyStepDefinition[] = [
    {
      slug: "intro",
      hideLayout: true,
      render: (listing, _preferences) => (
        <ApplyStepIntro listing={listing} onNext={() => goToStep("overview")} />
      ),
    },
    {
      slug: "overview",
      render: (_listing, _preferences) => <ApplyStepOverview onNext={() => goToStep("name")} />,
    },
    {
      slug: "name",
      sectionName: "shortFormNav.you",
      render: (listing, _preferences) => (
        <ApplyStepName
          formData={formData}
          onBack={() => goToStep("overview")}
          onNext={(data) => {
            setFormData((previousData) => ({ ...previousData, ...data }))
            goToStep("contact")
          }}
          onSectionCompletionChange={(stepIsComplete) => {
            setSectionCompletion("shortFormNav.you", stepIsComplete)
          }}
          seniorBuildingAgeRequirement={getSeniorBuildingAgeRequirement(listing)}
        />
      ),
    },
    {
      slug: "contact",
      sectionName: "shortFormNav.you",
      render: (_listing, _preferences) => (
        <div>
          <h1>Contact Step</h1>
          <Button variant="primary" onClick={() => goToStep("verify-address")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "verify-address",
      sectionName: "shortFormNav.you",
      render: (_listing, _preferences) => (
        <div>
          <h1>Verify Address Step</h1>{" "}
          <Button variant="primary" onClick={() => goToStep("alternate-contact-type")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "alternate-contact-type",
      sectionName: "shortFormNav.you",
      render: (_listing, _preferences) => (
        <div>
          <h1>Alternate Contact Type Step</h1>{" "}
          <Button variant="primary" onClick={() => goToStep("alternate-contact-name")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "alternate-contact-name",
      sectionName: "shortFormNav.you",
      render: (_listing, _preferences) => (
        <div>
          <h1>Alternate Contact Name Step</h1>{" "}
          <Button variant="primary" onClick={() => goToStep("alternate-contact-phone-address")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "alternate-contact-phone-address",
      sectionName: "shortFormNav.you",
      render: (_listing, _preferences) => (
        <div>
          <h1>Alternate Contact Phone Address Step</h1>{" "}
          <Button
            variant="primary"
            onClick={() => {
              addCompletedSection("shortFormNav.you")
              goToStep("household-intro")
            }}
          >
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "household-intro",
      sectionName: "shortFormNav.household",
      render: (_listing, _preferences) => (
        <div>
          <h1>Household Intro Step</h1>
          <Button variant="primary" onClick={() => goToStep("household-overview")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "household-overview",
      sectionName: "shortFormNav.household",
      render: (_listing, _preferences) => (
        <div>
          <h1>Household Overview Step</h1>
          <Button variant="primary" onClick={() => goToStep("household-members")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "household-members",
      sectionName: "shortFormNav.household",
      render: (_listing, _preferences) => (
        <div>
          <h1>Household Members Step</h1>
          <Button variant="primary" onClick={() => goToStep("household-public-housing")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "household-public-housing",
      sectionName: "shortFormNav.household",
      render: (_listing, _preferences) => (
        <div>
          <h1>Household Public Housing Step</h1>
          <Button variant="primary" onClick={() => goToStep("household-monthly-rent")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "household-monthly-rent",
      sectionName: "shortFormNav.household",
      render: (_listing, _preferences) => (
        <div>
          <h1>Household Monthly Rent Step</h1>
          <Button variant="primary" onClick={() => goToStep("household-priorities")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "household-priorities",
      sectionName: "shortFormNav.household",
      render: (_listing, _preferences) => (
        <div>
          <h1>Household Priorities Step</h1>
          <Button
            variant="primary"
            onClick={() => {
              addCompletedSection("shortFormNav.household")
              goToStep("income-vouchers")
            }}
          >
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "income-vouchers",
      sectionName: "shortFormNav.income",
      render: (_listing, _preferences) => (
        <div>
          <h1>Income Vouchers Step</h1>
          <Button variant="primary" onClick={() => goToStep("income-household")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "income-household",
      sectionName: "shortFormNav.income",
      render: (_listing, _preferences) => (
        <div>
          <h1>Income Household Step</h1>
          <Button
            variant="primary"
            onClick={() => {
              addCompletedSection("shortFormNav.income")

              goToStep("preferences-intro")
            }}
          >
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "preferences-intro",
      sectionName: "shortFormNav.preferences",
      render: (_listing, _preferences) => (
        <div>
          <h1>Preferences Intro Step</h1>
          <Button variant="primary" onClick={() => goToStep("assisted-housing-preference")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "assisted-housing-preference",
      sectionName: "shortFormNav.preferences",
      render: (_listing, _preferences) => (
        <div>
          <h1>Assisted Housing Preference Step</h1>
          <Button variant="primary" onClick={() => goToStep("rent-burdened-preference")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "rent-burdened-preference",
      sectionName: "shortFormNav.preferences",
      render: (_listing, _preferences) => (
        <div>
          <h1>Rent Burdened Preference Step</h1>
          <Button variant="primary" onClick={() => goToStep("neighborhood-preference")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "neighborhood-preference",
      sectionName: "shortFormNav.preferences",
      render: (_listing, _preferences) => (
        <div>
          <h1>Neighborhood Preference Step</h1>
          <Button variant="primary" onClick={() => goToStep("adhp-preference")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "adhp-preference",
      sectionName: "shortFormNav.preferences",
      render: (_listing, _preferences) => (
        <div>
          <h1>ADHP Preference Step</h1>
          <Button variant="primary" onClick={() => goToStep("live-work-preference")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "live-work-preference",
      sectionName: "shortFormNav.preferences",
      render: (_listing, _preferences) => (
        <div>
          <h1>Live Work Preference Step</h1>
          <Button variant="primary" onClick={() => goToStep("preferences-programs")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "preferences-programs",
      sectionName: "shortFormNav.preferences",
      render: (_listing, _preferences) => (
        <div>
          <h1>Preferences Programs Step</h1>
          <Button variant="primary" onClick={() => goToStep("veterans-preference")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "veterans-preference",
      sectionName: "shortFormNav.preferences",
      render: (_listing, _preferences) => (
        <div>
          <h1>Veterans Preference Step</h1>
          <Button
            variant="primary"
            onClick={() => {
              addCompletedSection("shortFormNav.preferences")

              goToStep("review-optional")
            }}
          >
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "review-optional",
      sectionName: "shortFormNav.review",
      render: (_listing, _preferences) => (
        <div>
          <h1>Review Optional Step</h1>
          <Button variant="primary" onClick={() => goToStep("review-summary")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "review-summary",
      sectionName: "shortFormNav.review",
      render: (_listing, _preferences) => (
        <div>
          <h1>Review Summary Step</h1>
          <Button variant="primary" onClick={() => goToStep("review-terms")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "review-terms",
      sectionName: "shortFormNav.review",
      render: (_listing, _preferences) => (
        <div>
          <h1>Review Terms Step</h1>
          <Button variant="primary" onClick={() => goToStep("review-application")}>
            Next
          </Button>
        </div>
      ),
    },
    {
      slug: "review-application",
      sectionName: "shortFormNav.review",
      render: (_listing, _preferences) => (
        <div>
          <h1>Review Application Step</h1>
          <Button variant="primary" onClick={() => console.log("TODO submit application")}>
            Submit
          </Button>
        </div>
      ),
    },
  ]

  const sectionMap = applySteps.reduce<Array<{ name: string; stepSlugs: string[] }>>(
    (sections, applyStep) => {
      if (!applyStep.sectionName) return sections

      const section = sections.find(({ name }) => name === applyStep.sectionName)
      if (section) {
        section.stepSlugs.push(applyStep.slug)
      } else {
        sections.push({
          name: applyStep.sectionName,
          stepSlugs: [applyStep.slug],
        })
      }
      return sections
    },
    []
  )

  const currentStep = applySteps.find((applyStep) => applyStep.slug === step)

  const hasValidCurrentStep = !!currentStep

  useEffect(() => {
    if (flagsReady && listingApplyRewrite && !hasValidCurrentStep) {
      window.location.assign("/404.html")
    }
  }, [flagsReady, hasValidCurrentStep, listingApplyRewrite])

  if (!currentStep) return null

  return (
    <LoadingOverlay isLoading={!flagsReady || !listing}>
      <Layout title={listing?.Name && `${listing.Name} Application`}>
        {listingApplyRewrite && listing && preferences && (
          <>
            {applyDebug && (
              <ApplyDebug
                currentStep={currentStep.slug}
                steps={applySteps.map((applyStep) => applyStep.slug)}
                currentSectionName={currentStep.sectionName}
                hideLayout={currentStep.hideLayout}
                listing={listing}
                preferences={preferences}
                formData={formData}
                onStepChange={goToStep}
              />
            )}
            <ApplyPageLayout
              listing={listing}
              sectionMap={sectionMap}
              currentSectionName={currentStep.sectionName}
              completedSections={completedSections}
              hideLayout={currentStep.hideLayout}
              onNavigate={goToStep}
            >
              {currentStep.render(listing, preferences)}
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
