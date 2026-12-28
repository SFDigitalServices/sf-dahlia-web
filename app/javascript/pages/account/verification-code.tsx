/* eslint-disable @typescript-eslint/unbound-method */
import React, { useContext, useEffect, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { ExpandableContent, Form, Order, t } from "@bloom-housing/ui-components"
import { Card, Heading, Button } from "@bloom-housing/ui-seeds"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faCheck } from "@fortawesome/free-solid-svg-icons"
import { Controller, useForm } from "react-hook-form"
import withAppSetup from "../../layouts/withAppSetup"
import AuthLayout from "../../layouts/AuthLayout"
import {
  AUTH_TOAST_TO_RENDER,
  AUTH_ERROR,
  enterDelegatedAccount,
  getAuthError,
} from "../../authentication/authenticationUtils"
import { useAuthSession } from "../../authentication/session/AuthSessionProvider"
import { useSignInSession } from "../../authentication/session/useSignInSession"
import { useSignUpSession } from "../../authentication/session/useSignUpSession"
import { bearerToken } from "../../authentication/session/authStatus"
import { useFeatureFlag } from "../../hooks/useFeatureFlag"
import {
  AppPages,
  getAddProfilePath,
  createPath,
  getAddPasswordPath,
  getAuthFlowPath,
  getMyAccountPath,
  getResetPasswordPath,
  getSignInPath,
  getMyAccountSettingsPath,
} from "../../util/routeUtil"
import styles from "./verification-code.module.scss"
import { AUTH_FLOW, UNLEASH_FLAG } from "../../modules/constants"
import UserContext from "../../authentication/context/UserContext"
import GetHelp from "./components/GetHelp"
import VerificationCodeField, { CodeErrorType } from "./components/VerificationCodeField"
import {
  authorizeHousingCounselor,
  clearHousingCounselorSession,
  updateEmail,
} from "../../api/authApiService"
import { User } from "../../authentication/user"
import {
  REVERIFICATION_FLOW,
  reverificationDestinations,
  toReverificationFlow,
} from "../../util/accountUtil"
import { useSession } from "@clerk/react"

interface EnterVerificationCodePageProps {
  email: string
  flow: AUTH_FLOW
  returnUrl?: string
  returnToAuthFlow?: REVERIFICATION_FLOW
}

// The user can send a new verification code every 30 seconds
const RESEND_CODE_MS = 30000
const CODE_FIELD = "code"

const isUpdateEmailFlow = (flow?: AUTH_FLOW) => flow === AUTH_FLOW.UPDATE_EMAIL

const requiresSignedInUser = (flow?: AUTH_FLOW) =>
  isUpdateEmailFlow(flow) || flow === AUTH_FLOW.REVERIFICATION

type ResendResult = { sent: boolean; error?: unknown }

const getCodeErrorType = (error: unknown): CodeErrorType => {
  switch (getAuthError(error)) {
    case AUTH_ERROR.CODE_RATE_LIMITED:
      return "tooManyCodes"
    case AUTH_ERROR.CODE_EXPIRED:
      return "expired"
    default:
      return "invalid"
  }
}

const remainingResendSeconds = (expiresAt: number) =>
  Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000))

