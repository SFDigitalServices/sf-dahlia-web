/* eslint-disable @typescript-eslint/unbound-method */
import React, { useContext, useEffect, useState } from "react"
import withAppSetup from "../../layouts/withAppSetup"
import UserContext from "../../authentication/context/UserContext"
import { useAuthSession } from "../../authentication/session/AuthSessionProvider"
import { useSignUpSession } from "../../authentication/session/useSignUpSession"
import { bearerToken } from "../../authentication/session/authStatus"
import { Form, DOBFieldValues, t } from "@bloom-housing/ui-components"
import { DeepMap, FieldError, useForm } from "react-hook-form"
import { Card, Alert, Button, Heading, Message } from "@bloom-housing/ui-seeds"
import {
  AppPages,
  getAddPasswordPath,
  getChangePasswordPath,
  getUpdateEmailPath,
  RedirectType,
} from "../../util/routeUtil"
import { User } from "../../authentication/user"
import Layout from "../../layouts/Layout"
import AccountLayout from "../../layouts/AccountLayout"
import FormSubmitButton from "./components/FormSubmitButton"
import NameFieldset, {
  handleNameServerErrors,
  nameFieldsetErrors,
  nameSortOrder,
} from "./components/NameFieldset"
import DOBFieldset, {
  deduplicateDOBErrors,
  dobFieldsetErrors,
  dobSortOrder,
  handleDOBServerErrors,
} from "./components/DOBFieldset"
import HousingCounselorAccess, {
  housingCounselorFieldsetErrors,
} from "./components/HousingCounselorAccess"
import Toast from "./components/Toast"
import "./styles/account.scss"
import sharedStyles from "./shared-styles.module.scss"
import {
  updateNameOrDOB as apiUpdateNameOrDOB,
  RequestAuth,
  updateEmail,
  updateHousingCounselorAccess,
  updatePassword,
} from "../../api/authApiService"
import { FormHeader, FormSection, getDobStringFromDobObject } from "../../util/accountUtil"
import { ErrorSummaryBanner } from "./components/ErrorSummaryBanner"
import { ExpandedAccountAxiosError, getErrorMessage } from "./components/util"
import { withAuthentication } from "../../authentication/withAuthentication"
import { useFeatureFlag } from "../../hooks/useFeatureFlag"
import { useSignedInAsHousingCounselor } from "../../hooks/useSignedInAsHousingCounselor"
import { AUTH_FLOW, UNLEASH_FLAG } from "../../modules/constants"
import settingsStyles from "./settings.module.scss"
import { useLocation, useNavigate } from "react-router"
import { CommonMessageVariant } from "@bloom-housing/ui-seeds/src/blocks/shared/CommonMessage"
import { renderInlineMarkup } from "../../util/languageUtil"
import PasswordFieldset, {
  handlePasswordServerErrors,
  passwordFieldsetErrors,
  passwordSortOrder,
} from "./components/PasswordFieldset"
import EmailFieldset, {
  emailFieldsetErrors,
  emailSortOrder,
  handleEmailServerErrors,
} from "./components/EmailFieldset"

type ConfirmationBannerFlag =
  | "passwordChanged"
  | "emailChanged"
  | "reverificationFailed"
  | "emailChangeFailed"

const confirmationBannerMessages: Record<
  ConfirmationBannerFlag,
  { message: string; variant: CommonMessageVariant }
> = {
  passwordChanged: { message: "accountSettings.changePasswordBanner", variant: "success" },
  emailChanged: { message: "accountSettings.changeEmailBanner", variant: "success" },
  reverificationFailed: { message: "accountSettings.reverification.failed", variant: "alert" },
  emailChangeFailed: { message: "error.email.updateEmailError", variant: "alert" },
}

