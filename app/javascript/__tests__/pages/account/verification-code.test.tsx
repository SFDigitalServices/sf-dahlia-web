import React from "react"
import { useSignIn, useSignUp, useAuth, useClerk, useUser, useSession } from "@clerk/react"
import { t } from "@bloom-housing/ui-components"
import { act, screen, waitFor, cleanup, fireEvent } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { useLocation, useNavigate } from "react-router"
import EnterVerificationCode from "../../../pages/account/verification-code"
import {
  renderAndLoadAsync,
  mockWindowLocation,
  restoreWindowLocation,
} from "../../__util__/renderUtils"
import { mockProfileStub, setupUserContext } from "../../__util__/accountUtils"
import { useFeatureFlag } from "../../../hooks/useFeatureFlag"
import { AUTH_FLOW, UNLEASH_FLAG } from "../../../modules/constants"
import {
  authorizeHousingCounselor,
  clearHousingCounselorSession,
  getProfile,
  updateEmail,
} from "../../../api/authApiService"
import * as authStatus from "../../../authentication/session/authStatus"
import {
  AUTH_TOAST_TO_RENDER,
  consumeAuthenticationToast,
} from "../../../authentication/authenticationUtils"
import { User } from "../../../authentication/user"
import {
  getAddPasswordPath,
  getMyAccountSettingsPath,
  getUpdateEmailPath,
} from "../../../util/routeUtil"
import { REVERIFICATION_FLOW } from "../../../util/accountUtil"

jest.mock("@clerk/react", () => {
  const Clerk = jest.requireActual("@clerk/react")
  return {
    ...Clerk,
    ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: jest.fn(() => ({
      isLoaded: true,
      isSignedIn: false,
      getToken: jest.fn().mockResolvedValue("clerk-session-token"),
    })),
    useSignUp: jest.fn(),
    useSession: jest.fn(),
    useSignIn: jest.fn(),
    useClerk: jest.fn(),
    useUser: jest.fn(),
  }
})

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useNavigate: jest.fn(),
  useLocation: jest.fn(),
}))

jest.mock("../../../hooks/useFeatureFlag", () => ({
  useFeatureFlag: jest.fn(() => ({ flagsReady: true, unleashFlag: true })),
}))

const mockUpdateEmailUser = (newEmailOverrides = {}) => {
  const previous = { id: "old", emailAddress: "test@example.com", destroy: jest.fn() }
  const newEmail = {
    id: "new",
    emailAddress: "new@example.com",
    verification: { status: "verified" },
    attemptVerification: jest
      .fn()
      .mockResolvedValue({ id: "new", verification: { status: "verified" } }),
    prepareVerification: jest.fn().mockResolvedValue(undefined),
    ...newEmailOverrides,
  }
  return {
    primaryEmailAddressId: previous.id,
    emailAddresses: [previous, newEmail],
    primaryEmailAddress: previous,
    update: jest.fn(),
    previous,
  }
}

jest.mock("../../../api/authApiService", () => ({
  ...jest.requireActual("../../../api/authApiService"),
  authorizeHousingCounselor: jest.fn(),
  clearHousingCounselorSession: jest.fn(),
  getProfile: jest.fn().mockResolvedValue(undefined),
  updateEmail: jest.fn(),
}))

const renderUpdateEmailFlow = async (user: unknown) => {
  cleanup()
  setupUserContext({ loggedIn: true })
  ;(useLocation as jest.Mock).mockReturnValue({
    pathname: "/update-email/code",
    state: { verificationCodeEmailAddress: "new@example.com", flow: AUTH_FLOW.UPDATE_EMAIL },
  })
  ;(useUser as jest.Mock).mockReturnValue({ isLoaded: true, isSignedIn: true, user })
  await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
}

const submitCode = async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
  await user.click(screen.getAllByRole("textbox")[0])
  await user.paste("123456")
  await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))
}
// Confirms with fireEvent; user.click doesn't show the error when an earlier test submitted a code
const pasteAndConfirmCode = async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
  await user.click(screen.getAllByRole("textbox")[0])
  await user.paste("123456")
  fireEvent.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))
}
const expectExpiredCodeError = async () => {
  await waitFor(() => {
    expect(screen.getByTestId("error-message")).toHaveTextContent(t("createAccount.codeExpired"))
  })
  expect(screen.getByRole("button", { name: t("createAccount.getNewCode") })).not.toBeNull()
}
const expiredCodeError = { errors: [{ code: "verification_expired" }] }
const expireResendVerificationCode = () => {
  for (let remaining = 30; remaining > 0; remaining--) {
    act(() => {
      jest.advanceTimersByTime(1000)
    })
  }
}

