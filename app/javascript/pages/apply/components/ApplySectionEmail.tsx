/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { Field, t } from "@bloom-housing/ui-components"
import { useFormContext } from "react-hook-form"
import { EMAIL_REGEX, LISTING_APPLY_FORMS_INPUT_MAX_LENGTH } from "../../../modules/constants"
import styles from "../../form/components/EmailAddress.module.scss"

export const EMAIL_FIELD = "email"
export const NO_EMAIL_FIELD = "noEmail"

const ApplySectionEmail = () => {
  const {
    register,
    formState: { errors },
    setValue,
    clearErrors,
    watch,
  } = useFormContext()
  const noEmail = watch(NO_EMAIL_FIELD, false)

  return (
    <fieldset>
      <legend className="legend-header">{t("label.applicantEmail")}</legend>
      <Field
        name={EMAIL_FIELD}
        ariaLabel={t("label.applicantEmail")}
        register={register}
        disabled={noEmail}
        subNote={t("b2Contact.onlyUseYourEmail")}
        placeholder={noEmail ? t("t.none") : ""}
        className={styles["email-address-field"]}
        validation={{
          required: !noEmail,
          maxLength: LISTING_APPLY_FORMS_INPUT_MAX_LENGTH.email,
          pattern: {
            value: EMAIL_REGEX,
            message: t("error.email"),
          },
        }}
        error={!!errors?.[EMAIL_FIELD]}
        errorMessage={t("error.email")}
      />
      <Field
        type="checkbox"
        name={NO_EMAIL_FIELD}
        label={t("label.applicantNoEmail")}
        className={styles["email-address-checkbox"]}
        register={register}
        onChange={(event) => {
          if (event.target.checked) {
            setValue(EMAIL_FIELD, "")
            clearErrors(EMAIL_FIELD)
          }
        }}
      />
    </fieldset>
  )
}

export default ApplySectionEmail
