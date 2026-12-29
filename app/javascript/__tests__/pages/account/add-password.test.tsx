import React from "react"
import { t } from "@bloom-housing/ui-components"
import { useAuth, useClerk, useSignIn, useSignUp, useUser } from "@clerk/react"
import { screen, waitFor, cleanup } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { useLocation, useNavigate } from "react-router"
import AddPassword from "../../../pages/account/add-password"
import {
  renderAndLoadAsync,
  mockWindowLocation,
  restoreWindowLocation,
} from "../../__util__/renderUtils"
import { mockProfileStub, setupUserContext } from "../../__util__/accountUtils"
import { useFeatureFlag } from "../../../hooks/useFeatureFlag"
import { AUTH_FLOW } from "../../../modules/constants"
import { getReverificationPath } from "../../../util/routeUtil"
import {
  AUTH_TOAST_TO_RENDER,
  consumeAuthenticationToast,
} from "../../../authentication/authenticationUtils"

jest.mock("../../../authentication/withAuthentication", () => ({
  withAuthentication:
    (Component: React.ComponentType<Record<string, unknown>>) =>
    (props: Record<string, unknown>) => <Component {...props} />,
}))

jest.mock("@clerk/react", () => {
  const Clerk = jest.requireActual("@clerk/react")
  return {
    ...Clerk,
    ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: jest.fn(),
    useClerk: jest.fn(),
    useUser: jest.fn(),
    useSignIn: jest.fn(),
    useSignUp: jest.fn(),
    useSession: () => ({ session: null }),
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

describe("<AddPassword />", () => {
  let originalLocation: Location
  let mockNavigate: jest.Mock
  let mockUpdatePassword: jest.Mock

  beforeEach(async () => {
    document.documentElement.lang = "en"
    document.title = "DAHLIA San Francisco Housing Portal"
    window.sessionStorage.clear()
    originalLocation = mockWindowLocation()
    setupUserContext({ loggedIn: true, hasProfile: false })
    mockNavigate = jest.fn()
    mockUpdatePassword = jest.fn().mockResolvedValue(undefined)
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    ;(useLocation as jest.Mock).mockReturnValue({
      state: { flow: AUTH_FLOW.CREATE_ACCOUNT },
    })
    ;(useSignIn as jest.Mock).mockReturnValue({
      isLoaded: true,
      signIn: { resetPassword: jest.fn(), status: null },
      setActive: jest.fn(),
    })
    ;(useSignUp as jest.Mock).mockReturnValue({
      fetchStatus: "idle",
      signUp: null,
    })
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
    ;(useClerk as jest.Mock).mockReturnValue({ client: undefined })
    ;(useUser as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      user: { updatePassword: mockUpdatePassword, passwordEnabled: false },
    })
    ;(useAuth as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      getToken: jest.fn().mockResolvedValue("clerk-session-token"),
      has: jest.fn().mockReturnValue(true),
    })
    await renderAndLoadAsync(<AddPassword assetPaths={{}} />)
  })

  afterEach(() => {
    restoreWindowLocation(originalLocation)
    cleanup()
  })

  it("shows the add password page", () => {
    expect(screen.getByRole("heading", { name: /add a password/i, level: 1 })).not.toBeNull()
    expect(screen.getByText(/it's okay to skip this step/i)).not.toBeNull()
    expect(screen.getByRole("group", { name: /choose password \(optional\)/i })).not.toBeNull()
    expect(screen.getByText(/must include at least:/i)).not.toBeNull()
    expect(screen.getByTestId("password-field")).not.toBeNull()
    expect(screen.getByLabelText(/show password/i)).not.toBeNull()
    expect(screen.getByRole("button", { name: /save password/i })).not.toBeNull()
    expect(
      screen.getByRole("button", { name: t("createAccount.skipForNowButton.aria") })
    ).not.toBeNull()
    expect(screen.getByRole("heading", { name: /get help/i })).not.toBeNull()
  })

  it("saves a valid password", async () => {
    const user = userEvent.setup()
    jest.spyOn(console, "error").mockImplementation(() => {})

    await user.type(screen.getByTestId("password-field"), "abcd1234")
    await user.click(screen.getByRole("button", { name: /save password/i }))

    await waitFor(() => {
      expect(mockUpdatePassword).toHaveBeenCalledWith({ newPassword: "abcd1234" })
    })
    expect(mockNavigate).toHaveBeenCalledWith("/add-profile", undefined)
    expect(document.querySelector("#password-error")).toBeEmptyDOMElement()
  })

  it("shows a validation error for an invalid password", async () => {
    const user = userEvent.setup()

    await user.type(screen.getByTestId("password-field"), "abc")
    await user.click(screen.getByRole("button", { name: /save password/i }))

    await waitFor(() => {
      expect(document.querySelector("#password-error")).toHaveTextContent(
        "Choose a strong password with at least 8 characters, 1 letter, and 1 number"
      )
    })
    expect(mockUpdatePassword).not.toHaveBeenCalled()
  })

  it("does not save a password when skipping", async () => {
    const user = userEvent.setup()

    await user.click(screen.getByRole("button", { name: t("createAccount.skipForNowButton.aria") }))

    expect(mockUpdatePassword).not.toHaveBeenCalled()
    expect(mockNavigate).toHaveBeenCalledWith("/add-profile", undefined)
  })

  it.each(["save", "skip"])("passes returnUrl to add-profile on %s", async (action) => {
    cleanup()
    const returnUrl = "/listings/test/apply"
    ;(useLocation as jest.Mock).mockReturnValue({
      state: { flow: AUTH_FLOW.CREATE_ACCOUNT, returnUrl },
    })
    await renderAndLoadAsync(<AddPassword assetPaths={{}} />)
    const user = userEvent.setup()

    if (action === "save") {
      await user.type(screen.getByTestId("password-field"), "abcd1234")
      await user.click(screen.getByRole("button", { name: /save password/i }))
    } else {
      await user.click(
        screen.getByRole("button", { name: t("createAccount.skipForNowButton.aria") })
      )
    }

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/add-profile", { state: { returnUrl } })
    })
  })

  it("shows an error when the password update fails", async () => {
    const user = userEvent.setup()
    jest.spyOn(console, "error").mockImplementation(() => {})
    mockUpdatePassword.mockRejectedValue(new Error("nope"))

    await user.type(screen.getByTestId("password-field"), "abcd1234")
    await user.click(screen.getByRole("button", { name: /save password/i }))

    await waitFor(() => {
      expect(document.querySelector("#password-error")).toHaveTextContent(/\S/)
    })
  })

  it("redirects to sign-in when clerk is disabled", async () => {
    cleanup()
    document.title = "DAHLIA San Francisco Housing Portal"
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: false })
    await renderAndLoadAsync(<AddPassword assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/sign-in")
    })
  })

  it("does not redirect when the user has no password and no profile", () => {
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(screen.getByRole("heading", { name: /add a password/i, level: 1 })).not.toBeNull()
  })

  it("returns null when add-password is not ready to render", async () => {
    cleanup()
    document.title = "DAHLIA San Francisco Housing Portal"
    setupUserContext({ loggedIn: false })
    ;(useUser as jest.Mock).mockReturnValue({ isLoaded: true, isSignedIn: false, user: null })
    await renderAndLoadAsync(<AddPassword assetPaths={{}} />)

    expect(mockNavigate).not.toHaveBeenCalled()
    expect(screen.queryByRole("heading", { name: /add a password/i, level: 1 })).toBeNull()

    cleanup()
    mockNavigate.mockClear()
    document.title = "DAHLIA San Francisco Housing Portal"
    setupUserContext({ loggedIn: true })
    ;(useUser as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      user: { updatePassword: mockUpdatePassword, passwordEnabled: false },
    })
    await renderAndLoadAsync(<AddPassword assetPaths={{}} />)

    expect(mockNavigate).not.toHaveBeenCalled()
    expect(screen.queryByRole("heading", { name: /add a password/i, level: 1 })).toBeNull()
  })
  describe("Reset password flow", () => {
    let mockSubmitPassword: jest.Mock
    let mockFinalize: jest.Mock
    let mockSignInResource: {
      status: string | null
      resetPasswordEmailCode: { submitPassword: jest.Mock }
      finalize: jest.Mock
    }

    const renderWithStatus = async (status: string | null) => {
      cleanup()
      mockSubmitPassword = jest.fn().mockResolvedValue({ resetPasswordError: null })
      mockFinalize = jest.fn().mockImplementation(async ({ navigate }) => {
        await navigate({ decorateUrl: (url: string) => url })
        return { signInFinalizeError: null }
      })
      mockSignInResource = {
        status,
        resetPasswordEmailCode: { submitPassword: mockSubmitPassword },
        finalize: mockFinalize,
      }
      ;(useLocation as jest.Mock).mockReturnValue({
        state: { flow: AUTH_FLOW.FORGOT_PASSWORD },
      })
      ;(useSignIn as jest.Mock).mockReturnValue({
        fetchStatus: "idle",
        signIn: mockSignInResource,
      })
      await renderAndLoadAsync(<AddPassword assetPaths={{}} />)
    }

    it("redirects to forgot password page if reset status is stale", async () => {
      await renderWithStatus(null)
      expect(screen.queryByRole("button", { name: /save password/i })).toBeNull()
    })

    it("resets the password and redirects to account page", async () => {
      await renderWithStatus("needs_new_password")
      mockSubmitPassword.mockImplementation(() => {
        mockSignInResource.status = "complete"
        return Promise.resolve({ resetPasswordError: null })
      })

      const user = userEvent.setup()
      await user.type(screen.getByTestId("password-field"), "abcd1234")
      await user.click(screen.getByRole("button", { name: /save password/i }))

      await waitFor(() => {
        expect(mockSubmitPassword).toHaveBeenCalledWith({
          password: "abcd1234",
          signOutOfOtherSessions: true,
        })
      })
      expect(mockFinalize).toHaveBeenCalled()
      expect(mockNavigate).toHaveBeenCalledWith("/account")
      expect(consumeAuthenticationToast()).toBe(AUTH_TOAST_TO_RENDER.RESET_PASSWORD)
    })

    it("logs an error when the reset does not complete", async () => {
      await renderWithStatus("needs_new_password")
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
      mockSubmitPassword.mockResolvedValue({ resetPasswordError: null })

      const user = userEvent.setup()
      await user.type(screen.getByTestId("password-field"), "abcd1234")
      await user.click(screen.getByRole("button", { name: /save password/i }))

      await waitFor(() => {
        expect(mockSubmitPassword).toHaveBeenCalledWith({
          password: "abcd1234",
          signOutOfOtherSessions: true,
        })
      })
      expect(consoleError).toHaveBeenCalledWith(
        "Reset password status error:",
        "needs_new_password"
      )
      expect(mockFinalize).not.toHaveBeenCalled()
      expect(mockNavigate).not.toHaveBeenCalledWith("/account", expect.anything())

      consoleError.mockRestore()
    })
  })

  describe("Account settings flow", () => {
    beforeEach(async () => {
      cleanup()
      jest.restoreAllMocks()
      document.title = "DAHLIA San Francisco Housing Portal"
      setupUserContext({ loggedIn: true })
      mockNavigate = jest.fn()
      mockUpdatePassword = jest.fn().mockResolvedValue(undefined)
      ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
      ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
      ;(useSignIn as jest.Mock).mockReturnValue({
        isLoaded: true,
        signIn: { resetPassword: jest.fn(), status: null },
        setActive: jest.fn(),
      })
      ;(useLocation as jest.Mock).mockReturnValue({
        state: { accountSettingsFlow: true },
      })
      ;(useUser as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        user: { updatePassword: mockUpdatePassword, passwordEnabled: false },
      })
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        getToken: jest.fn().mockResolvedValue("clerk-session-token"),
        has: jest.fn().mockReturnValue(true),
      })
      await renderAndLoadAsync(<AddPassword assetPaths={{}} />)
    })

    it("hides the skip info banner and shows a cancel button", () => {
      expect(
        screen.queryByRole("button", { name: t("createAccount.skipForNowButton.aria") })
      ).toBeNull()
      expect(screen.queryByText(/it's okay to skip this step/i)).toBeNull()
      expect(screen.queryByRole("heading", { name: /get help/i })).toBeNull()
      expect(screen.getByRole("button", { name: /cancel/i })).not.toBeNull()
    })

    it("redirects a counselor acting for an applicant to settings without showing the form", async () => {
      cleanup()
      mockNavigate.mockClear()
      setupUserContext({ loggedIn: true, mockProfile: { ...mockProfileStub, isDelegated: true } })
      await renderAndLoadAsync(<AddPassword assetPaths={{}} />)

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith("/account/settings", { replace: true })
      })
      expect(screen.queryByRole("heading", { name: /add a password/i, level: 1 })).toBeNull()
    })

    it("returns to settings when cancelled", async () => {
      const user = userEvent.setup()

      await user.click(screen.getByRole("button", { name: /cancel/i }))

      expect(mockUpdatePassword).not.toHaveBeenCalled()
      expect(mockNavigate).toHaveBeenCalledWith("/account/settings")
    })

    it("saves the password and returns to settings with the banner state", async () => {
      const user = userEvent.setup()
      jest.spyOn(console, "error").mockImplementation(() => {})

      await user.type(screen.getByTestId("password-field"), "abcd1234")
      await user.click(screen.getByRole("button", { name: /add password/i }))

      await waitFor(() => {
        expect(mockUpdatePassword).toHaveBeenCalledWith({ newPassword: "abcd1234" })
      })
      expect(mockNavigate).toHaveBeenCalledWith("/account/settings", {
        state: { passwordChanged: true },
      })
    })

    it("redirects to reverification on submit when the session is stale", async () => {
      cleanup()
      mockNavigate.mockClear()
      const mockHas = jest.fn().mockReturnValue(true)
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        getToken: jest.fn().mockResolvedValue("clerk-session-token"),
        has: mockHas,
      })
      await renderAndLoadAsync(<AddPassword assetPaths={{}} />)
      mockHas.mockReturnValue(false)
      const user = userEvent.setup()
      await user.type(screen.getByTestId("password-field"), "abcd1234")
      await user.click(screen.getByRole("button", { name: /add password/i }))

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          { pathname: getReverificationPath(), search: "flow=addPassword" },
          { replace: true }
        )
      })

      expect(mockUpdatePassword).not.toHaveBeenCalled()
    })
    it("redirects to reverification on mount if the session needs reverification", async () => {
      cleanup()
      mockNavigate.mockClear()
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        getToken: jest.fn().mockResolvedValue("clerk-session-token"),
        has: jest.fn().mockReturnValue(false),
      })

      await renderAndLoadAsync(<AddPassword assetPaths={{}} />)

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          { pathname: getReverificationPath(), search: "flow=addPassword" },
          { replace: true }
        )
      })
      // The page shouldn't render while reverification is required
      expect(screen.queryByRole("button", { name: /add password/i })).toBeNull()
      expect(mockUpdatePassword).not.toHaveBeenCalled()
    })
  })
})