export const Banner = ({
  showBanner,
  className,
  message,
  onClose,
  variant,
  fullWidth = true,
}: {
  showBanner: boolean
  className?: string
  message: string
  onClose?: () => void
  variant?: CommonMessageVariant
  fullWidth?: boolean
}) => {
  return (
    <>
      {showBanner && (
        <Alert variant={variant} fullwidth={fullWidth} className={className} onClose={onClose}>
          {message}
        </Alert>
      )}
    </>
  )
}

export const UpdateForm = ({
  children,
  loading,
  onSubmit,
  submitLabel,
  fullWidthDivider,
  disabled = false,
}: {
  children: React.ReactNode
  loading: boolean
  onSubmit?: () => unknown
  submitLabel: string
  fullWidthDivider?: boolean
  disabled?: boolean
}) => {
  return (
    <FormSection fullWidthDivider={fullWidthDivider}>
      <Form data-testid="update-form" onSubmit={onSubmit}>
        {children}
        <FormSubmitButton loading={loading} label={submitLabel} disabled={disabled} />
      </Form>
    </FormSection>
  )
}

interface SectionProps {
  user: User
  setUser: React.Dispatch<User>
  handleBanners?: (banner: string) => void
  disabled?: boolean
}

// TODO: DAH-4262 Clean up Devise components when clerk flag is flipped on in prod
const EmailSectionDevise = ({ user, setUser, disabled }: SectionProps) => {
  const [loading, setLoading] = useState(false)
  const [emailUpdateBanner, setEmailUpdateBanner] = useState(false)
  const [emailBanner, setEmailBanner] = useState(false)

  const {
    register,
    formState: { errors },
    handleSubmit,
    setError,
  } = useForm({ mode: "onTouched" })

  const onChange = () => {
    setEmailUpdateBanner(true)
    setEmailBanner(false)
  }

  const onSubmit = (data: { email: string }) => {
    setLoading(true)
    const newUser = { ...user, email: data.email }

    updateEmail(newUser, { clerkEnabled: false })
      .then(() => {
        setUser(newUser)
        setEmailBanner(true)
      })
      .catch((error: ExpandedAccountAxiosError) => {
        setError(...handleEmailServerErrors(error))
        setEmailBanner(false)
        setEmailUpdateBanner(false)
      })
      .finally(() => {
        setLoading(false)
      })
  }

  return (
    <>
      <Banner
        className="mt-8"
        showBanner={emailUpdateBanner}
        message={t("accountSettings.update")}
        onClose={() => setEmailUpdateBanner(false)}
      />

      <Banner
        showBanner={emailBanner}
        className="mt-8"
        message={t("accountSettings.checkYourEmail")}
        onClose={() => setEmailBanner(false)}
      />
      <ErrorSummaryBanner
        errors={errors}
        sortOrder={emailSortOrder}
        messageMap={(messageKey) => getErrorMessage(messageKey, emailFieldsetErrors, true)}
      />
      <UpdateForm
        onSubmit={handleSubmit(onSubmit)}
        loading={loading}
        submitLabel={t("accountSettings.saveEmailAddress")}
        disabled={disabled}
      >
        <EmailFieldset
          register={register}
          errors={errors}
          defaultEmail={user?.email ?? null}
          onChange={onChange}
        />
      </UpdateForm>
    </>
  )
}

const HousingCounselorEmailMessage = () => (
  <Message fullwidth variant="primary" className={settingsStyles.settingsHousingCounselorMessage}>
    <p>{t("accountSettings.email.housingCounselor.intro")}</p>
    <ol className={settingsStyles.settingsOrderedList}>
      <li>{t("accountSettings.email.housingCounselor.step1")}</li>
      <li>{renderInlineMarkup(t("accountSettings.email.housingCounselor.step2"))}</li>
    </ol>
  </Message>
)