describe("<EnterVerificationCode />", () => {
  let originalLocation: Location
  let mockNavigate: jest.Mock
  let mockSignUpCreate: jest.Mock
  let mockSignUpVerifyEmailCode: jest.Mock
  let mockSignUpSendEmailCode: jest.Mock
  let mockSignUpFinalize: jest.Mock
  let mockSignInVerifyCode: jest.Mock
  let mockSignInSendCode: jest.Mock
  let mockSignInFinalize: jest.Mock
  let mockResetPasswordVerifyCode: jest.Mock
  let mockResetPasswordSendCode: jest.Mock
  let mockSignUpResource: {
    status: string
    emailAddress: string
    unverifiedFields: string[]
    missingFields: string[]
    verifications: {
      verifyEmailCode: jest.Mock
      sendEmailCode: jest.Mock
    }
    create: jest.Mock
    finalize: jest.Mock
  }
  let mockSignInResource: {
    status: string
    emailAddress: string
    emailCode: {
      verifyCode: jest.Mock
      sendCode: jest.Mock
    }
    resetPasswordEmailCode: {
      verifyCode: jest.Mock
      sendCode: jest.Mock
    }
    finalize: jest.Mock
  }

  // Real Clerk has no session token until sign-in is finalized.
  const mockTokenAvailableAfterSignIn = () =>
    jest.fn(() =>
      Promise.resolve(mockSignInFinalize.mock.calls.length > 0 ? "clerk-session-token" : null)
    )

  beforeEach(async () => {
    document.documentElement.lang = "en"
    document.title = "DAHLIA San Francisco Housing Portal"
    window.sessionStorage.clear()
    originalLocation = mockWindowLocation()
    window.location.replace = jest.fn()
    setupUserContext({ loggedIn: false })
    mockNavigate = jest.fn()
    mockSignUpCreate = jest.fn().mockResolvedValue({ error: undefined })
    mockSignUpVerifyEmailCode = jest.fn().mockResolvedValue({ error: undefined })
    mockSignUpSendEmailCode = jest.fn().mockResolvedValue({ error: undefined })
    mockSignUpFinalize = jest.fn().mockImplementation(async ({ navigate }) => {
      await navigate({ decorateUrl: (url: string) => url })
      return { error: undefined }
    })
    mockSignInVerifyCode = jest.fn().mockResolvedValue({ error: undefined })
    mockSignInSendCode = jest.fn().mockResolvedValue({ error: undefined })
    // verifySignInCode calls finalize() with no args (see SignInFlow.tsx for why), then navigates
    // manually, so this mock must not assume a `navigate` callback is always passed.
    mockSignInFinalize = jest.fn().mockImplementation(async (params?: { navigate?: unknown }) => {
      if (typeof params?.navigate === "function") {
        await (params.navigate as (args: { decorateUrl: (url: string) => string }) => unknown)({
          decorateUrl: (url: string) => url,
        })
      }
      return { error: undefined }
    })
    mockResetPasswordVerifyCode = jest.fn().mockResolvedValue({ error: undefined })
    mockResetPasswordSendCode = jest.fn().mockResolvedValue({ error: undefined })
    mockSignUpResource = {
      status: "missing_requirements",
      emailAddress: "test@example.com",
      unverifiedFields: ["email_address"],
      missingFields: [],
      verifications: {
        verifyEmailCode: mockSignUpVerifyEmailCode,
        sendEmailCode: mockSignUpSendEmailCode,
      },
      create: mockSignUpCreate,
      finalize: mockSignUpFinalize,
    }
    mockSignInResource = {
      status: "needs_first_factor",
      emailAddress: "test@example.com",
      emailCode: {
        verifyCode: mockSignInVerifyCode,
        sendCode: mockSignInSendCode,
      },
      resetPasswordEmailCode: {
        verifyCode: mockResetPasswordVerifyCode,
        sendCode: mockResetPasswordSendCode,
      },
      finalize: mockSignInFinalize,
    }
    jest.useFakeTimers()
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/create-account/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.CREATE_ACCOUNT },
    })
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
    ;(clearHousingCounselorSession as jest.Mock).mockReset().mockResolvedValue(undefined)
    ;(useClerk as jest.Mock).mockReturnValue({ client: undefined })
    ;(useSession as jest.Mock).mockReturnValue({ session: null })
    ;(useSignUp as jest.Mock).mockReturnValue({
      fetchStatus: "idle",
      signUp: mockSignUpResource,
    })
    ;(useSignIn as jest.Mock).mockReturnValue({
      fetchStatus: "idle",
      signIn: mockSignInResource,
    })
    ;(useUser as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: false,
      user: null,
    })
    ;(getProfile as jest.Mock).mockResolvedValue(undefined)
    ;(updateEmail as jest.Mock).mockReset().mockResolvedValue({ email: "new@example.com" } as User)
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
  })

  afterEach(() => {
    restoreWindowLocation(originalLocation)
    window.sessionStorage.clear()
    cleanup()
    jest.useRealTimers()
  })

  it("shows the enter code page", () => {
    expect(
      screen.getByRole("heading", { name: t("createAccount.checkEmail"), level: 1 })
    ).not.toBeNull()
    expect(screen.getByText(t("createAccount.weSentCodeTo"))).not.toBeNull()
    expect(screen.getByText("test@example.com")).not.toBeNull()
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.editEmail") }))
    expect(mockNavigate).toHaveBeenCalledWith("/create-account", undefined)
    expect(screen.getByRole("group", { name: t("createAccount.enterCode") })).not.toBeNull()
    expect(screen.getAllByRole("textbox")).toHaveLength(6)
    expect(screen.getByRole("button", { name: t("createAccount.confirmCode") })).not.toBeNull()
    expect(screen.getByText(t("createAccount.emailSent"))).not.toBeNull()
    expect(screen.getByText(t("createAccount.sendAgainIn", { smart_count: 30 }))).not.toBeNull()
    expect(screen.queryByRole("button", { name: t("createAccount.sendEmailAgain") })).toBeNull()
    expect(screen.getByRole("button", { name: t("createAccount.howToUseCode") })).not.toBeNull()
    expect(screen.getByRole("heading", { name: t("createAccount.getHelp") })).not.toBeNull()
    expect(
      screen
        .getByRole("link", { name: /how to create an account or find help/i })
        .getAttribute("href")
    ).toBe("https://www.sf.gov/learn-how-to-create-dahlia-account")
  })

  it("shows the validation error for an incomplete code", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const digits = screen.getAllByRole("textbox")

    await user.click(digits[0])
    await user.keyboard("123")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    await waitFor(() => {
      const error = document.querySelector("#code-error")
      expect(error).toHaveTextContent(t("createAccount.codeInvalid.p1"))
      expect(error).toHaveTextContent(t("createAccount.codeInvalid.p2"))
    })
    digits.forEach((digit) => expect(digit).toBeInvalid())
    expect(mockSignUpVerifyEmailCode).not.toHaveBeenCalled()
  })

  it("does not show an error before submit", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const digits = screen.getAllByRole("textbox")

    await user.click(digits[0])
    await user.keyboard("123")
    await user.tab()

    expect(document.querySelector("#code-error")).toBeEmptyDOMElement()
    digits.forEach((digit) => expect(digit).not.toBeInvalid())
  })

  it("fills all fields when a 6-digit code is pasted", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const digits = screen.getAllByRole("textbox")

    await user.click(digits[0])
    await user.paste("123456")

    expect(digits.map((digit) => (digit as HTMLInputElement).value)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ])
  })

  it("verifies a valid code for create account", async () => {
    mockSignUpResource.status = "complete"

    await submitCode()
    await waitFor(() => {
      expect(mockSignUpVerifyEmailCode).toHaveBeenCalledWith({ code: "123456" })
    })
    expect(mockSignUpFinalize).toHaveBeenCalledTimes(1)
    expect(mockSignInVerifyCode).not.toHaveBeenCalled()
    expect(mockNavigate).toHaveBeenCalledWith("/add-password", {
      state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
    })
    expect(document.querySelector("#code-error")).toBeEmptyDOMElement()
  })

  it("keeps returnUrl when verifying the code or editing the email for create account", async () => {
    cleanup()
    const returnUrl = "/listings/test/apply"
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/create-account/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.CREATE_ACCOUNT,
        returnUrl,
      },
    })
    mockSignUpResource.status = "complete"
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    fireEvent.click(screen.getByRole("button", { name: t("createAccount.editEmail") }))
    expect(mockNavigate).toHaveBeenCalledWith("/create-account", { state: { returnUrl } })

    await submitCode()
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/add-password", {
        state: { flow: AUTH_FLOW.CREATE_ACCOUNT, returnUrl },
      })
    })
  })

  it("sends a signed-in user with a profile to returnUrl", async () => {
    cleanup()
    const returnUrl = "/listings/test/apply"
    setupUserContext({ loggedIn: true })
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/create-account/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.CREATE_ACCOUNT,
        returnUrl,
      },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    expect(mockNavigate).toHaveBeenCalledWith(returnUrl, {
      state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
    })
  })

  it("does not create the account when the code is rejected", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    mockSignUpVerifyEmailCode.mockResolvedValue({
      error: { errors: [{ code: "form_code_incorrect" }] },
    })

    await submitCode()
    await waitFor(() => {
      expect(mockSignUpVerifyEmailCode).toHaveBeenCalledWith({ code: "123456" })
    })
    expect(mockSignUpFinalize).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it("resends the code", async () => {
    expireResendVerificationCode()

    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(mockSignUpSendEmailCode).toHaveBeenCalledTimes(1)
    expect(screen.getByText(t("createAccount.emailSent"))).not.toBeNull()
    expect(screen.getByText(t("createAccount.sendAgainIn", { smart_count: 30 }))).not.toBeNull()
    expect(screen.queryByRole("button", { name: t("createAccount.sendEmailAgain") })).toBeNull()
  })

  it("shows a too many codes error when resend is rate-limited", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    mockSignUpSendEmailCode.mockResolvedValueOnce({
      error: { errors: [{ code: "verification_code_too_many_requests" }] },
    })
    expireResendVerificationCode()

    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(document.querySelector("#code-error")).toHaveTextContent(t("error.account.tooManyCodes"))
    consoleError.mockRestore()
  })

  it("clears the entered code and error when a new code is sent", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const digits = screen.getAllByRole("textbox")
    const error = document.querySelector("#code-error")
    expect(error).toBeEmptyDOMElement()

    await user.click(digits[0])
    await user.keyboard("123")
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))
    await waitFor(() => {
      expect(error).toHaveTextContent(t("createAccount.codeInvalid.p1"))
    })

    expireResendVerificationCode()
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(mockSignUpSendEmailCode).toHaveBeenCalledTimes(1)
    digits.forEach((digit) => {
      expect((digit as HTMLInputElement).value).toBe("")
      expect(digit).not.toBeInvalid()
    })
    expect(document.querySelector("#code-error")).toBe(error)
    expect(error).toBeEmptyDOMElement()
  })

  it("restores send again after the resend countdown", () => {
    expect(screen.getByText(t("createAccount.sendAgainIn", { smart_count: 30 }))).not.toBeNull()

    act(() => {
      jest.advanceTimersByTime(1000)
    })
    expect(screen.getByText(t("createAccount.sendAgainIn", { smart_count: 29 }))).not.toBeNull()

    for (let remaining = 28; remaining > 0; remaining--) {
      act(() => {
        jest.advanceTimersByTime(1000)
      })
    }
    expect(screen.getByText(t("createAccount.sendAgainIn", { smart_count: 1 }))).not.toBeNull()

    expireResendVerificationCode()

    expect(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") })).not.toBeNull()
    expect(screen.queryByText(t("createAccount.emailSent"))).toBeNull()
    expect(screen.queryByText(t("createAccount.sendAgainIn", { smart_count: 1 }))).toBeNull()
  })

  // Given I'm on a code entry page and the resend countdown has finished
  // When I look at the resend control
  // Then it says "Send email again", for sighted and screen reader users alike
  it("labels the resend control 'Send email again'", () => {
    expireResendVerificationCode()

    const resendButton = screen.getByRole("button", { name: "Send email again" })
    expect(resendButton).toHaveTextContent("Send email again")
  })

  it("redirects to sign-in when clerk is disabled", async () => {
    cleanup()
    document.title = "DAHLIA San Francisco Housing Portal"
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: false })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/sign-in")
    })
  })

  it("redirects to create account when email is missing", async () => {
    cleanup()
    document.title = "DAHLIA San Francisco Housing Portal"
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/create-account/code",
      state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/create-account")
    })
  })

  it("shows the sign-in enter code page", async () => {
    cleanup()
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    fireEvent.click(screen.getByRole("button", { name: t("createAccount.editEmail") }))
    expect(mockNavigate).toHaveBeenCalledWith("/sign-in", undefined)
    expect(
      screen.getByRole("link", { name: /how to sign in or find help/i }).getAttribute("href")
    ).toBe("https://www.sf.gov/sign-in-to-your-dahlia-account")
  })

  it("verifies a valid code for sign in", async () => {
    cleanup()
    // Fake timers stop React finishing its render after submit once the
    // handler awaits clearing the housing counselor session. This test
    // doesn't check the countdown, so real timers are fine here.
    jest.useRealTimers()
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    mockSignInResource.status = "complete"
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
    const user = userEvent.setup()
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/account")
    })
    expect(consumeAuthenticationToast()).toBe(AUTH_TOAST_TO_RENDER.SIGNED_IN)
    expect(mockSignInVerifyCode).toHaveBeenCalledWith({ code: "123456" })
    expect(mockSignInFinalize).toHaveBeenCalledTimes(1)
    expect(mockSignUpVerifyEmailCode).not.toHaveBeenCalled()
    expect(clearHousingCounselorSession).toHaveBeenCalled()
  })

  it("clears the housing counselor session on sign in even when the flag is off", async () => {
    cleanup()
    // See "verifies a valid code for sign in" for why real timers are needed.
    jest.useRealTimers()
    ;(useFeatureFlag as jest.Mock).mockImplementation((flagName: string) => ({
      flagsReady: true,
      unleashFlag: flagName !== UNLEASH_FLAG.HOUSING_COUNSELOR_ACCESS,
    }))
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    mockSignInResource.status = "complete"
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    const user = userEvent.setup()
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/account")
    })
    expect(consumeAuthenticationToast()).toBe(AUTH_TOAST_TO_RENDER.SIGNED_IN)
    expect(clearHousingCounselorSession).toHaveBeenCalled()
  })

  it("transfers from sign-in to create-an-account flow when account does not exist", async () => {
    cleanup()
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    mockSignInVerifyCode.mockResolvedValue({
      error: { errors: [{ code: "sign_up_if_missing_transfer" }] },
    })
    mockSignUpResource.status = "complete"
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    await waitFor(() => {
      expect(mockSignInVerifyCode).toHaveBeenCalledWith({ code: "123456" })
      expect(mockSignUpCreate).toHaveBeenCalledWith({
        transfer: true,
        locale: "en",
        unsafeMetadata: { locale: "en" },
      })
    })
    expect(mockSignUpFinalize).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith("/add-password", {
      state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
    })
  })

  it("transfers from sign-in to create-an-account flow using a non-English locale", async () => {
    cleanup()
    Object.defineProperty(window.location, "pathname", { value: "/es/sign-in/code" })
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/es/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    mockSignInVerifyCode.mockResolvedValue({
      error: { errors: [{ code: "sign_up_if_missing_transfer" }] },
    })
    mockSignUpResource.status = "complete"
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    await waitFor(() => {
      expect(mockSignInVerifyCode).toHaveBeenCalledWith({ code: "123456" })
      expect(mockSignUpCreate).toHaveBeenCalledWith({
        transfer: true,
        locale: "es",
        unsafeMetadata: { locale: "es" },
      })
    })
    expect(mockSignUpFinalize).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith("/es/add-password", {
      state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
    })
  })

  it("does not transfer to create account when sign-up is not ready", async () => {
    cleanup()
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    ;(useSignUp as jest.Mock).mockReturnValue({
      fetchStatus: "fetching",
      signUp: mockSignUpResource,
    })
    mockSignInVerifyCode.mockResolvedValue({
      error: { errors: [{ code: "sign_up_if_missing_transfer" }] },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    await waitFor(() => {
      expect(mockSignInVerifyCode).toHaveBeenCalledWith({ code: "123456" })
    })
    expect(mockSignUpCreate).not.toHaveBeenCalled()
    expect(mockSignUpFinalize).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it("shows an invalid code error when transfer to create account fails", async () => {
    cleanup()
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const createError = { errors: [{ code: "unexpected_failure" }] }
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    mockSignInVerifyCode.mockResolvedValue({
      error: { errors: [{ code: "sign_up_if_missing_transfer" }] },
    })
    mockSignUpCreate.mockResolvedValue({ error: createError })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    await waitFor(() => {
      expect(mockSignUpCreate).toHaveBeenCalledWith({
        transfer: true,
        locale: "en",
        unsafeMetadata: { locale: "en" },
      })
    })
    expect(mockSignUpFinalize).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledWith("Account creation error", createError)
    expect(mockNavigate).not.toHaveBeenCalledWith("/add-password", {
      state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
    })

    consoleError.mockRestore()
  })

  it("shows an invalid code error when transfer returns a non-complete status", async () => {
    cleanup()
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    mockSignInVerifyCode.mockResolvedValue({
      error: { errors: [{ code: "sign_up_if_missing_transfer" }] },
    })
    mockSignUpResource.status = "missing_requirements"
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    await waitFor(() => {
      expect(mockSignUpCreate).toHaveBeenCalledWith({
        transfer: true,
        locale: "en",
        unsafeMetadata: { locale: "en" },
      })
    })
    expect(mockSignUpFinalize).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledWith("Account creation error:", mockSignUpResource)
    expect(mockNavigate).not.toHaveBeenCalledWith("/add-password", {
      state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
    })

    consoleError.mockRestore()
  })

  it("redirects to the apply intro after sign in when a redirect url is present", async () => {
    cleanup()
    // See "verifies a valid code for sign in".
    jest.useRealTimers()
    const returnUrl = "/listings/a0W0P00000GlKfBUAV/apply-welcome/intro"
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.SIGN_IN,
        returnUrl,
      },
    })
    mockSignInResource.status = "complete"
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
    const user = userEvent.setup()
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(returnUrl)
    })
    expect(consumeAuthenticationToast()).toBe(AUTH_TOAST_TO_RENDER.SIGNED_IN)
    expect(mockSignInVerifyCode).toHaveBeenCalledWith({ code: "123456" })
    expect(mockSignInFinalize).toHaveBeenCalledTimes(1)
    expect(mockSignUpVerifyEmailCode).not.toHaveBeenCalled()
  })

  it("authenticates a housing counselor with Clerk after verifying the sign-in code", async () => {
    cleanup()
    // Fake timers stop React finishing its render after submit. This test
    // doesn't check the countdown, so real timers are fine here.
    jest.useRealTimers()
    ;(useAuth as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: false,
      getToken: mockTokenAvailableAfterSignIn(),
    })
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        housingCounselorToken: "jwt.token",
        flow: AUTH_FLOW.SIGN_IN,
      },
    })
    mockSignInResource.status = "complete"
    ;(authorizeHousingCounselor as jest.Mock).mockResolvedValue(undefined)
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
    const user = userEvent.setup()
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    // A full page load, so the profile is refetched with the new hc_session cookie
    await waitFor(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- asserting on a jest mock
      expect(window.location.assign).toHaveBeenCalledWith("/account?hcAccess=1")
    })
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(authorizeHousingCounselor).toHaveBeenCalledWith("jwt.token", "clerk-session-token")
    expect(mockSignInFinalize).toHaveBeenCalledTimes(1)
  })

  it("signs the housing counselor in and redirects with hcAccess=0 when access is denied", async () => {
    cleanup()
    // Fake timers stop React finishing its render after submit. This test
    // doesn't check the countdown, so real timers are fine here.
    jest.useRealTimers()
    ;(useAuth as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: false,
      getToken: mockTokenAvailableAfterSignIn(),
    })
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        housingCounselorToken: "jwt.token",
        flow: AUTH_FLOW.SIGN_IN,
      },
    })
    mockSignInResource.status = "complete"
    ;(authorizeHousingCounselor as jest.Mock).mockRejectedValue(new Error("forbidden"))
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    const user = userEvent.setup()
    await user.click(screen.getAllByRole("textbox")[0])
    await user.paste("123456")
    await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/account?hcAccess=0")
    })
    expect(authorizeHousingCounselor).toHaveBeenCalledWith("jwt.token", "clerk-session-token")
    expect(mockSignInFinalize).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      "a server error",
      Object.assign(new Error("Request failed with status code 500"), {
        response: { status: 500 },
      }),
    ],
    ["a network error", new Error("Network Error")],
  ])(
    "signs the housing counselor in to their own account when the delegate check fails with %s",
    async (_description: string, delegateCheckError: Error) => {
      cleanup()
      // Fake timers stop React finishing its render after submit. This test
      // doesn't check the countdown, so real timers are fine here.
      jest.useRealTimers()
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: false,
        getToken: mockTokenAvailableAfterSignIn(),
      })
      ;(useLocation as jest.Mock).mockReturnValue({
        pathname: "/sign-in/code",
        state: {
          verificationCodeEmailAddress: "test@example.com",
          housingCounselorToken: "jwt.token",
          flow: AUTH_FLOW.SIGN_IN,
        },
      })
      mockSignInResource.status = "complete"
      ;(authorizeHousingCounselor as jest.Mock).mockRejectedValue(delegateCheckError)
      await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

      const user = userEvent.setup()
      await user.click(screen.getAllByRole("textbox")[0])
      await user.paste("123456")
      await user.click(screen.getByRole("button", { name: t("createAccount.confirmCode") }))

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith("/account?hcAccess=0")
      })
      expect(authorizeHousingCounselor).toHaveBeenCalledWith("jwt.token", "clerk-session-token")
      expect(mockSignInFinalize).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId("error-message")?.textContent ?? "").not.toContain(
        t("createAccount.codeInvalid.p1")
      )
    }
  )

  it("does not sign in when the code is rejected", async () => {
    cleanup()
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    mockSignInVerifyCode.mockResolvedValue({
      error: { errors: [{ code: "form_code_incorrect" }] },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    await submitCode()
    await waitFor(() => {
      expect(mockSignInVerifyCode).toHaveBeenCalledWith({ code: "123456" })
    })
    expect(mockSignInFinalize).not.toHaveBeenCalled()
    expect(mockSignUpCreate).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it("shows the invalid code error and skips the delegate check when a housing counselor's code is rejected", async () => {
    cleanup()
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        housingCounselorToken: "jwt.token",
        flow: AUTH_FLOW.SIGN_IN,
      },
    })
    mockSignInVerifyCode.mockResolvedValue({
      error: { errors: [{ code: "form_code_incorrect" }] },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    await pasteAndConfirmCode()
    await waitFor(() => {
      expect(screen.getByTestId("error-message")).toHaveTextContent(
        t("createAccount.codeInvalid.p1")
      )
    })
    expect(mockSignInFinalize).not.toHaveBeenCalled()
    expect(authorizeHousingCounselor).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it("signs the housing counselor in to their own account when there is no session token after sign-in", async () => {
    cleanup()
    const bearerTokenSpy = jest.spyOn(authStatus, "bearerToken").mockReturnValue(undefined)
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        housingCounselorToken: "jwt.token",
        flow: AUTH_FLOW.SIGN_IN,
      },
    })
    mockSignInResource.status = "complete"
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    await submitCode()
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/account?hcAccess=0")
    })
    expect(mockSignInFinalize).toHaveBeenCalledTimes(1)
    expect(authorizeHousingCounselor).not.toHaveBeenCalled()

    bearerTokenSpy.mockRestore()
  })

  it("resends the code for sign in", async () => {
    cleanup()
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    expireResendVerificationCode()
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(mockSignInSendCode).toHaveBeenCalledTimes(1)
    expect(screen.getByText(t("createAccount.emailSent"))).not.toBeNull()
    expect(screen.getByText(t("createAccount.sendAgainIn", { smart_count: 30 }))).not.toBeNull()
    expect(screen.queryByRole("button", { name: t("createAccount.sendEmailAgain") })).toBeNull()
  })

  it("shows an expired code error for sign in and gets a new code", async () => {
    cleanup()
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
    mockSignInVerifyCode.mockResolvedValue({ error: expiredCodeError })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
    expireResendVerificationCode()

    await pasteAndConfirmCode()
    await expectExpiredCodeError()
    expect(screen.queryByText(t("createAccount.codeInvalid.p1"))).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: t("createAccount.getNewCode") }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(mockSignInSendCode).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId("error-message")).toBeNull()
    expect(screen.getByText(t("createAccount.emailSent"))).not.toBeNull()
    expect(screen.getByText(t("createAccount.sendAgainIn", { smart_count: 30 }))).not.toBeNull()
    consoleError.mockRestore()
  })

  it("disables get a new code during the resend countdown", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    mockSignUpVerifyEmailCode.mockResolvedValue({ error: expiredCodeError })

    await pasteAndConfirmCode()
    await expectExpiredCodeError()

    expect(screen.getByRole("button", { name: t("createAccount.getNewCode") })).toBeDisabled()
    expect(screen.getByText(t("createAccount.sendAgainIn", { smart_count: 30 }))).not.toBeNull()

    expireResendVerificationCode()
    expect(screen.getByRole("button", { name: t("createAccount.getNewCode") })).toBeEnabled()
    consoleError.mockRestore()
  })

  it("disables get a new code while a resend is pending", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    mockSignUpVerifyEmailCode.mockResolvedValue({ error: expiredCodeError })
    mockSignUpSendEmailCode.mockReturnValue(new Promise(() => {}))
    expireResendVerificationCode()

    await pasteAndConfirmCode()
    await expectExpiredCodeError()

    fireEvent.click(screen.getByRole("button", { name: t("createAccount.getNewCode") }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByRole("button", { name: t("createAccount.getNewCode") })).toBeDisabled()
    expect(mockSignUpSendEmailCode).toHaveBeenCalledTimes(1)
    consoleError.mockRestore()
  })

  it("shows an expired code error for create account", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    mockSignUpVerifyEmailCode.mockResolvedValue({ error: expiredCodeError })

    await pasteAndConfirmCode()
    await expectExpiredCodeError()
    expect(mockNavigate).not.toHaveBeenCalledWith("/add-password", expect.anything())
    consoleError.mockRestore()
  })

  it("redirects to sign-in when email is missing from the sign-in code page", async () => {
    cleanup()
    document.title = "DAHLIA San Francisco Housing Portal"
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { flow: AUTH_FLOW.SIGN_IN },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/sign-in")
    })
  })
  it("verifies a valid code for forgot password", async () => {
    cleanup()
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/forgot-password/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.FORGOT_PASSWORD,
      },
    })
    mockSignInResource.status = "needs_new_password"
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
    await submitCode()

    await waitFor(() => {
      expect(mockResetPasswordVerifyCode).toHaveBeenCalledWith({ code: "123456" })
    })
    expect(mockNavigate).toHaveBeenCalledWith("/reset-password", {
      state: { email: "test@example.com", flow: AUTH_FLOW.FORGOT_PASSWORD, code: "123456" },
    })
    expect(mockSignInFinalize).not.toHaveBeenCalled()
  })

  it("shows an error when the forgot password code is invalid", async () => {
    cleanup()
    jest.spyOn(console, "error").mockImplementation(() => {})
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/forgot-password/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.FORGOT_PASSWORD,
      },
    })
    mockResetPasswordVerifyCode.mockResolvedValue({ error: new Error("bad code") })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
    await submitCode()

    await act(async () => {
      await Promise.resolve()
    })

    expect(mockResetPasswordVerifyCode).toHaveBeenCalledWith({ code: "123456" })
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("shows an expired code error for forgot password", async () => {
    cleanup()
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/forgot-password/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.FORGOT_PASSWORD,
      },
    })
    mockResetPasswordVerifyCode.mockResolvedValue({ error: expiredCodeError })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    await pasteAndConfirmCode()
    await expectExpiredCodeError()
    expect(mockNavigate).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it("resend forgot password code", async () => {
    cleanup()
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/forgot-password/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.FORGOT_PASSWORD,
      },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    expireResendVerificationCode()
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(mockResetPasswordSendCode).toHaveBeenCalledTimes(1)
  })
  it("resends the forgot password code even if email address is missing", async () => {
    cleanup()
    mockSignInResource.emailAddress = ""
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/forgot-password/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.FORGOT_PASSWORD,
      },
    })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    expireResendVerificationCode()
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(mockResetPasswordSendCode).toHaveBeenCalledTimes(1)
  })

  it("does not resend the forgot password code if there is a request error", async () => {
    cleanup()
    jest.spyOn(console, "error").mockImplementation(() => {})
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/forgot-password/code",
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.FORGOT_PASSWORD,
      },
    })
    mockResetPasswordSendCode.mockResolvedValue({ error: new Error("resend failed") })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const digits = screen.getAllByRole("textbox")
    await user.click(digits[0])
    await user.paste("123456")

    expireResendVerificationCode()
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(mockResetPasswordSendCode).toHaveBeenCalledTimes(1)
    // A failed resend leaves the current code in place
    expect(digits.map((digit) => (digit as HTMLInputElement).value).join("")).toBe("123456")
  })

  it("does not redirect a logged-out user who has email from an in-progress flow", () => {
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(
      screen.getByRole("heading", { name: t("createAccount.checkEmail"), level: 1 })
    ).not.toBeNull()
  })

  it("does not redirect after auth transitions from signed-out to signed-in during verification", async () => {
    cleanup()
    let clerkSignedIn = false
    ;(useAuth as jest.Mock).mockImplementation(() => ({
      isLoaded: true,
      isSignedIn: clerkSignedIn,
      getToken: jest.fn().mockResolvedValue("clerk-session-token"),
    }))
    setupUserContext({ loggedIn: false })
    ;(useLocation as jest.Mock).mockReturnValue({
      pathname: "/sign-in/code",
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })

    const renderResult = await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
    expect(mockNavigate).not.toHaveBeenCalled()

    clerkSignedIn = true
    setupUserContext({ loggedIn: true })
    await act(async () => {
      renderResult.rerender(<EnterVerificationCode assetPaths={{}} />)
      await Promise.resolve()
    })

    expect(mockNavigate).not.toHaveBeenCalledWith("/account", {
      state: { flow: AUTH_FLOW.SIGN_IN },
    })
    expect(mockNavigate).not.toHaveBeenCalledWith("/add-profile", {
      state: { flow: AUTH_FLOW.SIGN_IN },
    })
  })

  it("redirects to add-profile when the user is signed in without a profile", async () => {
    cleanup()
    document.title = "DAHLIA San Francisco Housing Portal"
    setupUserContext({ loggedIn: true, hasProfile: false })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/add-profile", {
        state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
      })
    })
  })

  it("redirects to account when the user has already set up their profile", async () => {
    cleanup()
    document.title = "DAHLIA San Francisco Housing Portal"
    setupUserContext({ loggedIn: true })
    await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/account", {
        state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
      })
    })
  })
  it("verifies the update email code and swaps the primary email", async () => {
    const user = mockUpdateEmailUser()
    await renderUpdateEmailFlow(user)
    await submitCode()

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(expect.any(String), {
        state: { emailChanged: true },
      })
    })
    expect(user.previous.destroy).toHaveBeenCalled()
  })

  it("returns to the update email form when the pending email is not found", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const user = { ...mockUpdateEmailUser(), emailAddresses: [] }
    await renderUpdateEmailFlow(user)
    await submitCode()

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(getMyAccountSettingsPath(), {
        state: { emailChangeFailed: true },
      })
    })
    expect(user.update).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it("does not update the email when the code is not verified", async () => {
    const user = mockUpdateEmailUser({
      attemptVerification: jest.fn().mockResolvedValue({ verification: { status: "unverified" } }),
    })
    await renderUpdateEmailFlow(user)
    await submitCode()
    await act(async () => {
      await Promise.resolve()
    })

    expect(user.update).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("does not update the email when verification throws", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const attemptVerification = jest.fn().mockRejectedValue(new Error("bad code"))
    const user = mockUpdateEmailUser({ attemptVerification })
    await renderUpdateEmailFlow(user)
    await submitCode()

    await waitFor(() => {
      expect(attemptVerification).toHaveBeenCalledWith({ code: "123456" })
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(user.update).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it("shows an expired code error for update login email", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const user = mockUpdateEmailUser({
      attemptVerification: jest.fn().mockRejectedValue(expiredCodeError),
    })
    await renderUpdateEmailFlow(user)

    await pasteAndConfirmCode()
    await expectExpiredCodeError()
    expect(user.update).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it("resends the update email code", async () => {
    await renderUpdateEmailFlow(mockUpdateEmailUser())
    expireResendVerificationCode()
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: t("createAccount.sendEmailAgain") })).toBeNull()
    })
  })

  it("does not resend the update email code when there is no user", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {})
    await renderUpdateEmailFlow(null)
    expireResendVerificationCode()
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))

    await waitFor(() => {
      expect(console.error).toHaveBeenCalledWith(
        "Resend update email code error: address not found"
      )
    })
  })

  it("does not resend the update email code when sending fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {})
    await renderUpdateEmailFlow(
      mockUpdateEmailUser({
        prepareVerification: jest.fn().mockRejectedValue(new Error("resend failed")),
      })
    )
    expireResendVerificationCode()
    fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))

    await waitFor(() => {
      expect(console.error).toHaveBeenCalledWith(
        "Resend update email code error:",
        expect.any(Error)
      )
    })
  })
  it("still navigates when removing the previous email fails", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const user = mockUpdateEmailUser()
    user.previous.destroy.mockRejectedValue(new Error("destroy failed"))
    await renderUpdateEmailFlow(user)
    await submitCode()

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(expect.any(String), {
        state: { emailChanged: true },
      })
    })
    expect(user.update).toHaveBeenCalledWith({ primaryEmailAddressId: "new" })
    expect(consoleError).toHaveBeenCalledWith(
      "Update email: failed to remove previous primary email address",
      expect.any(Error)
    )

    consoleError.mockRestore()
  })
  it("does not change the login email when the Salesforce update fails", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    ;(updateEmail as jest.Mock).mockRejectedValue(new Error("salesforce down"))
    const verified = {
      id: "new",
      verification: { status: "verified" },
      destroy: jest.fn().mockRejectedValue(new Error("destroy failed")),
    }
    const user = mockUpdateEmailUser({ attemptVerification: jest.fn().mockResolvedValue(verified) })
    await renderUpdateEmailFlow(user)
    await submitCode()

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(getMyAccountSettingsPath(), {
        state: { emailChangeFailed: true },
      })
    })
    expect(user.update).not.toHaveBeenCalled()
    expect(verified.destroy).toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledWith(
      "Update email: failed to remove unused address",
      expect.any(Error)
    )
    consoleError.mockRestore()
  })
  it("rolls Salesforce back when the Clerk update fails", async () => {
    ;(updateEmail as jest.Mock)
      .mockResolvedValueOnce({ email: "new@example.com" } as User)
      .mockRejectedValueOnce(new Error("salesforce down"))
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const verified = {
      id: "new",
      verification: { status: "verified" },
      destroy: jest.fn().mockRejectedValue(new Error("destroy failed")),
    }
    const user = mockUpdateEmailUser({ attemptVerification: jest.fn().mockResolvedValue(verified) })
    user.update.mockRejectedValue(new Error("clerk down"))
    await renderUpdateEmailFlow(user)
    await submitCode()

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(getMyAccountSettingsPath(), {
        state: { emailChangeFailed: true },
      })
    })
    expect(updateEmail).toHaveBeenCalledTimes(2)
    expect(updateEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ email: mockProfileStub.email }),
      expect.anything()
    )
    expect(verified.destroy).toHaveBeenCalled()
    expect(user.previous.destroy).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledWith(
      "Update email: Salesforce rollback failed",
      expect.any(Error)
    )
    expect(consoleError).toHaveBeenCalledWith(
      "Update email: failed to remove unused address",
      expect.any(Error)
    )
    consoleError.mockRestore()
  })
  describe("reverification flow", () => {
    let mockStartVerification: jest.Mock
    let mockPrepareFirstFactor: jest.Mock
    let mockAttemptFirstFactor: jest.Mock

    const renderReverificationFlow = async (returnToAuthFlow?: REVERIFICATION_FLOW) => {
      cleanup()
      setupUserContext({ loggedIn: true })
      ;(useLocation as jest.Mock).mockReturnValue({
        pathname: "/reverification/code",
        state: {
          verificationCodeEmailAddress: "test@example.com",
          flow: AUTH_FLOW.REVERIFICATION,
          returnToAuthFlow,
        },
      })
      ;(useUser as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        user: mockUpdateEmailUser(),
      })
      await renderAndLoadAsync(<EnterVerificationCode assetPaths={{}} />)
    }

    beforeEach(() => {
      mockAttemptFirstFactor = jest.fn().mockResolvedValue(undefined)
      mockPrepareFirstFactor = jest.fn().mockResolvedValue(undefined)
      mockStartVerification = jest.fn().mockResolvedValue({
        supportedFirstFactors: [{ strategy: "email_code", emailAddressId: "old" }],
      })
      ;(useSession as jest.Mock).mockReturnValue({
        session: {
          startVerification: mockStartVerification,
          prepareFirstFactorVerification: mockPrepareFirstFactor,
          attemptFirstFactorVerification: mockAttemptFirstFactor,
        },
      })
    })

    it("verifies the code and continues to the add password page", async () => {
      await renderReverificationFlow(REVERIFICATION_FLOW.ADD_PASSWORD)
      await submitCode()

      await waitFor(() => {
        expect(mockAttemptFirstFactor).toHaveBeenCalledWith({
          strategy: "email_code",
          code: "123456",
        })
      })
      expect(mockNavigate).toHaveBeenCalledWith(getAddPasswordPath(), {
        replace: true,
        state: { accountSettingsFlow: true },
      })
    })

    it("continues to the update email page for the login email flow", async () => {
      await renderReverificationFlow(REVERIFICATION_FLOW.UPDATE_EMAIL)
      await submitCode()

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(getUpdateEmailPath(), {
          replace: true,
          state: { flow: AUTH_FLOW.UPDATE_EMAIL },
        })
      })
    })

    it("returns to settings when the return flow is missing", async () => {
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
      await renderReverificationFlow(undefined)
      await submitCode()

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(getMyAccountSettingsPath())
      })
      expect(mockAttemptFirstFactor).not.toHaveBeenCalled()
      expect(consoleError).toHaveBeenCalledWith("Reverification: missing required data")

      consoleError.mockRestore()
    })

    it("shows an error when the code is rejected", async () => {
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
      mockAttemptFirstFactor.mockRejectedValue(new Error("bad code"))
      await renderReverificationFlow(REVERIFICATION_FLOW.ADD_PASSWORD)
      await submitCode()

      await waitFor(() => {
        expect(mockAttemptFirstFactor).toHaveBeenCalled()
      })
      expect(mockNavigate).not.toHaveBeenCalled()

      consoleError.mockRestore()
    })

    it("resends the code", async () => {
      await renderReverificationFlow(REVERIFICATION_FLOW.ADD_PASSWORD)
      expireResendVerificationCode()
      fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))

      await waitFor(() => {
        expect(mockPrepareFirstFactor).toHaveBeenCalledWith({
          strategy: "email_code",
          emailAddressId: "old",
        })
      })
    })

    it("does not resend when the email code factor is unavailable", async () => {
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
      mockStartVerification.mockResolvedValue({ supportedFirstFactors: [] })
      await renderReverificationFlow(REVERIFICATION_FLOW.ADD_PASSWORD)
      expireResendVerificationCode()
      fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))

      await waitFor(() => {
        expect(consoleError).toHaveBeenCalledWith(
          "Resend reverification code error: email code factor not available"
        )
      })
      expect(mockPrepareFirstFactor).not.toHaveBeenCalled()

      consoleError.mockRestore()
    })

    it("does not resend when sending fails", async () => {
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
      mockPrepareFirstFactor.mockRejectedValue(new Error("resend failed"))
      await renderReverificationFlow(REVERIFICATION_FLOW.ADD_PASSWORD)
      expireResendVerificationCode()
      fireEvent.click(screen.getByRole("button", { name: t("createAccount.sendEmailAgain") }))

      await waitFor(() => {
        expect(consoleError).toHaveBeenCalledWith(
          "Resend reverification code error:",
          expect.any(Error)
        )
      })

      consoleError.mockRestore()
    })

    it("does not run if user is not logged in", async () => {
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
      ;(useSession as jest.Mock).mockReturnValue({ session: null })
      await renderReverificationFlow(REVERIFICATION_FLOW.ADD_PASSWORD)
      await submitCode()

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(getMyAccountSettingsPath())
      })
      expect(mockAttemptFirstFactor).not.toHaveBeenCalled()

      consoleError.mockRestore()
    })
  })
  it("disables the confirm button while the email update is in progress", async () => {
    ;(updateEmail as jest.Mock).mockReturnValue(new Promise(() => {}))
    await renderUpdateEmailFlow(mockUpdateEmailUser())
    await submitCode()

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /confirm code/i })).toBeDisabled()
    })
  })
})