const EnterVerificationCodePage = ({
  email,
  flow,
  housingCounselorToken,
  returnToAuthFlow,
  returnUrl,
}: EnterVerificationCodePageProps & { housingCounselorToken?: string | null }) => {
  const navigate = useNavigate()
  const signInSession = useSignInSession()
  const signUpSession = useSignUpSession()
  const isForgotPasswordFlow = flow === AUTH_FLOW.FORGOT_PASSWORD
  const { getCredentials } = useAuthSession()
  const isLoaded = flow === AUTH_FLOW.CREATE_ACCOUNT ? !signUpSession.isBusy : !signInSession.isBusy
  const [resendExpiresAt, setResendExpiresAt] = useState(() => Date.now() + RESEND_CODE_MS)
  const [resendSeconds, setResendSeconds] = useState(RESEND_CODE_MS / 1000)
  const [isResending, setIsResending] = useState(false)
  const { user } = useSignUpSession()
  const { profile, saveProfile } = useContext(UserContext)
  const { session } = useSession()

  const {
    control,
    handleSubmit,
    setError,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<{ code: string }>({
    mode: "onSubmit",
    reValidateMode: "onSubmit",
    shouldFocusError: false,
  })

  // Display a live countdown each second (1000 milliseconds) remaining
  useEffect(() => {
    if (remainingResendSeconds(resendExpiresAt) <= 0) return
    let timeoutId: number
    const tick = () => {
      const remaining = remainingResendSeconds(resendExpiresAt)
      setResendSeconds(remaining)
      if (remaining > 0) {
        timeoutId = window.setTimeout(tick, 1000)
      }
    }
    timeoutId = window.setTimeout(tick, 1000)
    return () => window.clearTimeout(timeoutId)
  }, [resendExpiresAt])

  const editEmailHref = getAuthFlowPath(flow)

  const transferToCreateAccount = async () => {
    const { error, notReady } = await signUpSession.transferFromSignIn()
    if (notReady) return
    if (error) {
      setError(CODE_FIELD, { message: "invalid" })
      return
    }

    await signUpSession.activateSession(getAddPasswordPath(), {
      flow: AUTH_FLOW.CREATE_ACCOUNT,
      ...(returnUrl && { returnUrl }),
    })
  }

  const isHousingCounselorAuthorized = async (delegateToken: string) => {
    const sessionToken = bearerToken(await getCredentials())
    if (!sessionToken) return false
    try {
      await authorizeHousingCounselor(delegateToken, sessionToken)
      return true
    } catch {
      return false
    }
  }

  const enterAsHousingCounselor = async (delegateToken: string) => {
    // Finish sign-in without navigating first: the delegate check needs the new session's token.
    const { error, notReady } = await signInSession.activateSession()
    if (notReady) return
    if (error) {
      setError(CODE_FIELD, { message: "invalid" })
      return
    }
    if (await isHousingCounselorAuthorized(delegateToken)) {
      enterDelegatedAccount(returnUrl ?? getMyAccountPath())
      return
    }
    // Keep the user signed in, but flag that they don't have access to this account.
    void navigate(createPath(returnUrl ?? getMyAccountPath(), { hcAccess: "0" }))
  }

  const verifySignInCode = async (code: string) => {
    if (signInSession.isBusy) return

    const { error, notReady, needsSignUp } = await signInSession.verifyEmailCode(code)
    if (notReady) return
    if (needsSignUp) {
      void transferToCreateAccount()
      return
    }

    if (error) {
      setError(CODE_FIELD, { message: getCodeErrorType(error) })
      return
    }

    if (housingCounselorToken) {
      await enterAsHousingCounselor(housingCounselorToken)
      return
    }

    // A normal sign-in (no delegate link) should always land the user in
    // their own account, never resuming a stale delegated session from
    // earlier in this browser.
    await clearHousingCounselorSession()
    await signInSession.activateSession(
      returnUrl ?? getMyAccountPath(),
      AUTH_TOAST_TO_RENDER.SIGNED_IN
    )
  }

  const verifySignUpCode = async (code: string) => {
    const { error, notReady } = await signUpSession.verifyEmailCode(code)
    if (notReady) return
    if (error) {
      setError(CODE_FIELD, { message: getCodeErrorType(error) })
      return
    }

    await signUpSession.activateSession(getAddPasswordPath(), {
      flow,
      ...(returnUrl && { returnUrl }),
    })
  }

  const verifyForgotPasswordCode = async (code: string) => {
    const { error } = await signInSession.verifyPasswordResetCode(code)
    if (error) {
      setError(CODE_FIELD, { message: getCodeErrorType(error) })
      return
    }

    void navigate(getResetPasswordPath(), { state: { email, flow, code } })
  }

  const findPendingEmailAddress = () => {
    const primaryEmailId = user?.primaryEmailAddressId
    if (!user || !primaryEmailId) return undefined
    return user.emailAddresses.find(
      (address) =>
        address.id !== primaryEmailId && address.emailAddress.toLowerCase() === email.toLowerCase()
    )
  }

  const updateSalesforceEmail = async (currentProfile: User, newEmail: string): Promise<User> => {
    const sessionToken = bearerToken(await getCredentials())
    if (!sessionToken) throw new Error("Missing Clerk session token")
    return updateEmail(
      { ...currentProfile, email: newEmail },
      { clerkEnabled: true, sessionToken }
    ) as Promise<User>
  }

  const verifyUpdateEmailCode = async (code: string) => {
    const emailAddress = findPendingEmailAddress()
    if (!user || !emailAddress || !profile) {
      console.error("Update email: missing required data")
      void navigate(getMyAccountSettingsPath(), { state: { emailChangeFailed: true } })
      return
    }
    const verifiedEmail = await emailAddress.attemptVerification({ code }).catch((error) => {
      if (getAuthError(error) !== AUTH_ERROR.CODE_INCORRECT) {
        console.error("Update email: verification failed", error)
      }
      setError(CODE_FIELD, { message: getCodeErrorType(error) })
      return null
    })
    if (!verifiedEmail) return
    if (verifiedEmail.verification.status !== "verified") {
      setError(CODE_FIELD, { message: "invalid" })
      return
    }

    // Updates Salesforce then Clerk. If the Clerk call fails,
    // rollback Salesforce email with the old primary address
    let updatedProfile: User
    try {
      updatedProfile = await updateSalesforceEmail(profile, email)
    } catch (error) {
      console.error("Update email: Salesforce update failed", error)
      await verifiedEmail
        .destroy()
        .catch((error) => console.error("Update email: failed to remove unused address", error))
      void navigate(getMyAccountSettingsPath(), { state: { emailChangeFailed: true } })
      return
    }

    const previousEmailAddress = user.primaryEmailAddress
    try {
      await user.update({ primaryEmailAddressId: verifiedEmail.id })
    } catch (error) {
      console.error("Update email: Clerk primary email update failed", error)
      if (profile.email) {
        await updateSalesforceEmail(profile, profile.email).catch((error) =>
          console.error("Update email: Salesforce rollback failed", error)
        )
      }
      await verifiedEmail
        .destroy()
        .catch((error) => console.error("Update email: failed to remove unused address", error))
      void navigate(getMyAccountSettingsPath(), { state: { emailChangeFailed: true } })
      return
    }

    saveProfile?.(updatedProfile)

    // Remove the previous primary email from Clerk
    if (previousEmailAddress && previousEmailAddress.id !== verifiedEmail.id) {
      try {
        await previousEmailAddress.destroy()
      } catch (error) {
        // TODO: There is a possibility the primary email can be updated but this destroy
        // can fail. The old address is still attached to the user in the Clerk DB and would
        // require cleanup.
        // https://github.com/SFDigitalServices/sf-dahlia-web/pull/3078#discussion_r4104585451
        console.error("Update email: failed to remove previous primary email address", error)
      }
    }

    void navigate(getMyAccountSettingsPath(), { state: { emailChanged: true } })
  }

  const verifyReverificationCode = async (code: string) => {
    const returnFlow = toReverificationFlow(returnToAuthFlow)
    if (!session || !returnFlow) {
      console.error("Reverification: missing required data")
      void navigate(getMyAccountSettingsPath())
      return
    }

    try {
      await session.attemptFirstFactorVerification({ strategy: "email_code", code })
      const destination = reverificationDestinations[returnFlow]
      void navigate(destination.path(), { replace: true, state: destination.state })
    } catch (error) {
      console.error("Reverification: verification failed", error)
      setError(CODE_FIELD, { message: "invalid" })
    }
  }

  const verifyAuthCodeByFlow: Record<AUTH_FLOW, (code: string) => Promise<void>> = {
    [AUTH_FLOW.SIGN_IN]: verifySignInCode,
    [AUTH_FLOW.CREATE_ACCOUNT]: verifySignUpCode,
    [AUTH_FLOW.FORGOT_PASSWORD]: verifyForgotPasswordCode,
    [AUTH_FLOW.UPDATE_EMAIL]: verifyUpdateEmailCode,
    [AUTH_FLOW.REVERIFICATION]: verifyReverificationCode,
  }

  const onSubmit = async ({ code }: { code: string }) => verifyAuthCodeByFlow[flow](code)

  const resendSignInCode = async (): Promise<ResendResult> => {
    const { error } = await signInSession.resendEmailCode()
    return { sent: !error, error }
  }

  const resendSignUpCode = async (): Promise<ResendResult> => {
    const { error } = await signUpSession.resendEmailCode()
    return { sent: !error, error }
  }

  const resendForgotPasswordCode = async (): Promise<ResendResult> => {
    const { error } = await signInSession.resendPasswordResetCode()
    return { sent: !error, error }
  }

  const resendPendingEmailCode = async (): Promise<ResendResult> => {
    const emailAddress = findPendingEmailAddress()

    if (!emailAddress) {
      console.error("Resend update email code error: address not found")
      return { sent: false }
    }

    try {
      await emailAddress.prepareVerification({ strategy: "email_code" })
      return { sent: true }
    } catch (error) {
      console.error("Resend update email code error:", error)
      return { sent: false, error }
    }
  }

  const resendReverificationCode = async (): Promise<ResendResult> => {
    if (!session) return { sent: false }

    try {
      const verification = await session.startVerification({ level: "first_factor" })
      const emailFactor = verification.supportedFirstFactors?.find(
        (factor) => factor.strategy === "email_code"
      )
      if (!emailFactor) {
        console.error("Resend reverification code error: email code factor not available")
        return { sent: false }
      }
      await session.prepareFirstFactorVerification({
        strategy: "email_code",
        emailAddressId: emailFactor.emailAddressId,
      })
      return { sent: true }
    } catch (error) {
      console.error("Resend reverification code error:", error)
      return { sent: false, error }
    }
  }

  const resendCodeByFlow: Record<AUTH_FLOW, () => Promise<ResendResult>> = {
    [AUTH_FLOW.SIGN_IN]: resendSignInCode,
    [AUTH_FLOW.CREATE_ACCOUNT]: resendSignUpCode,
    [AUTH_FLOW.FORGOT_PASSWORD]: resendForgotPasswordCode,
    [AUTH_FLOW.UPDATE_EMAIL]: resendPendingEmailCode,
    [AUTH_FLOW.REVERIFICATION]: resendReverificationCode,
  }

  const onResend = async () => {
    if (isResending || resendSeconds > 0) return
    setIsResending(true)
    try {
      const { sent, error } = await resendCodeByFlow[flow]()
      if (sent) {
        setValue(CODE_FIELD, "")
        clearErrors(CODE_FIELD)
        setResendExpiresAt(Date.now() + RESEND_CODE_MS)
        setResendSeconds(RESEND_CODE_MS / 1000)
      } else if (getAuthError(error) === AUTH_ERROR.CODE_RATE_LIMITED) {
        setError(CODE_FIELD, { message: getCodeErrorType(error) })
      }
    } finally {
      setIsResending(false)
    }
  }

  return (
    <AuthLayout title={t("createAccount.enterCode")}>
      <Card.Section divider="flush">
        <Heading priority={1} size="2xl">
          {t("createAccount.checkEmail")}
        </Heading>
        <p className={styles.sentTo}>
          {t("createAccount.weSentCodeTo")}
          <br />
          <span className={styles.email}>{email}</span>
          {flow !== AUTH_FLOW.REVERIFICATION && (
            <Button
              className={styles.editEmail}
              variant="text"
              size="sm"
              type="button"
              onClick={() => {
                if (returnUrl) {
                  void navigate(editEmailHref, { state: { returnUrl } })
                  return
                }
                void navigate(
                  editEmailHref,
                  isUpdateEmailFlow(flow) ? { state: { flow } } : undefined
                )
              }}
            >
              {t("createAccount.editEmail")}
            </Button>
          )}
        </p>
        <div className={styles.codeExpiration}>{t("createAccount.enterCode.expiration")}</div>
        {isForgotPasswordFlow && (
          <p className={styles.forgotPasswordDescription}>{t("signIn.forgotPasswordCode")}</p>
        )}
        <Form onSubmit={handleSubmit(onSubmit)} className={styles.codeField}>
          <Controller
            name={CODE_FIELD}
            control={control}
            defaultValue=""
            rules={{ validate: (code: string) => /^\d{6}$/.test(code) }}
            render={({ value, onChange }) => (
              <VerificationCodeField
                value={value}
                onChange={onChange}
                error={!!errors.code}
                errorType={errors.code?.message as CodeErrorType}
                onGetNewCode={() => {
                  void onResend()
                }}
                getNewCodeDisabled={isResending || resendSeconds > 0}
              />
            )}
          />
          <Button
            className={styles.confirmButton}
            variant="primary"
            size="sm"
            type="submit"
            disabled={!isLoaded || isSubmitting}
            loadingMessage={isSubmitting ? t("createAccount.confirmCode") : undefined}
          >
            {t("createAccount.confirmCode")}
          </Button>
        </Form>
        <div className={styles.resendSection}>
          <p className={styles.resendRow}>
            <span>{t("createAccount.didntGetEmail")}</span>
            <span aria-live="polite">
              {resendSeconds > 0 ? (
                <span className={styles.emailSent}>
                  <FontAwesomeIcon icon={faCheck} />
                  {t("createAccount.emailSent")}
                </span>
              ) : (
                <Button
                  className={styles.sendAgain}
                  variant="text"
                  size="sm"
                  disabled={isResending}
                  onClick={() => {
                    void onResend()
                  }}
                >
                  {t("createAccount.sendEmailAgain")}
                </Button>
              )}
            </span>
          </p>
          {resendSeconds > 0 && (
            <p className={styles.resendNote}>
              {t("createAccount.sendAgainIn", { smart_count: resendSeconds })}
            </p>
          )}
        </div>
        <ExpandableContent
          className={styles.howToUseCode}
          order={Order.below}
          strings={{
            readMore: t("createAccount.howToUseCode"),
            readLess: t("createAccount.howToUseCode"),
          }}
        >
          <span className={styles.howToContent}>
            <ol className={styles.howToList}>
              <li>{t("createAccount.howTo.p1")}</li>
              <li>{t("createAccount.howTo.p2")}</li>
              <li>{t("createAccount.howTo.p3")}</li>
              <li>{t("createAccount.howTo.p4")}</li>
            </ol>
            <p>{t("createAccount.howTo.p5")}</p>
          </span>
        </ExpandableContent>
      </Card.Section>
      <GetHelp flow={flow} />
    </AuthLayout>
  )
}

// TODO: this wrapper component handles auth status and redirects, we should have a better name
const EnterVerificationCode = (_props: { assetPaths: unknown }) => {
  const navigate = useNavigate()
  const { unleashFlag: clerkEnabled, flagsReady } = useFeatureFlag(UNLEASH_FLAG.CLERK_AUTH, false)

  const { status } = useAuthSession()
  const { profile, profileMissing } = useContext(UserContext)
  const isSignedIn = status.kind === "signedIn"
  const loadingProfile = isSignedIn && !profileMissing && !profile
  const { state: reactRouterState } = useLocation()
  const verificationCodeEmailAddress = reactRouterState?.verificationCodeEmailAddress
  const flow: AUTH_FLOW = reactRouterState?.flow
  const fallbackPath = flow ? getAuthFlowPath(flow) : getSignInPath()
  const flowRequiresSignedInUser = requiresSignedInUser(flow)
  // user may transition from signedOut to signedIn on this page
  // keep track of the initial status of the user when they first visited the page
  const [initialSessionKind, setInitialSessionKind] = useState<"signedIn" | "signedOut" | null>(
    null
  )

  useEffect(() => {
    if (!flagsReady || status.kind === "initializing" || initialSessionKind) return
    setInitialSessionKind(status.kind)
  }, [flagsReady, status.kind, initialSessionKind])

  useEffect(() => {
    if (!flagsReady) return
    if (!clerkEnabled) {
      void navigate(getSignInPath())
      return
    }
    if (status.kind === "initializing" || loadingProfile) return
    if (!verificationCodeEmailAddress || !flow) {
      void navigate(fallbackPath)
      return
    }
    const arrivedSignedIn = initialSessionKind === "signedIn"
    if (!flowRequiresSignedInUser && arrivedSignedIn && isSignedIn && profile) {
      void navigate((reactRouterState?.returnUrl as string | undefined) ?? getMyAccountPath(), {
        state: { flow },
      })
      return
    }
    if (!flowRequiresSignedInUser && arrivedSignedIn && isSignedIn && !profile) {
      void navigate(getAddProfilePath(), {
        state: {
          flow,
          ...(reactRouterState?.returnUrl && { returnUrl: reactRouterState.returnUrl }),
        },
      })
      return
    }
  }, [
    flagsReady,
    clerkEnabled,
    status.kind,
    loadingProfile,
    flow,
    verificationCodeEmailAddress,
    isSignedIn,
    initialSessionKind,
    profile,
    navigate,
    fallbackPath,
    flowRequiresSignedInUser,
    reactRouterState?.returnUrl,
  ])

  const ready =
    flagsReady &&
    clerkEnabled &&
    status.kind !== "initializing" &&
    !loadingProfile &&
    !!flow &&
    (flowRequiresSignedInUser ? isSignedIn : status.kind === "signedOut") &&
    !!verificationCodeEmailAddress

  if (!ready) {
    return null
  }

  return (
    <EnterVerificationCodePage
      email={verificationCodeEmailAddress}
      flow={flow}
      returnToAuthFlow={reactRouterState?.returnToAuthFlow}
      housingCounselorToken={reactRouterState?.housingCounselorToken}
      returnUrl={reactRouterState?.returnUrl}
    />
  )
}

export default withAppSetup(EnterVerificationCode, {
  useFormTimeout: true,
  pageName: AppPages.EnterVerificationCode,
})
