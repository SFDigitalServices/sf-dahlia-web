/* eslint-disable @typescript-eslint/unbound-method */
import { Form, t } from "@bloom-housing/ui-components"
import { Button, Card, Heading } from "@bloom-housing/ui-seeds"
import React from "react"
import { useForm } from "react-hook-form"
import { useNavigate } from "react-router"
import AuthLayout from "../layouts/AuthLayout"
import { useSignInSession } from "./session/useSignInSession"
import { AUTH_FLOW } from "../modules/constants"
import EmailFieldset from "../pages/account/components/EmailFieldset"
import GetHelp from "../pages/account/components/GetHelp"
import { createPath, getForgotPasswordCodePath, getSignInPath } from "../util/routeUtil"
import { AUTH_ERROR, getAuthError } from "./authenticationUtils"
import styles from "./ForgotPassword.module.scss"

const ForgotPasswordFlow = () => {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm()
  const { isBusy: signInIsBusy, sendPasswordResetCode } = useSignInSession()

  const navigate = useNavigate()
  const prefilledEmailParam = new URLSearchParams(window.location.search).get("email") ?? ""

  const onGetCodeSubmit = async ({ email }: { email: string }) => {
    const { error } = await sendPasswordResetCode(email)
    if (error) {
      void navigate(
        createPath(getSignInPath(), {
          err: getAuthError(error) === AUTH_ERROR.CODE_RATE_LIMITED ? "tooManyCodes" : "code",
        })
      )
      return
    }

    void navigate(getForgotPasswordCodePath(), {
      state: { verificationCodeEmailAddress: email, flow: AUTH_FLOW.FORGOT_PASSWORD },
    })
  }

  return (
    <AuthLayout title={t("forgotPassword.title")}>
      <Card.Section divider="flush">
        <Heading priority={1} size="2xl">
          {t("forgotPassword.title")}
        </Heading>
        <p className="field-note">{t("signIn.forgotPasswordDescription")}</p>
        <Form className={styles.form} onSubmit={handleSubmit(onGetCodeSubmit)}>
          <EmailFieldset
            register={register}
            errors={errors}
            defaultEmail={prefilledEmailParam}
            submitWithEnterKey
          />
          <Button
            variant="primary"
            size="sm"
            type="submit"
            disabled={signInIsBusy}
            ariaLabel={t("forgotPassword.getCodeButton.aria")}
          >
            {t("createAccount.getCode")}
          </Button>
        </Form>
      </Card.Section>
      <GetHelp flow={AUTH_FLOW.FORGOT_PASSWORD} />
    </AuthLayout>
  )
}

export { ForgotPasswordFlow as default, ForgotPasswordFlow }
