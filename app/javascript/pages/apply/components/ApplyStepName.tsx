import React from "react"
import { Card } from "@bloom-housing/ui-seeds"
import type { SeniorBuildingAgeRequirement } from "../../../util/listingUtil"
import type { ApplyFormData } from "../apply-default-rental-listing"
import ApplySectionDateOfBirth from "./ApplySectionDateOfBirth"
import ApplySectionEmail from "./ApplySectionEmail"
import ApplySectionName from "./ApplySectionName"
import ApplyStepWrapper from "./ApplyStepWrapper"

const FIELD_NAMES = [
  "primaryApplicantFirstName",
  "primaryApplicantMiddleName",
  "primaryApplicantLastName",
  "primaryApplicantBirthMonth",
  "primaryApplicantBirthDate",
  "primaryApplicantBirthYear",
  "primaryApplicantEmail",
  "primaryApplicantNoEmailCheckbox",
]

interface ApplyStepNameProps {
  formData: ApplyFormData
  seniorBuildingAgeRequirement?: SeniorBuildingAgeRequirement
  onBack: () => void
  onSubmit: (data: ApplyFormData) => void
  onSectionCompletionChange: (isComplete: boolean) => void
}

const ApplyStepName = ({
  formData,
  seniorBuildingAgeRequirement,
  onBack,
  onSubmit,
  onSectionCompletionChange,
}: ApplyStepNameProps) => {
  const defaultValues = Object.fromEntries(
    FIELD_NAMES.map((fieldName) => [fieldName, formData[fieldName]])
  )
  const blankValues = Object.fromEntries(FIELD_NAMES.map((fieldName) => [fieldName, null]))

  return (
    <ApplyStepWrapper
      title="b1Name.title"
      defaultValues={defaultValues}
      onBack={onBack}
      onSectionCompletionChange={onSectionCompletionChange}
      onSubmit={(data) => onSubmit({ ...blankValues, ...data })}
    >
      <Card.Section>
        <ApplySectionName />
      </Card.Section>
      <Card.Section divider="inset">
        <ApplySectionDateOfBirth seniorBuildingAgeRequirement={seniorBuildingAgeRequirement} />
      </Card.Section>
      <Card.Section divider="inset">
        <ApplySectionEmail />
      </Card.Section>
    </ApplyStepWrapper>
  )
}

export default ApplyStepName
