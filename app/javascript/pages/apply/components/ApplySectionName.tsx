/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { Field, t } from "@bloom-housing/ui-components"
import { useFormContext } from "react-hook-form"
import { LATIN_REGEX, LISTING_APPLY_FORMS_INPUT_MAX_LENGTH } from "../../../modules/constants"

const ApplySectionName = () => {
  const {
    register,
    formState: { errors },
  } = useFormContext()

  return (
    <fieldset>
      <legend className="legend-header">{t("label.yourName")}</legend>
      <Field
        name="primaryApplicantFirstName"
        label={t("label.firstName.sentenceCase")}
        register={register}
        validation={{
          required: true,
          maxLength: LISTING_APPLY_FORMS_INPUT_MAX_LENGTH.firstName,
          pattern: {
            value: LATIN_REGEX,
            message: t("error.pleaseProvideAnswersInEnglish"),
          },
        }}
        error={!!errors?.primaryApplicantFirstName}
        errorMessage={
          errors?.primaryApplicantFirstName?.type === "required"
            ? t("error.firstName")
            : errors?.primaryApplicantFirstName?.message
        }
      />
      <Field
        name="primaryApplicantMiddleName"
        label={`${t("label.middleName.sentenceCase")} (${t("t.optional.lowercase")})`}
        register={register}
        validation={{
          maxLength: LISTING_APPLY_FORMS_INPUT_MAX_LENGTH.middleName,
          pattern: LATIN_REGEX,
        }}
        error={!!errors?.primaryApplicantMiddleName}
        errorMessage={
          errors?.primaryApplicantMiddleName ? t("error.pleaseProvideAnswersInEnglish") : ""
        }
      />
      <Field
        name="primaryApplicantLastName"
        label={t("label.lastName.sentenceCase")}
        register={register}
        validation={{
          required: true,
          maxLength: LISTING_APPLY_FORMS_INPUT_MAX_LENGTH.lastName,
          pattern: {
            value: LATIN_REGEX,
            message: t("error.pleaseProvideAnswersInEnglish"),
          },
        }}
        error={!!errors?.primaryApplicantLastName}
        errorMessage={
          errors?.primaryApplicantLastName?.type === "required"
            ? t("error.lastName")
            : errors?.primaryApplicantLastName?.message
        }
      />
    </fieldset>
  )
}

export default ApplySectionName