const EmailSection = ({
  signedInAsCounselor,
  disabled,
}: {
  signedInAsCounselor: boolean
  disabled?: boolean
}) => {
  const navigate = useNavigate()
  const { user } = useSignUpSession()
  const { profile } = useContext(UserContext)
  // A delegated counselor is still signed in to Clerk as themselves, so show the
  // applicant's Salesforce email from the profile instead of the Clerk user's.
  const loginEmail = profile?.isDelegated ? profile.email : user?.primaryEmailAddress?.emailAddress

  return (
    <FormSection>
      <Heading size="lg">{t("accountSettings.email.title")}</Heading>
      <p className={settingsStyles.settingsDescription}>{t("accountSettings.email.description")}</p>
      {signedInAsCounselor && <HousingCounselorEmailMessage />}
      <div className={settingsStyles.settingsEmailFieldset}>
        <legend className={"fieldset-legend"}>{t("label.emailAddress")}</legend>
        <p>{loginEmail ?? null}</p>
      </div>
      <div className={settingsStyles.settingsButton}>
        <Button
          type="button"
          variant="primary-outlined"
          disabled={disabled || signedInAsCounselor}
          onClick={() => {
            void navigate(getUpdateEmailPath(), {
              state: { flow: AUTH_FLOW.UPDATE_EMAIL },
            })
          }}
        >
          {t("accountSettings.changeEmail")}
        </Button>
      </div>
      {!signedInAsCounselor && (
        <p className={settingsStyles.settingsText}>
          {renderInlineMarkup(t("accountSettings.changeEmailDescription"))}
        </p>
      )}
    </FormSection>
  )
}

// TODO: DAH-4262 Clean up Devise components when clerk flag is flipped on in prod
const PasswordSectionDevise = ({ user, setUser, disabled }: SectionProps) => {
  const [loading, setLoading] = useState(false)
  const [passwordBanner, setPasswordBanner] = useState(false)

  const {
    register,
    formState: { errors },
    handleSubmit,
    reset,
    watch,
    setError,
  } = useForm({ mode: "onTouched" })

  const onSubmit = (data: { password: string; currentPassword: string }) => {
    setLoading(true)
    const { password, currentPassword } = data
    updatePassword(password, currentPassword)
      .then(() => {
        const newUser = { ...user, password, currentPassword }
        setUser(newUser)
        setPasswordBanner(true)
      })
      .catch((error: ExpandedAccountAxiosError) => setError(...handlePasswordServerErrors(error)))
      .finally(() => {
        reset({}, { errors: true })
        setLoading(false)
      })
  }
  return (
    <>
      <Banner
        showBanner={passwordBanner}
        className="mt-8"
        message={t("accountSettings.accountChangesSaved")}
        onClose={() => setPasswordBanner(false)}
      />
      <ErrorSummaryBanner
        errors={errors}
        sortOrder={passwordSortOrder}
        messageMap={(messageKey) => getErrorMessage(messageKey, passwordFieldsetErrors, true)}
      />
      <UpdateForm
        onSubmit={handleSubmit(onSubmit)}
        loading={loading}
        submitLabel={t("accountSettings.savePassword")}
        disabled={disabled}
      >
        <PasswordFieldset
          register={register}
          errors={errors}
          watch={watch}
          email={user?.email}
          labelText={t("label.password")}
          passwordType="accountSettings"
        />
      </UpdateForm>
    </>
  )
}

const PasswordSection = ({ disabled }: { disabled?: boolean }) => {
  const navigate = useNavigate()
  const { hasPassword: userHasPassword } = useSignUpSession()

  return (
    <FormSection fullWidthDivider>
      <legend className={"fieldset-legend"}>{t("label.password")}</legend>
      {userHasPassword ? (
        <span aria-hidden="true">••••••••</span>
      ) : (
        <p className="field-note">{t("accountSettings.addPasswordDescription")}</p>
      )}
      <div className={settingsStyles.settingsButton}>
        <Button
          type="button"
          variant="primary-outlined"
          disabled={disabled}
          onClick={() => {
            void navigate(userHasPassword ? getChangePasswordPath() : getAddPasswordPath(), {
              state: { accountSettingsFlow: true },
            })
          }}
        >
          {userHasPassword ? t("accountSettings.changePassword") : t("accountSettings.addPassword")}
        </Button>
      </div>
    </FormSection>
  )
}

