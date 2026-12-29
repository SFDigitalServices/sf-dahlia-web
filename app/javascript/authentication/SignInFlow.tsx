/* eslint-disable @typescript-eslint/unbound-method */
import React, { useEffect, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { Form, t } from "@bloom-housing/ui-components"
import {
  Alert,
  Button,
  Card,
  Heading,
  Icon,
  Link,
  LoadingState,
  Message,
} from "@bloom-housing/ui-seeds"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faLock } from "@fortawesome/free-solid-svg-icons"
import { useForm, useWatch } from "react-hook-form"
import AuthLayout from "../layouts/AuthLayout"
import EmailFieldset from "../pages/account/components/EmailFieldset"
import PasswordFieldset from "../pages/account/components/PasswordFieldset"
import GetHelp from "../pages/account/components/GetHelp"
import Toast from "../pages/account/components/Toast"
import {
  createPath,
  getCreateAccountPath,
  getForgotPasswordPath,
  getMyAccountPath,
  getSignInCodePath,
} from "../util/routeUtil"
import { authorizeHousingCounselor, clearHousingCounselorSession } from "../api/authApiService"
import {
  AUTH_TOAST_TO_RENDER,
  AUTH_ERROR,
  enterDelegatedAccount,
  getAuthError,
  queueAuthenticationToast,
} from "./authenticationUtils"
import { useAuthSession } from "./session/AuthSessionProvider"
import { useSignInSession } from "./session/useSignInSession"
import { bearerToken, isAuthInitialized } from "./session/authStatus"
import { getSfGovUrl, localizedMonthAndDay, renderInlineMarkup } from "../util/languageUtil"
import { AUTH_FLOW, UNLEASH_FLAG } from "../modules/constants"
import { useFeatureFlag } from "../hooks/useFeatureFlag"
import { clearHeaders } from "./token"
import styles from "./SignInFlow.module.scss"
import { emailRegex } from "../util/accountUtil"

interface SignInFields {
  email: string
  password: string
}

type SignInView = "verificationCode" | "password"

const getHousingCounselorToken = () => new URLSearchParams(window.location.search).get("t")

const HousingCounselorSignedOutToast = () => {
  const { state } = useLocation() as { state?: { housingCounselorSignedOut?: string } }
  const seekerName = state?.housingCounselorSignedOut

  if (!seekerName) return null

  return <Toast variant="success">{t("housingCounselor.signedOutToast", { seekerName })}</Toast>
}

