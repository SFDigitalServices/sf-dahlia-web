/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { useClerk, useSignIn } from "@clerk/react"
import { act, screen, waitFor, within, cleanup } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { MemoryRouter, useLocation, useNavigate } from "react-router"
import SignIn from "../../pages/sign-in"
import {
  renderAndLoadAsync,
  mockWindowLocation,
  restoreWindowLocation,
} from "../__util__/renderUtils"
import { setupUserContext } from "../__util__/accountUtils"
import { AUTH_FLOW, UNLEASH_FLAG } from "../../modules/constants"
import {
  authorizeHousingCounselor,
  clearHousingCounselorSession,
  getProfile,
} from "../../api/authApiService"
import {
  AUTH_TOAST_TO_RENDER,
  consumeAuthenticationToast,
} from "../../authentication/authenticationUtils"
import { useFeatureFlag } from "../../hooks/useFeatureFlag"
import { useAuthSession } from "../../authentication/session/AuthSessionProvider"

jest.mock("../../hooks/useFeatureFlag", () => ({
  useFeatureFlag: jest.fn(() => ({
    flagsReady: true,
    unleashFlag: true,
  })),
}))

jest.mock("../../authentication/session/AuthSessionProvider", () => ({
  ...jest.requireActual("../../authentication/session/AuthSessionProvider"),
  useAuthSession: jest.fn(),
}))

jest.mock("@clerk/react", () => {
  const Clerk = jest.requireActual("@clerk/react")
  return {
    ...Clerk,
    ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
    useSignIn: jest.fn(),
    useClerk: jest.fn(),
    useAuth: jest.fn(() => ({
      isLoaded: true,
      isSignedIn: false,
      getToken: jest.fn().mockResolvedValue("clerk-session-token"),
      signOut: jest.fn(),
    })),
  }
})

jest.mock("../../api/authApiService", () => ({
  ...jest.requireActual("../../api/authApiService"),
  authorizeHousingCounselor: jest.fn(),
  clearHousingCounselorSession: jest.fn(),
  getProfile: jest.fn(),
}))

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useNavigate: jest.fn(),
}))

const mockLastAuthenticationStrategy = (strategy: string | null) => {
  ;(useClerk as jest.Mock).mockReturnValue({ client: { lastAuthenticationStrategy: strategy } })
}

const switchToVerificationCodeView = async () => {
  const user = userEvent.setup()
  await user.click(screen.getByRole("button", { name: /get a one-time code to sign in/i }))
  return user
}

const LocationProbe = () => {
  const { search, state } = useLocation()
  return <output data-testid="location">{JSON.stringify({ search, state })}</output>
}

const submitCredentials = async (password = "abcd1234") => {
  const user = userEvent.setup()
  const emailGroup = screen.getByRole("group", { name: /email/i })
  await user.type(within(emailGroup).getByRole("textbox"), "test@test.com")
  await user.type(screen.getByLabelText(/^password$/i), password)
  await user.click(screen.getByRole("button", { name: "Sign in to DAHLIA" }))
}