const HousingCounselorSection = ({
  user,
  setUser,
  signedInAsCounselor,
  counselorStatusSettled,
  disabled,
}: SectionProps & {
  signedInAsCounselor: boolean
  counselorStatusSettled: boolean
  disabled?: boolean
}) => {
  const { saveProfile } = useContext(UserContext)
  const { getCredentials } = useAuthSession()
  const [loading, setLoading] = useState(false)
  const [grantToast, setGrantToast] = useState(false)
  const [revokeToast, setRevokeToast] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ mode: "onTouched" })
  const accessShared = !!user?.housingCounselingAgencyId

  const clearToasts = () => {
    setGrantToast(false)
    setRevokeToast(false)
  }

  const saveApplicantContact = (applicant: User, housingCounselor?: User) => {
    const updatedUser: User = {
      ...applicant,
      housingCounselingAgencyId: housingCounselor?.housingCounselingAgencyId,
      housingCounselingAgencyName: housingCounselor?.housingCounselingAgencyName,
      housingCounselingAgencyLastModified: housingCounselor?.housingCounselingAgencyLastModified,
    }
    setUser(updatedUser)
    saveProfile(updatedUser)
  }

  const updateAccess = async (applicant: User) => {
    const sessionToken = bearerToken(await getCredentials())
    if (!sessionToken) {
      throw new Error("Missing Clerk session token")
    }
    return updateHousingCounselorAccess(applicant, sessionToken)
  }

  const onShare = (data: { housingCounselingAgencyId?: string }) => {
    setLoading(true)
    clearToasts()
    const applicant = { ...user, housingCounselingAgencyId: data.housingCounselingAgencyId }

    void updateAccess(applicant)
      .then((housingCounselor) => {
        saveApplicantContact(applicant, housingCounselor)
        setGrantToast(true)
      })
      .catch(() => {
        clearToasts()
      })
      .finally(() => {
        setLoading(false)
      })
  }

  const onRevoke = () => {
    setLoading(true)
    clearToasts()
    const applicant: User = { ...user, housingCounselingAgencyId: null }

    void updateAccess(applicant)
      .then((housingCounselor) => {
        saveApplicantContact(applicant, housingCounselor)
        setRevokeToast(true)
      })
      .catch(() => {
        clearToasts()
      })
      .finally(() => {
        setLoading(false)
      })
  }

  if (!counselorStatusSettled || signedInAsCounselor) return null

  return (
    <>
      {grantToast && (
        <Toast variant="success" className="accountToast">
          {t("accountSettings.housingCounselor.toastShared")}
        </Toast>
      )}
      {revokeToast && (
        <Toast variant="success" className="accountToast">
          {t("accountSettings.housingCounselor.toastStoppedSharing")}
        </Toast>
      )}
      {!accessShared && (
        <ErrorSummaryBanner
          errors={errors}
          messageMap={(messageKey) =>
            getErrorMessage(messageKey, housingCounselorFieldsetErrors, true)
          }
        />
      )}
      <FormSection>
        <Form onSubmit={handleSubmit(onShare)}>
          <HousingCounselorAccess
            register={register}
            errors={errors}
            housingCounselorAgencyId={user?.housingCounselingAgencyId}
            lastModified={user?.housingCounselingAgencyLastModified}
          />
          <div className={settingsStyles.settingsButton}>
            <Button
              type={accessShared ? "button" : "submit"}
              variant={accessShared ? "alert-outlined" : "primary-outlined"}
              disabled={disabled || loading}
              onClick={accessShared ? onRevoke : undefined}
            >
              {accessShared
                ? t("accountSettings.housingCounselor.revokeButton")
                : t("accountSettings.housingCounselor.shareButton")}
            </Button>
          </div>
        </Form>
      </FormSection>
    </>
  )
}

