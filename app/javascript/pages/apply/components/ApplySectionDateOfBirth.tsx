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

export const BIRTH_MONTH_FIELD = "birthMonth"
export const BIRTH_DATE_FIELD = "birthDate"
export const BIRTH_YEAR_FIELD = "birthYear"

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
  const birthDayValue: string = watch(BIRTH_DATE_FIELD)
  const birthMonthValue: string = watch(BIRTH_MONTH_FIELD)
  const birthYearValue: string = watch(BIRTH_YEAR_FIELD)
  const hasError =
    !!errors?.[BIRTH_MONTH_FIELD] || !!errors?.[BIRTH_DATE_FIELD] || !!errors?.[BIRTH_YEAR_FIELD]
  const ageError = errors?.[BIRTH_YEAR_FIELD]?.type === "validAge"

  const triggerValidation = async () => {
    if (birthDayValue) await trigger(BIRTH_DATE_FIELD)
    if (birthYearValue) await trigger(BIRTH_YEAR_FIELD)
  }

  return (
    <>
      <fieldset className={styles["dob-field-group-date"]}>
        <legend className="legend-header">{t("label.yourDob")}</legend>
        <Field
          label={t("label.dobMonth")}
          className={styles["dob-field"]}
          name={BIRTH_MONTH_FIELD}
          register={register}
          inputProps={{ maxLength: 2 }}
          error={!!errors?.[BIRTH_MONTH_FIELD]}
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
          name={BIRTH_DATE_FIELD}
          register={register}
          inputProps={{ maxLength: 2 }}
          error={!!errors?.[BIRTH_DATE_FIELD]}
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
          name={BIRTH_YEAR_FIELD}
          register={register}
          inputProps={{ maxLength: 4 }}
          error={!!errors?.[BIRTH_YEAR_FIELD]}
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
