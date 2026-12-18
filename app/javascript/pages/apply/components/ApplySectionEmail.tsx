/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { Field, t } from "@bloom-housing/ui-components"
import { useFormContext } from "react-hook-form"
import { EMAIL_REGEX, LISTING_APPLY_FORMS_INPUT_MAX_LENGTH } from "../../../modules/constants"
import styles from "../../form/components/EmailAddress.module.scss"

const ApplySectionEmail = () => {
  const {
    register,
    formState: { errors },
    setValue,
    clearErrors,
    watch,
  } = useFormContext()
  const noEmail = watch("primaryApplicantNoEmailCheckbox", false)

  return (
    <fieldset>
      <legend className="legend-header">{t("label.applicantEmail")}</legend>
      <Field
        name="primaryApplicantEmail"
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
        error={!!errors?.primaryApplicantEmail}
        errorMessage={t("error.email")}
      />
      <Field
        type="checkbox"
        name="primaryApplicantNoEmailCheckbox"
        label={t("label.applicantNoEmail")}
        className={styles["email-address-checkbox"]}
        register={register}
        onChange={(event) => {
          if (event.target.checked) {
            setValue("primaryApplicantEmail", "")
            clearErrors("primaryApplicantEmail")
          }
        }}
      />
    </fieldset>
  )
}

export default ApplySectionEmail