const updateNameOrDOB = async (
  newUser: User,
  auth: RequestAuth,
  saveProfile: ((profile: User) => void) | undefined,
  setUser: React.Dispatch<User>,
  setLoading: React.Dispatch<boolean>,
  errorCallback: (error: ExpandedAccountAxiosError) => void,
  bannersCallback?: () => void
) => {
  return apiUpdateNameOrDOB(newUser, auth)
    .then((profile) => {
      saveProfile?.(profile)
      setUser(newUser)
      bannersCallback?.()
    })
    .catch((error: ExpandedAccountAxiosError) => {
      errorCallback(error)
    })
    .finally(() => {
      setLoading(false)
    })
}

const NameSection = ({ user, setUser, handleBanners, disabled }: SectionProps) => {
  const [loading, setLoading] = useState(false)
  const { saveProfile } = useContext(UserContext)
  const { getCredentials } = useAuthSession()
  const { unleashFlag: clerkEnabled } = useFeatureFlag(UNLEASH_FLAG.CLERK_AUTH, false)

  const {
    register,
    formState: { errors },
    handleSubmit,
    setError,
  } = useForm({ mode: "onTouched" })

  const onChange = () => {
    handleBanners?.("nameUpdateBanner")
  }

  const onSubmit = async (data: { firstName: string; middleName: string; lastName: string }) => {
    setLoading(true)
    if (clerkEnabled) handleBanners?.("clearSaved")

    let sessionToken: string | undefined
    try {
      sessionToken = clerkEnabled ? (bearerToken(await getCredentials()) ?? undefined) : undefined
    } catch {
      setLoading(false)
      return
    }

    if (clerkEnabled && !sessionToken) {
      setLoading(false)
      return
    }

    const newUser = { ...user, ...data }

    await updateNameOrDOB(
      newUser,
      { clerkEnabled, sessionToken },
      saveProfile,
      setUser,
      setLoading,
      (error: ExpandedAccountAxiosError) => {
        const serverErrors = error.response?.data?.errors
        if (serverErrors?.firstName) {
          setError(...handleNameServerErrors("firstName", error))
        } else if (serverErrors?.lastName) {
          setError(...handleNameServerErrors("lastName", error))
        } else {
          console.error("Unhandled name update error", error)
        }
      },
      () => handleBanners?.("nameSavedBanner")
    )
  }

  return (
    <>
      {errors && (
        <ErrorSummaryBanner
          errors={errors}
          sortOrder={nameSortOrder}
          messageMap={(messageKey) => getErrorMessage(messageKey, nameFieldsetErrors, true)}
        />
      )}
      <UpdateForm
        onSubmit={handleSubmit(onSubmit)}
        loading={loading}
        submitLabel={t("accountSettings.saveName")}
        disabled={disabled}
      >
        <NameFieldset
          register={register}
          errors={errors}
          defaultFirstName={user?.firstName ?? null}
          defaultMiddleName={user?.middleName ?? null}
          defaultLastName={user?.lastName ?? null}
          onChange={onChange}
          disabled={disabled}
        />
      </UpdateForm>
    </>
  )
}

