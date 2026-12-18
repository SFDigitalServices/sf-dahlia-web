/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { Field, t } from "@bloom-housing/ui-components"
import { useFormContext } from "react-hook-form"
import {
  parseDate,
  validDate,
  validDayRange,
  validMonthRange,
  validYearRange,
} from "../../../util/formEngineUtil"
import { validAge } from "../../../util/listingApplyUtil"
import type { SeniorBuildingAgeRequirement } from "../../../util/listingUtil"
import styles from "../../form/components/DateOfBirth.module.scss"

interface ApplySectionDateOfBirthProps {
  seniorBuildingAgeRequirement?: SeniorBuildingAgeRequirement
}

const ApplySectionDateOfBirth = ({
  seniorBuildingAgeRequirement,
}: ApplySectionDateOfBirthProps) => {
  const {
    register,
    formState: { errors },
    watch,
    trigger,
  } = useFormContext()
  const birthDayValue: string = watch("primaryApplicantBirthDate")
  const birthMonthValue: string = watch("primaryApplicantBirthMonth")
  const birthYearValue: string = watch("primaryApplicantBirthYear")
  const hasError =
    !!errors?.primaryApplicantBirthMonth ||
    !!errors?.primaryApplicantBirthDate ||
    !!errors?.primaryApplicantBirthYear
  const ageError = errors?.primaryApplicantBirthYear?.type === "validAge"

  const triggerValidation = async () => {
    if (birthDayValue) await trigger("primaryApplicantBirthDate")
    if (birthYearValue) await trigger("primaryApplicantBirthYear")
  }

  return (
    <>
      <fieldset className={styles["dob-field-group-date"]}>
        <legend className="legend-header">{t("label.yourDob")}</legend>
        <Field
          label={t("label.dobMonth")}
          className={styles["dob-field"]}
          name="primaryApplicantBirthMonth"
          register={register}
          inputProps={{ maxLength: 2 }}
          error={!!errors?.primaryApplicantBirthMonth}
          validation={{
            required: true,
            validate: { validMonthRange },
          }}
          // eslint-disable-next-line @typescript-eslint/no-misused-promises
          onChange={triggerValidation}
        />
        <Field
          label={t("label.dobDay")}
          className={styles["dob-field"]}
          name="primaryApplicantBirthDate"
          register={register}
          inputProps={{ maxLength: 2 }}
          error={!!errors?.primaryApplicantBirthDate}
          validation={{
            required: true,
            validate: {
              validDayRange,
              validDate: () => validDate(birthYearValue, birthMonthValue, birthDayValue),
            },
          }}
          // eslint-disable-next-line @typescript-eslint/no-misused-promises
          onChange={triggerValidation}
        />
        <Field
          label={t("label.dobYear")}
          className={styles["dob-field"]}
          name="primaryApplicantBirthYear"
          register={register}
          inputProps={{ maxLength: 4 }}
          error={!!errors?.primaryApplicantBirthYear}
          validation={{
            required: true,
            validate: {
              validYearRange,
              validAge: () =>
                !validDate(birthYearValue, birthMonthValue, birthDayValue) ||
                validAge(
                  parseDate(birthYearValue, birthMonthValue, birthDayValue),
                  18,
                  seniorBuildingAgeRequirement
                ),
            },
          }}
          // eslint-disable-next-line @typescript-eslint/no-misused-promises
          onChange={triggerValidation}
        />
      </fieldset>
      {hasError && !ageError && (
        <div className="field error">
          <span className="error-message">{t("error.dob")}</span>
        </div>
      )}
      {hasError && ageError && (
        <div className="field error">
          <span className="error-message">{t("error.dobPrimaryApplicantAge")}</span>
        </div>
      )}
    </>
  )
}

export default ApplySectionDateOfBirth
