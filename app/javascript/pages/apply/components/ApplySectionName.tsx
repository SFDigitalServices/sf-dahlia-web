/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { Field, t } from "@bloom-housing/ui-components"
import { useFormContext } from "react-hook-form"
import { LATIN_REGEX, LISTING_APPLY_FORMS_INPUT_MAX_LENGTH } from "../../../modules/constants"

export const FIRST_NAME_FIELD = "firstName"
export const MIDDLE_NAME_FIELD = "middleName"
export const LAST_NAME_FIELD = "lastName"

const ApplySectionName = () => {
  const {
    register,
    formState: { errors },
  } = useFormContext()

  return (
    <fieldset>
      <legend className="legend-header">{t("label.yourName")}</legend>
      <Field
        name={FIRST_NAME_FIELD}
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
        error={!!errors?.[FIRST_NAME_FIELD]}
        errorMessage={
          errors?.[FIRST_NAME_FIELD]?.type === "required"
            ? t("error.firstName")
            : errors?.[FIRST_NAME_FIELD]?.message
        }
      />
      <Field
        name={MIDDLE_NAME_FIELD}
        label={`${t("label.middleName.sentenceCase")} (${t("t.optional.lowercase")})`}
        register={register}
        validation={{
          maxLength: LISTING_APPLY_FORMS_INPUT_MAX_LENGTH.middleName,
          pattern: LATIN_REGEX,
        }}
        error={!!errors?.[MIDDLE_NAME_FIELD]}
        errorMessage={errors?.[MIDDLE_NAME_FIELD] ? t("error.pleaseProvideAnswersInEnglish") : ""}
      />
      <Field
        name={LAST_NAME_FIELD}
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
        error={!!errors?.[LAST_NAME_FIELD]}
        errorMessage={
          errors?.[LAST_NAME_FIELD]?.type === "required"
            ? t("error.lastName")
            : errors?.[LAST_NAME_FIELD]?.message
        }
      />
    </fieldset>
  )
}

export default ApplySectionName