const DateOfBirthSection = ({ user, setUser, disabled }: SectionProps) => {
  const [loading, setLoading] = useState(false)
  const { saveProfile } = useContext(UserContext)
  const [dobUpdateBanner, setDOBUpdateBanner] = useState(false)
  const [dobSavedBanner, setDOBSavedBanner] = useState(false)
  const { getCredentials } = useAuthSession()
  const { unleashFlag: clerkEnabled } = useFeatureFlag(UNLEASH_FLAG.CLERK_AUTH, false)

  const {
    register,
    formState: { errors },
    handleSubmit,
    watch,
    setError,
  } = useForm({ mode: "onTouched" })

  const onChange = () => {
    setDOBUpdateBanner(true)
    setDOBSavedBanner(false)
  }

  const dobServerErrorsCallback = () => {
    setDOBSavedBanner(false)
    setDOBUpdateBanner(false)
  }

  const onSubmit = async (data: { dobObject: DOBFieldValues }) => {
    setLoading(true)
    if (clerkEnabled) setDOBSavedBanner(false)

    let sessionToken: string | undefined
    try {
      sessionToken = clerkEnabled ? (bearerToken(await getCredentials()) ?? undefined) : undefined
    } catch {
      setLoading(false)
      return
    }

    if (clerkEnabled && !sessionToken) {
      setLoading(false)
      return
    }

    const newUser = {
      ...user,
      DOB: getDobStringFromDobObject(data.dobObject),
    }

    await updateNameOrDOB(
      newUser,
      { clerkEnabled, sessionToken },
      saveProfile,
      setUser,
      setLoading,
      (error: ExpandedAccountAxiosError) => {
        setError(...handleDOBServerErrors(error))
        dobServerErrorsCallback()
      },
      () => setDOBSavedBanner(true)
    )
  }
  return (
    <>
      <Banner
        showBanner={dobUpdateBanner}
        className="mt-8"
        message={t("accountSettings.update")}
        onClose={() => setDOBUpdateBanner(false)}
      />
      {clerkEnabled ? (
        dobSavedBanner && (
          <Toast variant="success" className="accountToast">
            {t("accountSettings.changeDOBBanner")}
          </Toast>
        )
      ) : (
        <Banner
          showBanner={dobSavedBanner}
          className="mt-8"
          message={t("accountSettings.accountChangesSaved")}
          onClose={() => setDOBSavedBanner(false)}
        />
      )}
      {errors && errors?.dobObject && (
        <ErrorSummaryBanner
          sortOrder={dobSortOrder}
          errors={deduplicateDOBErrors(errors.dobObject as DeepMap<DOBFieldValues, FieldError>)}
          messageMap={(messageKey) => getErrorMessage(messageKey, dobFieldsetErrors, true)}
        />
      )}
      <UpdateForm
        onSubmit={handleSubmit(onSubmit)}
        loading={loading}
        submitLabel={t("accountSettings.saveDateOfBirth")}
        fullWidthDivider
        disabled={disabled}
      >
        <DOBFieldset
          required
          defaultDOB={user ? user.dobObject : null}
          register={register}
          error={errors.dobObject}
          watch={watch}
          onChange={onChange}
          disabled={disabled}
        />
      </UpdateForm>
    </>
  )
}