const SignInFlow = () => {
  const navigate = useNavigate()
  const { state: reactRouterState, search } = useLocation()
  const returnUrl = reactRouterState?.returnUrl as string | undefined
  const requiredLoginsDate = localizedMonthAndDay(process.env.REQUIRED_LOGINS_DATE ?? "")
  const { status, getCredentials } = useAuthSession()
  const isSignedIn = status.kind === "signedIn"
  const {
    isBusy: signInIsBusy,
    preferredMethod: preferredSignInMethod,
    signInWithPassword,
    sendEmailCode,
    activateSession,
  } = useSignInSession()
  const { unleashFlag: requiredLoginsMessageEnabled } = useFeatureFlag(
    UNLEASH_FLAG.REQUIRED_LOGINS_MESSAGE,
    false
  )
  const { unleashFlag: requiredLoginsEnabled } = useFeatureFlag(UNLEASH_FLAG.REQUIRED_LOGINS, false)
  const { unleashFlag: housingCounselorAccessEnabled } = useFeatureFlag(
    UNLEASH_FLAG.HOUSING_COUNSELOR_ACCESS,
    false
  )
  const [showError, setShowError] = useState(false)
  const [view, setView] = useState<SignInView | null>(null)
  const [housingCounselorChecked, setHousingCounselorChecked] = useState(false)
  // Synchronous (unlike React state), so the effect below can never race ahead of onSubmit's own check.
  const housingCounselorHandledRef = useRef(false)
  // When navigating via password submission, prevent navigation via useEffect
  const navigateWithPasswordSubmitRef = useRef(false)

  // Default to password sign-in, but prefer the code flow if the user last signed in via email code.
  useEffect(() => {
    if (!isAuthInitialized(status) || signInIsBusy || view !== null) return
    setView(preferredSignInMethod === "emailCode" ? "verificationCode" : "password")
  }, [status, signInIsBusy, preferredSignInMethod, view])

  // Toggling between code/password swaps out the toggle link, so move focus to the email field.
  const focusEmailOnViewChangeRef = useRef(false)
  useEffect(() => {
    if (!focusEmailOnViewChangeRef.current) return
    focusEmailOnViewChangeRef.current = false
    document.querySelector<HTMLInputElement>("#email")?.focus()
  }, [view])

  const alertRef = useRef<HTMLDivElement>(null)
  const {
    register,
    handleSubmit,
    watch,
    control,
    formState: { errors },
  } = useForm<SignInFields>({
    shouldFocusError: false,
  })
  const emailField = useWatch<string>({ control, name: "email" })

  useEffect(() => {
    if (showError) {
      alertRef.current?.focus()
    }
  }, [showError])

  // maps err search parameter to the error message
  const errSearchParamCodes = Object.assign(Object.create(null) as Record<string, string>, {
    code: `${t("error.account.genericServerError")} ${t("error.account.emailHelp")}`,
    tooManyCodes: t("error.account.tooManyCodes"),
  })
  const errSearchParam = new URLSearchParams(search).get("err")
  useEffect(() => {
    if (errSearchParam && errSearchParamCodes[errSearchParam]) {
      setShowError(true)
      if (errSearchParam === "code" || errSearchParam === "tooManyCodes") {
        setView("verificationCode")
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errSearchParam])

  const checkHousingCounselorAccess = async () => {
    const token = getHousingCounselorToken()
    if (!token) return true
    try {
      const sessionToken = bearerToken(await getCredentials())
      if (!sessionToken) {
        setShowError(true)
        return false
      }
      await authorizeHousingCounselor(token, sessionToken)
      return true
    } catch {
      setShowError(true)
      return false
    }
  }

  const onSubmit = async ({ email, password }: SignInFields) => {
    if (signInIsBusy) return
    setShowError(false)

    const { error, notReady } = await signInWithPassword(email, password)
    if (notReady) return
    if (error) {
      setShowError(true)
      return
    }
    clearHeaders() // Clear headers in case of existing Devise session (while testing)

    // Set before finalize() (which flips `isSignedIn`) so the effect below never races
    // ahead and runs its own check before onSubmit has decided the outcome.
    const housingCounselorToken = getHousingCounselorToken()
    if (housingCounselorToken) {
      housingCounselorHandledRef.current = true
    } else {
      // A normal sign-in (no delegate link) should always land the user in
      // their own account, never resuming a stale delegated session from
      // earlier in this browser.
      await clearHousingCounselorSession()
      navigateWithPasswordSubmitRef.current = true
    }

    // we need to set the session token and *not* navigate away, so we have it for `checkHousingCounselorAccess()`
    // but that means we lose access to the `decorateUrl` utility function.
    const { error: activateSessionError } = await activateSession()

    if (housingCounselorToken) {
      const housingCounselorAccess = await checkHousingCounselorAccess()
      if (!housingCounselorAccess) {
        setHousingCounselorChecked(true)
        void navigate(createPath(returnUrl ?? getMyAccountPath(), { hcAccess: "0" }))
        return
      }
      setHousingCounselorChecked(true)
      enterDelegatedAccount(returnUrl ?? getMyAccountPath())
      return
    }

    // Prevents the render-time redirect below from firing again (with a stale, query-less URL)
    // during the extra render pass that happens before this component unmounts.
    setHousingCounselorChecked(true)
    if (!activateSessionError) queueAuthenticationToast(AUTH_TOAST_TO_RENDER.SIGNED_IN)
    void navigate(returnUrl ?? getMyAccountPath())
  }

  const onError = (submitErrors: { email?: unknown; password?: unknown }) => {
    if (submitErrors.email || submitErrors.password) {
      setShowError(true)
    }
  }

  const onGetCodeSubmit = async ({ email }: SignInFields) => {
    if (signInIsBusy) return

    const { error, notReady } = await sendEmailCode(email)
    if (notReady) return
    if (error) {
      setShowError(true)
      const searchParams = new URLSearchParams(search)
      searchParams.set(
        "err",
        getAuthError(error) === AUTH_ERROR.CODE_RATE_LIMITED ? "tooManyCodes" : "code"
      )
      void navigate(
        { search: `?${searchParams.toString()}` },
        { replace: true, state: reactRouterState }
      )
      return
    }

    setShowError(false)
    void navigate(getSignInCodePath(), {
      state: {
        verificationCodeEmailAddress: email,
        housingCounselorToken: getHousingCounselorToken(),
        flow: AUTH_FLOW.SIGN_IN,
        ...(returnUrl && { returnUrl }),
      },
    })
  }

  useEffect(() => {
    if (!isSignedIn || housingCounselorHandledRef.current) return
    const token = getHousingCounselorToken()
    if (!token) return

    setHousingCounselorChecked(true)
    void (async () => {
      try {
        const sessionToken = bearerToken(await getCredentials())
        if (!sessionToken) {
          setShowError(true)
          return
        }
        try {
          await authorizeHousingCounselor(token, sessionToken)
        } catch {
          console.error("Error authorizing housing counselor")
          void navigate(createPath(getMyAccountPath(), { hcAccess: "0" }))
          return
        }
        enterDelegatedAccount(getMyAccountPath())
      } catch {
        setShowError(true)
      }
    })()
  }, [getCredentials, isSignedIn, navigate])

  const shouldRedirectToFallback =
    isSignedIn &&
    !getHousingCounselorToken() &&
    !housingCounselorChecked &&
    !navigateWithPasswordSubmitRef.current

  useEffect(() => {
    if (!shouldRedirectToFallback) return
    void navigate(returnUrl ?? getMyAccountPath(), { replace: true })
  }, [shouldRedirectToFallback, navigate, returnUrl])

  const forgotPasswordPath = createPath(getForgotPasswordPath(), {
    email: emailField && emailRegex.test(emailField) ? emailField : "",
  })

  const onSignInWithPasswordClick = () => {
    const searchParams = new URLSearchParams(search)
    searchParams.delete("err")
    setShowError(false)
    focusEmailOnViewChangeRef.current = true
    setView("password")
    void navigate({ search: searchParams.toString() }, { replace: true, state: reactRouterState })
  }

  const verificationCodeSection = (
    <>
      <Form onSubmit={handleSubmit(onGetCodeSubmit)}>
        <EmailFieldset
          register={register}
          errors={errors}
          note={t("signIn.codeDescription")}
          submitWithEnterKey
        />
        <Button
          className={styles.getCodeButton}
          variant="primary"
          size="sm"
          type="submit"
          disabled={signInIsBusy}
          ariaLabel={t("signIn.getCodeButton.aria")}
        >
          {t("createAccount.getCode")}
        </Button>
      </Form>
      <Button key="passwordInstead" variant="text" size="md" onClick={onSignInWithPasswordClick}>
        {t("signIn.passwordInstead")}
      </Button>
    </>
  )

  const passwordSection = (
    <>
      <Form className={styles.form} onSubmit={handleSubmit(onSubmit, onError)}>
        <EmailFieldset register={register} submitWithEnterKey />
        <span className={styles.forgotPassword}>
          <Link href={forgotPasswordPath}>{t("signIn.forgotPassword")}</Link>
        </span>
        <PasswordFieldset
          register={register}
          watch={watch}
          labelText={t("label.password")}
          passwordType="signIn"
          submitWithEnterKey
        />
        <Button
          className={styles.signInButton}
          variant="primary"
          size="sm"
          type="submit"
          disabled={signInIsBusy}
          ariaLabel={t("signIn.signInButton.aria")}
        >
          {t("pageTitle.signIn")}
        </Button>
      </Form>
      <Button
        key="oneTimeCode"
        variant="text"
        size="md"
        onClick={() => {
          setShowError(false)
          focusEmailOnViewChangeRef.current = true
          setView("verificationCode")
        }}
      >
        {t("signIn.oneTimeCode")}
      </Button>
      <p className={`field-note ${styles.oneTimeCodeNote}`}>{t("signIn.oneTimeCodeNote")}</p>
    </>
  )

  const requiredLoginsHelpUrl = getSfGovUrl("https://www.sf.gov/get-help-with-your-dahlia-account")

  const errorMessage = () => {
    if (errSearchParam && errSearchParamCodes[errSearchParam])
      return renderInlineMarkup(errSearchParamCodes[errSearchParam])
    return view === "verificationCode"
      ? t("signIn.badCredentials")
      : renderInlineMarkup(t("signIn.badCredentialsWithResetLink", { url: forgotPasswordPath }))
  }

  if (shouldRedirectToFallback) return null

  return (
    <AuthLayout title={t("pageTitle.signIn")}>
      <HousingCounselorSignedOutToast />
      <Card.Section divider="inset">
        {requiredLoginsMessageEnabled && (
          <Message fullwidth variant="primary" className={styles.requiredLoginsMessage}>
            {renderInlineMarkup(t("signIn.requiredLoginsMessage", { url: requiredLoginsHelpUrl }))}
          </Message>
        )}
        {housingCounselorAccessEnabled && getHousingCounselorToken() && (
          <Message
            fullwidth
            variant="primary"
            className={styles.mustSignInMessage}
            customIcon={
              <Icon size="md">
                <FontAwesomeIcon icon={faLock} />
              </Icon>
            }
          >
            {t("signIn.mustSignInToContinue")}
          </Message>
        )}
        <Heading priority={1} size="2xl">
          {t("pageTitle.signIn")}
        </Heading>
        {returnUrl && requiredLoginsDate && (
          <Message variant="primary" fullwidth className={styles.requiredLoginNotice}>
            {renderInlineMarkup(
              t("signIn.requiredLoginNotice", {
                date: requiredLoginsDate,
                url: getSfGovUrl("https://www.sf.gov/get-help-with-your-dahlia-account"),
              })
            )}
          </Message>
        )}
        {showError && (
          <div ref={alertRef} tabIndex={-1} className={styles.errorAlert}>
            <Alert fullwidth variant="alert" onClose={() => setShowError(false)}>
              {errorMessage()}
            </Alert>
          </div>
        )}
        <LoadingState loading={!view} disableAriaLive>
          {view === "verificationCode" ? verificationCodeSection : passwordSection}
        </LoadingState>
      </Card.Section>
      {/* TODO: conditionally render based on flag requiredLoginsMessageEnabled */}
      <Card.Section divider="flush">
        <Heading priority={2} size="lg" className={styles.createAccountHeading}>
          {t("signIn.dontHaveAccount")}
        </Heading>
        <p className={styles.createAccountDescription}>{t("signIn.createAccountDescription")}</p>
        <Button
          variant="primary-outlined"
          size="sm"
          ariaLabel={t("signIn.createAccountButton.aria")}
          onClick={() => {
            void navigate(getCreateAccountPath(), { state: { ...(returnUrl && { returnUrl }) } })
          }}
        >
          {t("signIn.createAccount")}
        </Button>
        {returnUrl && !requiredLoginsEnabled && (
          <Link href={returnUrl} className={styles.continueWithoutSigningIn}>
            {t("b1aWelcomeBack.continueWithoutSigningIn")}
          </Link>
        )}
      </Card.Section>
      <GetHelp flow={AUTH_FLOW.SIGN_IN} />
    </AuthLayout>
  )
}

export { SignInFlow as default, SignInFlow }
