import React from "react"
import { Card } from "@bloom-housing/ui-seeds"
import type { SeniorBuildingAgeRequirement } from "../../../util/listingUtil"
import type { ApplyFormData } from "../apply-default-rental-listing"
import ApplySectionDateOfBirth, {
  BIRTH_DATE_FIELD,
  BIRTH_MONTH_FIELD,
  BIRTH_YEAR_FIELD,
} from "./ApplySectionDateOfBirth"
import ApplySectionEmail, { EMAIL_FIELD, NO_EMAIL_FIELD } from "./ApplySectionEmail"
import ApplySectionName, {
  FIRST_NAME_FIELD,
  LAST_NAME_FIELD,
  MIDDLE_NAME_FIELD,
} from "./ApplySectionName"
import ApplyStepWrapper from "./ApplyStepWrapper"

export const PRIMARY_APPLICANT = "primaryApplicant"

interface ApplyStepNameProps {
  formData: ApplyFormData
  seniorBuildingAgeRequirement?: SeniorBuildingAgeRequirement
  onBack: () => void
  onNext: (data: ApplyFormData) => void
  onSectionCompletionChange: (stepIsComplete: boolean) => void
}

const ApplyStepName = ({
  formData,
  seniorBuildingAgeRequirement,
  onBack,
  onNext,
  onSectionCompletionChange,
}: ApplyStepNameProps) => {
  const primaryApplicantData = formData[PRIMARY_APPLICANT]
  const defaultValues =
    primaryApplicantData && typeof primaryApplicantData === "object"
      ? (primaryApplicantData as Record<string, unknown>)
      : {}
  const blankValues = {
    [FIRST_NAME_FIELD]: null,
    [MIDDLE_NAME_FIELD]: null,
    [LAST_NAME_FIELD]: null,
    [BIRTH_DATE_FIELD]: null,
    [BIRTH_MONTH_FIELD]: null,
    [BIRTH_YEAR_FIELD]: null,
    [EMAIL_FIELD]: null,
    [NO_EMAIL_FIELD]: null,
  }

  return (
    <ApplyStepWrapper
      title="b1Name.title"
      defaultValues={defaultValues}
      onBack={onBack}
      onNext={(data) => onNext({ [PRIMARY_APPLICANT]: { ...blankValues, ...data } })}
      onSectionCompletionChange={onSectionCompletionChange}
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