const AccountSettings = ({ profile }: { profile: User }) => {
  const { unleashFlag: clerkEnabled } = useFeatureFlag(UNLEASH_FLAG.CLERK_AUTH, false)
  const { unleashFlag: housingCounselorAccessEnabled } = useFeatureFlag(
    UNLEASH_FLAG.HOUSING_COUNSELOR_ACCESS,
    false
  )
  const showHousingCounselorSection = clerkEnabled && housingCounselorAccessEnabled
  const { signedInAsCounselor, counselorStatusSettled } = useSignedInAsHousingCounselor()
  const isDelegated = profile?.isDelegated && housingCounselorAccessEnabled
  const [user, setUser] = useState(null)
  const [nameUpdateBanner, setNameUpdateBanner] = useState(false)
  const [nameSavedBanner, setNameSavedBanner] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const bannerNavState = location.state as Partial<Record<ConfirmationBannerFlag, boolean>> | null
  const confirmationBannerKey = (
    Object.keys(confirmationBannerMessages) as ConfirmationBannerFlag[]
  ).find((key) => bannerNavState?.[key] === true)
  const [confirmationBannerMessage] = useState(
    confirmationBannerKey ? confirmationBannerMessages[confirmationBannerKey] : null
  )
  const showNameBanners = nameUpdateBanner || (!clerkEnabled && nameSavedBanner)
  const handleBanners = (banner: string) => {
    switch (banner) {
      case "nameUpdateBanner":
        setNameUpdateBanner(true)
        setNameSavedBanner(false)
        break
      case "nameSavedBanner":
        setNameSavedBanner(true)
        break
      case "clearSaved":
        setNameSavedBanner(false)
        break
    }
  }

  useEffect(() => {
    // resets success confirmation banner when page is refreshed
    if (location.state) {
      void navigate(location.pathname, { replace: true, state: null })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // salesforce stores the date of birth as a string YYYY-MM-DD,
    // but we need to manipulate each value separately
    const dobString = profile?.DOB
    if (dobString) {
      const parts = dobString.split("-")
      const birth = { birthYear: parts[0], birthMonth: parts[1], birthDay: parts[2] }

      profile.dobObject = birth
    }

    setUser(profile)
  }, [profile])

  return (
    <Card className={sharedStyles.card}>
      {confirmationBannerMessage && (
        <Toast variant={confirmationBannerMessage.variant} className="accountToast">
          {t(confirmationBannerMessage.message)}
        </Toast>
      )}
      <FormHeader
        className={showNameBanners ? "border-none" : settingsStyles.settingsHeader}
        iconSymbol="settings"
        title={t("accountSettings.title.sentenceCase")}
        description={t("accountSettings.description")}
      />
      {isDelegated && (
        <Message>{t("accountLayout.contact.changeInfoHousingCounselorSettings")}</Message>
      )}
      <Banner
        showBanner={nameUpdateBanner}
        message={t("accountSettings.update")}
        fullWidth
        onClose={() => setNameUpdateBanner(false)}
      />
      {/* TODO: DAH-4262 Clean up Devise banners */}
      {clerkEnabled ? (
        nameSavedBanner && (
          <Toast variant="success" className="accountToast">
            {t("accountSettings.changeNameBanner")}
          </Toast>
        )
      ) : (
        <Banner
          showBanner={nameSavedBanner}
          className="mt-8"
          message={t("accountSettings.accountChangesSaved")}
          fullWidth
          onClose={() => setNameSavedBanner(false)}
        />
      )}
      <NameSection
        user={user}
        setUser={setUser}
        handleBanners={handleBanners}
        disabled={isDelegated}
      />
      <DateOfBirthSection user={user} setUser={setUser} disabled={isDelegated} />
      {clerkEnabled ? (
        <EmailSection signedInAsCounselor={signedInAsCounselor} disabled={isDelegated} />
      ) : (
        <EmailSectionDevise user={user} setUser={setUser} disabled={isDelegated} />
      )}
      {clerkEnabled ? (
        <PasswordSection disabled={isDelegated} />
      ) : (
        <PasswordSectionDevise user={user} setUser={setUser} disabled={isDelegated} />
      )}
      {showHousingCounselorSection && user && (
        <HousingCounselorSection
          user={user}
          setUser={setUser}
          disabled={isDelegated}
          signedInAsCounselor={signedInAsCounselor}
          counselorStatusSettled={counselorStatusSettled}
        />
      )}
    </Card>
  )
}

const AccountSettingsPage = () => {
  const { profile, loading, initialStateLoaded } = React.useContext(UserContext)

  if (!profile && !loading && initialStateLoaded) {
    return null
  }

  return <AccountSettings profile={profile} />
}

const Settings = () => {
  return (
    <Layout>
      <AccountLayout>
        <AccountSettingsPage />
      </AccountLayout>
    </Layout>
  )
}
export default withAppSetup(
  withAuthentication(Settings, {
    redirectType: RedirectType.Settings,
    pageName: AppPages.AccountSettings,
  }),
  {
    pageName: AppPages.AccountSettings,
  }
)