describe("<SignInFlow />", () => {
  let originalLocation: Location
  let mockSignInCreate: jest.Mock
  let mockSendCode: jest.Mock
  let mockFinalize: jest.Mock
  let mockNavigate: jest.Mock
  let mockSignOut: jest.Mock
  let mockSignInResource: {
    status: string
    create: jest.Mock
    emailCode: { sendCode: jest.Mock }
    finalize: jest.Mock
  }

  beforeEach(() => {
    document.documentElement.lang = "en"
    originalLocation = mockWindowLocation()
    setupUserContext({ loggedIn: false })
    mockNavigate = jest.fn()
    ;(clearHousingCounselorSession as jest.Mock).mockReset().mockResolvedValue(undefined)
    mockSignOut = jest.fn()
    mockSignInCreate = jest.fn().mockResolvedValue({ error: null })
    mockSendCode = jest.fn().mockResolvedValue({ error: null })
    mockFinalize = jest.fn().mockResolvedValue({ error: null })
    mockSignInResource = {
      status: "complete",
      create: mockSignInCreate,
      emailCode: { sendCode: mockSendCode },
      finalize: mockFinalize,
    }
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    ;(useAuthSession as jest.Mock).mockReturnValue({
      status: { kind: "signedOut" },
      getCredentials: jest.fn().mockResolvedValue({}),
      signOut: mockSignOut,
    })
    ;(useAuthSession as jest.Mock).mockReturnValue({
      status: { kind: "signedOut" },
      getCredentials: jest.fn().mockResolvedValue({
        kind: "bearerToken",
        token: "clerk-session-token",
      }),
      signOut: mockSignOut,
    })
    ;(useSignIn as jest.Mock).mockReturnValue({
      fetchStatus: "idle",
      signIn: mockSignInResource,
    })
    mockLastAuthenticationStrategy(null)
    ;(useFeatureFlag as jest.Mock).mockImplementation(() => ({
      flagsReady: true,
      unleashFlag: true,
    }))
  })

  afterEach(() => {
    restoreWindowLocation(originalLocation)
    window.sessionStorage.clear()
    cleanup()
  })

  it("shows the password sign in flow by default", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    expect(screen.getByRole("heading", { name: /^sign in$/i, level: 1 })).not.toBeNull()
    expect(screen.getByRole("group", { name: /email/i })).not.toBeNull()
    expect(screen.getByRole("group", { name: /^password$/i })).not.toBeNull()
    expect(screen.getByRole("link", { name: /forgot password/i })).not.toBeNull()
    expect(screen.getByRole("button", { name: "Sign in to DAHLIA" })).not.toBeNull()
    expect(screen.getByRole("button", { name: /get a one-time code to sign in/i })).not.toBeNull()
    expect(screen.getByText(/one-time codes make signing in easier/i)).not.toBeNull()
    expect(screen.getByRole("heading", { name: /don't have an account\?/i })).not.toBeNull()
    expect(screen.getByText(/save your progress, apply faster next time/i)).not.toBeNull()

    const createAccountLink = screen.getByRole("link", { name: "Create account with DAHLIA" })
    expect(createAccountLink.getAttribute("href")).toBe("/create-account")

    expect(screen.getByRole("heading", { name: /get help/i })).not.toBeNull()
    expect(
      screen.getByRole("link", { name: /how to sign in or find help/i }).getAttribute("href")
    ).toBe("https://www.sf.gov/sign-in-to-your-dahlia-account")
  })

  // Given I'm on the sign-in page (password form)
  // When a screen reader focuses the "Sign in" button
  // Then it announces "Sign in to DAHLIA", and sighted users still see "Sign in"
  it("gives the Sign in button a descriptive accessible name", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    const signInButton = screen.getByRole("button", { name: "Sign in to DAHLIA" })
    expect(signInButton).toHaveTextContent("Sign in")
  })

  // Given I'm on the sign-in page
  // When a screen reader focuses the "Create account" link
  // Then it announces "Create account with DAHLIA", and sighted users still see "Create account"
  it("gives the Create account link a descriptive accessible name", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    const createAccountLink = screen.getByRole("link", { name: "Create account with DAHLIA" })
    expect(createAccountLink).toHaveTextContent("Create account")
  })

  // Given I'm on the sign-in page and switch to signing in with a code
  // When a screen reader focuses the "Get a code" button
  // Then it announces "Get a code to sign in to DAHLIA", and sighted users still see "Get a code"
  it("gives the Get a code button a descriptive accessible name", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    await switchToVerificationCodeView()

    const getCodeButton = screen.getByRole("button", { name: "Get a code to sign in to DAHLIA" })
    expect(getCodeButton).toHaveTextContent("Get a code")
  })

  it("shows the required logins message when the flag is on", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    expect(screen.getByText(/you need to sign in to apply on DAHLIA/i)).not.toBeNull()
    expect(
      screen
        .getByRole("link", { name: /get help creating an account or signing in/i })
        .getAttribute("href")
    ).toBe("https://www.sf.gov/get-help-with-your-dahlia-account")
  })

  it("hides the required logins message when the flag is off", async () => {
    ;(useFeatureFlag as jest.Mock).mockImplementation((flagName: string) => ({
      flagsReady: true,
      unleashFlag: flagName !== UNLEASH_FLAG.REQUIRED_LOGINS_MESSAGE,
    }))

    await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    expect(screen.queryByText(/you need to sign in to apply on DAHLIA/i)).toBeNull()
    expect(
      screen.queryByRole("link", { name: /get help creating an account or signing in/i })
    ).toBeNull()
  })

  describe("arriving from Apply Online", () => {
    const applyEntry = [{ pathname: "/sign-in", state: { returnUrl: "/listings/test/apply" } }]

    // Given the required-login flag is on and I am signed out
    // When I arrive at sign-in from "Apply Online"
    // Then I can sign in or create an account, but not continue as a guest
    it("hides 'Continue without signing in' when the required logins flag is on", async () => {
      await renderAndLoadAsync(<SignIn assetPaths={{}} />, undefined, applyEntry)

      expect(screen.queryByRole("link", { name: /continue without signing in/i })).toBeNull()
      expect(screen.getByRole("link", { name: "Create account with DAHLIA" })).not.toBeNull()
    })

    // Given the required-login flag is off, the required-logins message flag is on,
    //   and I am signed out
    // When I arrive at sign-in from "Apply Online"
    // Then the message is shown and "Continue without signing in" takes me back to the application
    it("shows 'Continue without signing in' when the required logins flag is off", async () => {
      ;(useFeatureFlag as jest.Mock).mockImplementation((flagName: string) => ({
        flagsReady: true,
        unleashFlag: flagName !== UNLEASH_FLAG.REQUIRED_LOGINS,
      }))

      await renderAndLoadAsync(<SignIn assetPaths={{}} />, undefined, applyEntry)

      expect(screen.getByText(/you need to sign in to apply on DAHLIA/i)).not.toBeNull()
      expect(
        screen.getByRole("link", { name: /continue without signing in/i }).getAttribute("href")
      ).toBe("/listings/test/apply")
    })

    // Given the required-login flag is on, the required-logins message flag is off,
    //   and I am signed out
    // When I arrive at sign-in from "Apply Online"
    // Then neither the message nor "Continue without signing in" is shown
    it("hides 'Continue without signing in' independently of the required logins message flag", async () => {
      ;(useFeatureFlag as jest.Mock).mockImplementation((flagName: string) => ({
        flagsReady: true,
        unleashFlag: flagName !== UNLEASH_FLAG.REQUIRED_LOGINS_MESSAGE,
      }))

      await renderAndLoadAsync(<SignIn assetPaths={{}} />, undefined, applyEntry)

      expect(screen.queryByText(/you need to sign in to apply on DAHLIA/i)).toBeNull()
      expect(screen.queryByRole("link", { name: /continue without signing in/i })).toBeNull()
    })
  })

  it("does not show the must-sign-in info alert without a delegate link", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    expect(screen.queryByText("You must sign in to continue")).toBeNull()
  })

  it("shows a loading state until Clerk loads", async () => {
    ;(useSignIn as jest.Mock).mockReturnValue({
      fetchStatus: "fetching",
      signIn: null,
    })

    const { container } = await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    expect(container.querySelector("[aria-busy='true']")).not.toBeNull()
    expect(screen.queryByLabelText(/^password$/i)).toBeNull()
    expect(screen.queryByRole("button", { name: "Get a code to sign in to DAHLIA" })).toBeNull()
    expect(screen.queryByRole("group", { name: /email/i })).toBeNull()
  })

  it("shows the code sign in flow by default when the last strategy used was a code", async () => {
    mockLastAuthenticationStrategy("email_code")

    await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    expect(
      screen.getByText(/enter your email address and we'll send you a code to sign in/i)
    ).not.toBeNull()
    expect(screen.getByRole("button", { name: "Get a code to sign in to DAHLIA" })).not.toBeNull()
    expect(screen.queryByLabelText(/^password$/i)).toBeNull()
  })

  it("shows the password sign in flow when the last strategy used was a password", async () => {
    mockLastAuthenticationStrategy("password")

    await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    expect(screen.getByRole("group", { name: /^password$/i })).not.toBeNull()
    expect(screen.queryByRole("button", { name: "Get a code to sign in to DAHLIA" })).toBeNull()
  })

  it("keeps a '+' in the email carried over to the forgot password link", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    const user = userEvent.setup()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    await user.type(within(emailGroup).getByRole("textbox"), "first+last@test.com")

    const href = screen.getByRole("link", { name: /forgot password/i }).getAttribute("href")
    expect(href).toBe("/forgot-password?email=first%2Blast%40test.com")
    expect(new URL(href, "http://localhost").searchParams.get("email")).toBe("first+last@test.com")
  })

  it("switches to the code sign in flow", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    await switchToVerificationCodeView()

    expect(
      screen.getByText(/enter your email address and we'll send you a code to sign in/i)
    ).not.toBeNull()
    expect(screen.getByRole("button", { name: "Get a code to sign in to DAHLIA" })).not.toBeNull()
    expect(screen.getByRole("button", { name: /sign in with a password instead/i })).not.toBeNull()
    expect(screen.queryByLabelText(/^password$/i)).toBeNull()
  })

  it("returns to the password flow from the code sign in flow", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    const user = await switchToVerificationCodeView()
    await user.click(screen.getByRole("button", { name: /sign in with a password instead/i }))

    expect(screen.getByRole("group", { name: /^password$/i })).not.toBeNull()
    expect(screen.getByRole("button", { name: "Sign in to DAHLIA" })).not.toBeNull()
    expect(screen.queryByRole("button", { name: "Get a code to sign in to DAHLIA" })).toBeNull()
  })

  it("clears the code error when switching to password and shows subsequent credential errors", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const router = jest.requireActual<typeof import("react-router")>("react-router")
    ;(useNavigate as jest.Mock).mockImplementation(router.useNavigate)
    mockSignInCreate.mockResolvedValue({ error: new Error("Incorrect password") })
    const state = { redirectUrl: "/listings/for-rent" }

    await renderAndLoadAsync(
      <>
        <SignIn assetPaths={{}} />
        <LocationProbe />
      </>,
      undefined,
      [{ pathname: "/sign-in", search: "?err=code&t=invite-token&other=keep", state }]
    )
    expect(screen.getByRole("alert")).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole("button", { name: /sign in with a password instead/i }))

    expect(screen.queryByRole("alert")).toBeNull()
    expect(JSON.parse(screen.getByTestId("location").textContent ?? "{}")).toEqual({
      search: "?t=invite-token&other=keep",
      state,
    })

    await submitCredentials("wrongPass1")

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/email or password is incorrect/i)
    })
    expect(
      within(screen.getByRole("alert")).getByRole("link", { name: /reset your password/i })
    ).toBeInTheDocument()
    consoleError.mockRestore()
  })

  it("navigates to the sign-in code page when requesting a code", async () => {
    mockSignInResource.status = "needs_first_factor"
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    const user = await switchToVerificationCodeView()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    await user.type(within(emailGroup).getByRole("textbox"), "test@test.com")
    await user.click(screen.getByRole("button", { name: "Get a code to sign in to DAHLIA" }))

    await waitFor(() => {
      expect(mockSignInCreate).toHaveBeenCalledWith({
        identifier: "test@test.com",
        signUpIfMissing: true,
      })
    })
    expect(mockSendCode).toHaveBeenCalledWith()
    expect(mockNavigate).toHaveBeenCalledWith("/sign-in/code", {
      state: {
        verificationCodeEmailAddress: "test@test.com",
        housingCounselorToken: null,
        flow: AUTH_FLOW.SIGN_IN,
      },
    })
  })

  it("sets err=code in the current URL when requesting a code fails", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    mockSendCode.mockResolvedValue({ error: new Error("Unable to send code") })
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    const user = await switchToVerificationCodeView()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    await user.type(within(emailGroup).getByRole("textbox"), "test@test.com")
    await user.click(screen.getByRole("button", { name: "Get a code to sign in to DAHLIA" }))

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        { search: "?err=code" },
        { replace: true, state: null }
      )
    })
    expect(mockNavigate).not.toHaveBeenCalledWith("/sign-in/code", expect.anything())
    expect(consoleError).toHaveBeenCalledWith("Sign in send code error:", expect.any(Error))
    consoleError.mockRestore()
  })

  it("keeps the code error alert visible when requesting another code fails", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    mockSendCode.mockResolvedValue({ error: new Error("Unable to send code") })
    mockLastAuthenticationStrategy("email_code")

    await renderAndLoadAsync(<SignIn assetPaths={{}} />, undefined, ["/sign-in?err=code"])
    const user = userEvent.setup()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    await user.type(within(emailGroup).getByRole("textbox"), "test@test.com")
    await user.click(screen.getByRole("button", { name: "Get a code to sign in to DAHLIA" }))

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        { search: "?err=code" },
        { replace: true, state: null }
      )
    })
    expect(screen.getByRole("alert")).toBeInTheDocument()
    consoleError.mockRestore()
  })

  it("redirects to the account overview when already signed in", async () => {
    ;(useAuthSession as jest.Mock).mockReturnValue({
      status: { kind: "signedIn" },
      getCredentials: jest
        .fn()
        .mockResolvedValue({ kind: "bearerToken", token: "clerk-session-token" }),
      signOut: mockSignOut,
    })

    await renderAndLoadAsync(<SignIn assetPaths={{}} />)

    expect(screen.queryByRole("heading", { name: /^sign in$/i, level: 1 })).toBeNull()
  })

  it("signs in and redirects to the account overview on success", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    await submitCredentials()

    await waitFor(() => {
      expect(mockSignInCreate).toHaveBeenCalledWith({
        identifier: "test@test.com",
        password: "abcd1234",
      })
    })
    expect(mockFinalize).toHaveBeenCalled()
    expect(clearHousingCounselorSession).toHaveBeenCalled()
    expect(mockNavigate).toHaveBeenCalledWith("/account")
    expect(consumeAuthenticationToast()).toBe(AUTH_TOAST_TO_RENDER.SIGNED_IN)
  })

  it("clears the housing counselor session on sign in even when the flag is off", async () => {
    ;(useFeatureFlag as jest.Mock).mockImplementation((flagName: string) => ({
      flagsReady: true,
      unleashFlag: flagName !== UNLEASH_FLAG.HOUSING_COUNSELOR_ACCESS,
    }))

    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    await submitCredentials()

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/account")
    })
    expect(clearHousingCounselorSession).toHaveBeenCalled()
    expect(consumeAuthenticationToast()).toBe(AUTH_TOAST_TO_RENDER.SIGNED_IN)
  })

  it("does not queue a toast when session activation fails", async () => {
    mockFinalize.mockResolvedValue({ error: new Error("Unable to finalize session") })

    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    await submitCredentials()

    await waitFor(() => {
      expect(mockSignInCreate).toHaveBeenCalledWith({
        identifier: "test@test.com",
        password: "abcd1234",
      })
    })
    expect(mockFinalize).toHaveBeenCalled()
    expect(clearHousingCounselorSession).toHaveBeenCalled()
    expect(mockNavigate).toHaveBeenCalledWith("/account")
    expect(consumeAuthenticationToast()).toBeNull()
  })

  it("shows one alert and logs the details when sign in fails", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const clerkError = { errors: [{ code: "form_password_incorrect" }] }
    mockSignInCreate.mockResolvedValue({ error: clerkError })

    await renderAndLoadAsync(<SignIn assetPaths={{}} />)
    await submitCredentials("wrongPass1")

    await waitFor(() => {
      expect(screen.getAllByText(/email or password is incorrect/i)).toHaveLength(1)
    })
    expect(consoleError).toHaveBeenCalledWith("Sign in error:", clerkError)
    expect(mockFinalize).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it("shows the get-code error alert when err=code", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />, undefined, ["/sign-in?err=code"])

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent(/something went wrong\. try again or check back later\./i)
    expect(alert).toHaveTextContent(/you can also email sfhousinginfo@sfgov\.org for help\./i)
  })

  it("does not show an error alert when the URL err parameter is empty", async () => {
    await renderAndLoadAsync(<SignIn assetPaths={{}} />, undefined, ["/sign-in?err="])

    expect(screen.queryByRole("alert")).toBeNull()
  })

  describe("housing counselor access", () => {
    beforeEach(() => {
      window.location.search = "?t=jwt.token"
      ;(authorizeHousingCounselor as jest.Mock).mockResolvedValue(undefined)
      ;(getProfile as jest.Mock).mockResolvedValue({ email: "test@test.com" })
    })

    it("shows the must-sign-in info alert for a delegate link", async () => {
      await renderAndLoadAsync(<SignIn assetPaths={{}} />)

      expect(screen.getByText("You must sign in to continue")).not.toBeNull()
    })

    it("hides the must-sign-in info alert when the housing counselor flag is off", async () => {
      ;(useFeatureFlag as jest.Mock).mockImplementation((flag: string) => ({
        flagsReady: true,
        unleashFlag: flag !== UNLEASH_FLAG.HOUSING_COUNSELOR_ACCESS,
      }))

      await renderAndLoadAsync(<SignIn assetPaths={{}} />)

      expect(screen.queryByText("You must sign in to continue")).toBeNull()
    })

    it("authenticates with Clerk after a successful sign in", async () => {
      await renderAndLoadAsync(<SignIn assetPaths={{}} />)
      await submitCredentials()

      await waitFor(() => {
        expect(authorizeHousingCounselor).toHaveBeenCalledWith("jwt.token", "clerk-session-token")
      })
      expect(mockFinalize).toHaveBeenCalled()
      // A full page load, so the profile is refetched with the new hc_session cookie
      expect(window.location.assign).toHaveBeenCalledWith("/account?hcAccess=1")
      expect(mockNavigate).not.toHaveBeenCalledWith("/account")
    })

    // Access denial keeps the user signed in and redirects with ?hcAccess=0, rather than
    // signing them out (see the commented-out `signOut()` call in SignInFlow.tsx).
    it("signs the user in and redirects with hcAccess=0 when access is denied", async () => {
      ;(authorizeHousingCounselor as jest.Mock).mockRejectedValue(new Error("forbidden"))

      await renderAndLoadAsync(<SignIn assetPaths={{}} />)
      await submitCredentials()

      await waitFor(() => {
        expect(authorizeHousingCounselor).toHaveBeenCalledWith("jwt.token", "clerk-session-token")
      })
      expect(mockNavigate).toHaveBeenCalledWith("/account?hcAccess=0")
      expect(mockSignOut).not.toHaveBeenCalled()
    })

    // Regression test: the "already signed in" effect used to race onSubmit's own check, calling
    // authorizeHousingCounselor a second time and navigating to a plain "/account" URL that
    // clobbered the ?hcAccess=0 redirect above. It must never fire when onSubmit itself handles
    // the token.
    it("does not let the already-signed-in check race and override the denied-access redirect", async () => {
      ;(authorizeHousingCounselor as jest.Mock).mockRejectedValue(new Error("forbidden"))

      await renderAndLoadAsync(<SignIn assetPaths={{}} />)
      await submitCredentials()

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith("/account?hcAccess=0")
      })
      expect(authorizeHousingCounselor).toHaveBeenCalledTimes(1)
      expect(mockNavigate).not.toHaveBeenCalledWith("/account")
    })

    // Covers the case where isSignedIn flips to true while onSubmit's own check is still
    // in flight: the already-signed-in effect must bail out via the ref guard instead of
    // starting a second, independent authorizeHousingCounselor call.
    it("skips its own check via the ref guard if isSignedIn flips before onSubmit's check resolves", async () => {
      let resolveAuthorize: (() => void) | undefined
      ;(authorizeHousingCounselor as jest.Mock).mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveAuthorize = resolve
          })
      )

      const rendered = await renderAndLoadAsync(<SignIn assetPaths={{}} />)
      await submitCredentials()

      await waitFor(() => {
        expect(mockFinalize).toHaveBeenCalled()
      })
      ;(useAuthSession as jest.Mock).mockReturnValue({
        status: { kind: "signedIn" },
        getCredentials: jest
          .fn()
          .mockResolvedValue({ kind: "bearerToken", token: "clerk-session-token" }),
        signOut: mockSignOut,
      })
      // eslint-disable-next-line @typescript-eslint/require-await
      await act(async () => {
        rendered.rerender(<SignIn assetPaths={{}} />)
      })

      expect(authorizeHousingCounselor).toHaveBeenCalledTimes(1)

      // eslint-disable-next-line @typescript-eslint/require-await
      await act(async () => {
        resolveAuthorize?.()
      })
    })

    it("shows an error when the already-signed-in housing counselor check fails", async () => {
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
      ;(authorizeHousingCounselor as jest.Mock).mockRejectedValue(new Error("forbidden"))
      ;(useAuthSession as jest.Mock).mockReturnValue({
        status: { kind: "signedIn" },
        getCredentials: jest
          .fn()
          .mockResolvedValue({ kind: "bearerToken", token: "clerk-session-token" }),
        signOut: mockSignOut,
      })

      await renderAndLoadAsync(<SignIn assetPaths={{}} />)

      await waitFor(() => {
        expect(authorizeHousingCounselor).toHaveBeenCalledWith("jwt.token", "clerk-session-token")
      })
      expect(mockNavigate).not.toHaveBeenCalledWith("/account")
      expect(screen.getByRole("heading", { name: /^sign in$/i, level: 1 })).not.toBeNull()
      expect(consoleError).toHaveBeenCalledWith("Error authorizing housing counselor")
      consoleError.mockRestore()
    })

    it("authenticates an already signed in Clerk user", async () => {
      ;(useAuthSession as jest.Mock).mockReturnValue({
        status: { kind: "signedIn" },
        getCredentials: jest
          .fn()
          .mockResolvedValue({ kind: "bearerToken", token: "clerk-session-token" }),
        signOut: mockSignOut,
      })

      await renderAndLoadAsync(<SignIn assetPaths={{}} />)

      await waitFor(() => {
        expect(authorizeHousingCounselor).toHaveBeenCalledWith("jwt.token", "clerk-session-token")
      })
      expect(window.location.assign).toHaveBeenCalledWith("/account?hcAccess=1")
    })
  })

  describe("after a housing counselor signs out of a delegated account", () => {
    it("shows a toast naming the seeker", async () => {
      await renderAndLoadAsync(<SignIn assetPaths={{}} />, {
        wrapper: ({ children }) => (
          <MemoryRouter
            initialEntries={[
              { pathname: "/sign-in", state: { housingCounselorSignedOut: "Rosa Flores" } },
            ]}
          >
            {children}
          </MemoryRouter>
        ),
      })

      expect(screen.getByText("You signed out of Rosa Flores's account")).not.toBeNull()
    })

    it("shows no sign-out toast after an ordinary sign out", async () => {
      await renderAndLoadAsync(<SignIn assetPaths={{}} />)

      expect(screen.queryByText(/You signed out of/)).toBeNull()
    })
  })
})
