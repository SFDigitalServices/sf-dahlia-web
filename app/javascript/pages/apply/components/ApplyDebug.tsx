import React, { useState } from "react"
import type { RailsListing } from "../../../modules/listings/SharedHelpers"
import { localizedPath } from "../../../util/routeUtil"
import "./ApplyDebug.scss"

type ApplyStepSlug = "intro" | "overview" | "name"

interface ApplyDebugProps {
  currentStep: ApplyStepSlug
  steps: ApplyStepSlug[]
  currentSectionName?: string
  hideLayout: boolean
  listing: RailsListing
  formData: Record<string, unknown>
  completedSections: Record<string, boolean>
  onStepChange: (step: ApplyStepSlug) => void
}

const getAngularFormUrl = (listing: RailsListing): string =>
  localizedPath(`listings/${listing.listingID ?? ""}/apply-welcome/intro`)

const Steps = ({
  currentStep,
  steps,
  onStepChange,
}: Pick<ApplyDebugProps, "currentStep" | "steps" | "onStepChange">) => (
  <div className="dbg-steps">
    <ul>
      {steps.map((step) => (
        <li key={step}>
          {step === currentStep ? (
            <span className="dbg-current-step">{step}</span>
          ) : (
            <button className="dbg-other-step" onClick={() => onStepChange(step)}>
              {step}
            </button>
          )}
        </li>
      ))}
    </ul>
  </div>
)

const ViewJson = ({ data }: { data: unknown }) => (
  <div className="dbg-view-json">
    <pre>{JSON.stringify(data, null, 2)}</pre>
  </div>
)

const ApplyDebug = ({
  currentStep,
  steps,
  currentSectionName,
  hideLayout,
  listing,
  formData,
  completedSections,
  onStepChange,
}: ApplyDebugProps) => {
  const [showSteps, setShowSteps] = useState(false)
  const [showStepInfo, setShowStepInfo] = useState(false)
  const [showListingData, setShowListingData] = useState(false)
  const [showFormData, setShowFormData] = useState(false)
  const [showCompletedSections, setShowCompletedSections] = useState(false)

  return (
    <div id="apply-debug">
      <div>
        <div className="dbg-steps-wrapper">
          <button onClick={() => setShowSteps(!showSteps)}>
            {showSteps ? "hide" : "show"} steps
          </button>
          {showSteps && (
            <Steps currentStep={currentStep} steps={steps} onStepChange={onStepChange} />
          )}
        </div>
        <div>
          <button onClick={() => setShowStepInfo(!showStepInfo)}>
            {showStepInfo ? "hide" : "show"} step info
          </button>
          {showStepInfo && (
            <ViewJson
              data={{
                slug: currentStep,
                sectionName: currentSectionName,
                hideLayout,
              }}
            />
          )}
        </div>
        <div>
          <a href={getAngularFormUrl(listing)}>angular form</a>
        </div>
      </div>
      <div>
        <div>
          <button onClick={() => setShowFormData(!showFormData)}>
            {showFormData ? "hide" : "show"} form data
          </button>
          {showFormData && <ViewJson data={formData} />}
        </div>
        <div>
          <button onClick={() => setShowCompletedSections(!showCompletedSections)}>
            {showCompletedSections ? "hide" : "show"} completed sections
          </button>
          {showCompletedSections && <ViewJson data={completedSections} />}
        </div>
      </div>
      <div>
        <div>
          <button onClick={() => setShowListingData(!showListingData)}>
            {showListingData ? "hide" : "show"} listing data
          </button>
          {showListingData && <ViewJson data={listing} />}
        </div>
      </div>
    </div>
  )
}

export default ApplyDebug
