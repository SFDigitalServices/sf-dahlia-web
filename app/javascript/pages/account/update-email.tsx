/* eslint-disable @typescript-eslint/unbound-method */
import React, { useContext, useEffect, useState } from "react"
import UserContext from "../../authentication/context/UserContext"
import withAppSetup from "../../layouts/withAppSetup"
import {
  AppPages,
  getMyAccountSettingsPath,
  getSignInPath,
  getUpdateEmailCodePath,
} from "../../util/routeUtil"
import { useNavigate } from "react-router"
import { useFeatureFlag } from "../../hooks/useFeatureFlag"
import { useSignedInAsHousingCounselor } from "../../hooks/useSignedInAsHousingCounselor"
import { AUTH_FLOW, UNLEASH_FLAG } from "../../modules/constants"
import { useAuth } from "@clerk/react"
import AuthLayout from "../../layouts/AuthLayout"
import { Form, t } from "@bloom-housing/ui-components"
import { Button, Card, Heading } from "@bloom-housing/ui-seeds"
import styles from "./update-email.module.scss"
import { useForm } from "react-hook-form"
import EmailFieldset, {
  emailFieldsetErrors,
  emailSortOrder,
  handleClerkEmailErrors,
} from "./components/EmailFieldset"
import { ErrorSummaryBanner } from "./components/ErrorSummaryBanner"
import { getErrorMessage } from "./components/util"
import { useSignUpSession } from "../../authentication/session/useSignUpSession"
import { REVERIFICATION_FLOW, useReverificationRedirect } from "../../util/accountUtil"

const UpdateEmailPage = () => {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({ mode: "onSubmit", shouldFocusError: false })
  const navigate = useNavigate()
  const { user, isAccountInitialized } = useSignUpSession()
  const [loading, setLoading] = useState(false)
  const { has } = useAuth()
  const { redirectToReverification } = useReverificationRedirect(REVERIFICATION_FLOW.UPDATE_EMAIL)

  if (!user) {
    return null
  }

  const sendEmailCode = async (email: string) => {
    const primaryEmailId = user.primaryEmailAddressId
    if (!primaryEmailId) throw new Error("User has no primary email address")

    // Destroys all non-primary email addresses from abandoned change email attempts
    const staleEmailAddresses = user.emailAddresses.filter(
      (address) => address.id !== primaryEmailId && address.linkedTo.length === 0
    )

    await Promise.all(staleEmailAddresses.map((address) => address.destroy()))
    const emailAddress = await user.createEmailAddress({ email })
    await emailAddress.prepareVerification({ strategy: "email_code" })
  }

  const onGetCodeSubmit = async ({ email }: { email: string }) => {
    if (loading) return

    const needsVerification = !has?.({ reverification: "strict" })
    if (needsVerification) {
      redirectToReverification()
      return
    }
    const newEmail = email.toLowerCase()
    const currentEmail = user.primaryEmailAddress?.emailAddress.toLowerCase()

    if (newEmail === currentEmail) {
      setError("email", { message: "email:sameAsCurrentEmail", shouldFocus: true })
      return
    }

    setLoading(true)
    try {
      await sendEmailCode(email)
      void navigate(getUpdateEmailCodePath(), {
        state: { verificationCodeEmailAddress: email, flow: AUTH_FLOW.UPDATE_EMAIL },
      })
    } catch (error) {
      setError(...handleClerkEmailErrors(error))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout title={t("accountSettings.email.updateEmail")}>
      <ErrorSummaryBanner
        errors={errors}
        sortOrder={emailSortOrder}
        messageMap={(messageKey) => getErrorMessage(messageKey, emailFieldsetErrors, true) ?? ""}
      />
      <Card.Section divider="flush">
        <Heading priority={1} size="2xl">
          {t("accountSettings.email.updateEmail")}
        </Heading>

        <Form onSubmit={handleSubmit(onGetCodeSubmit)}>
          <div className={styles["emailFieldset"]}>
            <EmailFieldset
              register={register}
              errors={errors}
              label={t("accountSettings.email.newEmail")}
              note={t("accountSettings.email.newEmail.description")}
            />
          </div>
          <Button
            variant="primary"
            size="sm"
            type="submit"
            disabled={!isAccountInitialized}
            ariaLabel={t("accountSettings.email.getCodeButton.aria")}
          >
            {t("createAccount.getCode")}
          </Button>
          <Button
            size="sm"
            variant="text"
            className={styles.cancelButton}
            type="button"
            onClick={() => {
              void navigate(getMyAccountSettingsPath())
            }}
          >
            {t("label.cancel")}
          </Button>
        </Form>
      </Card.Section>
    </AuthLayout>
  )
}

const UpdateEmail = (_props: { assetPaths: unknown }) => {
  const navigate = useNavigate()
  const { isLoaded, isSignedIn } = useAuth()
  const { isAccountInitialized } = useSignUpSession()
  const { unleashFlag: clerkEnabled, flagsReady } = useFeatureFlag(UNLEASH_FLAG.CLERK_AUTH, false)
  const { needsReverification, redirectToReverification } = useReverificationRedirect(
    REVERIFICATION_FLOW.UPDATE_EMAIL
  )
  const { signedInAsCounselor, counselorStatusSettled } = useSignedInAsHousingCounselor()
  const { profile } = useContext(UserContext)
  // a delegated counselor is signed in to Clerk as themselves, so this would change their own
  // login email, not the applicant's. counselorStatusSettled is also true when the profile fails to
  // load, so require the profile itself before ruling out a delegated counselor.
  const profileLoaded = Boolean(profile)
  const isDelegated = Boolean(profile?.isDelegated)

  useEffect(() => {
    if (!flagsReady) return
    if (!clerkEnabled) {
      void navigate(getSignInPath())
      return
    }
    if (!isLoaded) return
    if (!isSignedIn) {
      void navigate(getSignInPath())
      return
    }
    // Wait for the counselor check, so no code is requested and no reverification
    // happens before we know this user may change their email here.
    if (!counselorStatusSettled || !profileLoaded) return
    if (signedInAsCounselor || isDelegated) {
      void navigate(getMyAccountSettingsPath())
      return
    }
    if (needsReverification) {
      redirectToReverification()
      return
    }
    if (!isAccountInitialized) return
  }, [
    flagsReady,
    clerkEnabled,
    isLoaded,
    isSignedIn,
    navigate,
    isAccountInitialized,
    counselorStatusSettled,
    signedInAsCounselor,
    profileLoaded,
    isDelegated,
    needsReverification,
    redirectToReverification,
  ])

  const ready =
    flagsReady &&
    clerkEnabled &&
    isLoaded &&
    isSignedIn &&
    counselorStatusSettled &&
    profileLoaded &&
    !signedInAsCounselor &&
    !isDelegated &&
    !needsReverification
  if (!ready) {
    return null
  }

  return <UpdateEmailPage />
}

export default withAppSetup(UpdateEmail, {
  useFormTimeout: true,
  pageName: AppPages.UpdateEmail,
})
