/* eslint-disable @typescript-eslint/unbound-method */
import React from "react"
import { render, waitFor } from "@testing-library/react"
import { useLocation, useNavigate } from "react-router"
import { mockWindowLocation, restoreWindowLocation } from "../__util__/renderUtils"
import { withAuthentication } from "../../authentication/withAuthentication"
import UserContext, { ContextProps } from "../../authentication/context/UserContext"
import { isTokenValid, parseUrlParams } from "../../authentication/token"
import { useSignUpSession } from "../../authentication/session/useSignUpSession"
import {
  AppPages,
  clerkRedirectManager,
  getLocalizedPath,
  getMyAccountPath,
  RedirectType,
} from "../../util/routeUtil"
import { getCurrentLanguage } from "../../util/languageUtil"
import { useFeatureFlag } from "../../hooks/useFeatureFlag"
import TagManager from "react-gtm-module"
import { useAuthSession } from "../../authentication/session/AuthSessionProvider"

// Mock the useGTMDataLayer hook
jest.mock("react-gtm-module", () => ({
  initialize: jest.fn(),
  dataLayer: jest.fn(),
}))

jest.mock("../../api/authApiService", () => ({
  clearHousingCounselorSession: jest.fn(),
}))

jest.mock("../../authentication/token", () => ({
  clearHeaders: jest.fn(),
  isTokenValid: jest.fn(),
  parseUrlParams: jest.fn(() => ({
    get: jest.fn((_) => null),
  })),
}))

jest.mock("../../util/languageUtil", () => ({
  getCurrentLanguage: jest.fn(() => "en"),
  getPathWithoutLanguagePrefix: jest.fn((path) => path),
}))

jest.mock("../../util/routeUtil", () => ({
  AppPages: {
    Account: "account",
    Applications: "applications",
    AddPassword: "add-password",
    AddProfile: "add-profile",
  },
  getLocalizedPath: jest.fn((path) => path),
  getAddProfilePath: jest.fn(() => "/add-profile"),
  getSignInPath: jest.fn(() => "/sign-in"),
  getMyAccountPath: jest.fn(() => "/account"),
  getMyAccountContactPath: jest.fn(() => "/account/contact"),
  getMyAccountSettingsPath: jest.fn(() => "/account/settings"),
  getMyAccountApplicationsPath: jest.fn(() => "/account/applications"),
  getAuthFlowPath: jest.fn(() => "/create-account"),
  clerkRedirectManager: jest.fn(() => ({})),
}))

jest.mock("../../hooks/useFeatureFlag", () => ({
  useFeatureFlag: jest.fn(() => ({ flagsReady: true, unleashFlag: false })),
}))

jest.mock("../../authentication/session/AuthSessionProvider", () => ({
  useAuthSession: jest.fn(),
}))

jest.mock("../../authentication/session/useSignUpSession", () => ({
  useSignUpSession: jest.fn(),
}))

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useNavigate: jest.fn(),
  useLocation: jest.fn(() => ({ state: undefined })),
}))

describe("withAuthentication", () => {
  let mockContextValue: ContextProps
  let originalLocation: Location
  let mockNavigate: jest.Mock
  const TestComponent = () => <div>Protected Component</div>
  const WrappedComponent = withAuthentication(TestComponent)
  const WrappedClerkComponent = withAuthentication(TestComponent, {
    pageName: AppPages.Account,
  })

  beforeEach(() => {
    originalLocation = mockWindowLocation()
    mockNavigate = jest.fn()
    mockContextValue = {
      profile: {
        uid: "123",
        email: "test@example.com",
        created_at: new Date(),
        updated_at: new Date(),
        id: 0,
      },
      signIn: jest.fn(),
      signOut: jest.fn(),
      timeOut: jest.fn(),
      saveProfile: jest.fn(),
      loading: false,
      profileMissing: false,
      initialStateLoaded: true,
    }

    // Reset all mocks before each test
    ;(getCurrentLanguage as jest.Mock).mockReturnValue("en")
    ;(isTokenValid as jest.Mock).mockReset()
    ;(parseUrlParams as jest.Mock).mockReset()
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: false })
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    ;(useLocation as jest.Mock).mockReturnValue({ state: undefined })
    ;(clerkRedirectManager as jest.Mock).mockReturnValue({})
    ;(useAuthSession as jest.Mock).mockReturnValue({
      status: { kind: "signedIn" },
      getCredentials: jest.fn(),
      signOut: jest.fn(),
      isSigningOut: () => false,
    })
    ;(useSignUpSession as jest.Mock).mockReturnValue({
      isAccountInitialized: true,
      hasPassword: true,
    })

    // Setup default mock return values
    ;(parseUrlParams as jest.Mock).mockReturnValue({
      get: jest.fn((_) => null),
    })
  })

  afterEach(() => {
    jest.restoreAllMocks()
    restoreWindowLocation(originalLocation)
  })

  it("renders the wrapped component when authenticated", () => {
    ;(isTokenValid as jest.Mock).mockReturnValue(true)

    const { getByText } = render(
      <UserContext.Provider value={mockContextValue}>
        <WrappedComponent />
      </UserContext.Provider>
    )

    expect(getByText("Protected Component")).toBeInTheDocument()
  })

  it("redirects to sign-in when token is invalid", () => {
    ;(isTokenValid as jest.Mock).mockReturnValue(false)
    ;(getLocalizedPath as jest.Mock).mockReturnValue("/sign-in")

    render(
      <UserContext.Provider value={mockContextValue}>
        <WrappedComponent />
      </UserContext.Provider>
    )

    expect(getLocalizedPath).toHaveBeenCalledWith("/sign-in", "en", "")
    expect(window.location.assign).toHaveBeenCalledWith("/sign-in")
  })

  it("redirects to sign-in with redirect param when specified", () => {
    ;(isTokenValid as jest.Mock).mockReturnValue(false)
    ;(getLocalizedPath as jest.Mock).mockReturnValue("/sign-in?redirect=test-path")
    const WrappedWithRedirect = withAuthentication(TestComponent, {
      redirectType: "test-path" as RedirectType,
    })

    render(
      <UserContext.Provider value={mockContextValue}>
        <WrappedWithRedirect />
      </UserContext.Provider>
    )

    expect(getLocalizedPath).toHaveBeenCalledWith("/sign-in", "en", "?redirect=test-path")
    expect(window.location.assign).toHaveBeenCalledWith("/sign-in?redirect=test-path")
  })

  it("redirects account pages to sign-in with account redirect", () => {
    ;(isTokenValid as jest.Mock).mockReturnValue(false)
    ;(getLocalizedPath as jest.Mock).mockReturnValue("/sign-in?redirect=account")
    const WrappedAccountRedirect = withAuthentication(TestComponent, {
      redirectType: "account" as RedirectType,
    })

    render(
      <UserContext.Provider value={mockContextValue}>
        <WrappedAccountRedirect />
      </UserContext.Provider>
    )

    expect(getLocalizedPath).toHaveBeenCalledWith("/sign-in", "en", "?redirect=account")
    expect(window.location.assign).toHaveBeenCalledWith("/sign-in?redirect=account")
  })

  it("redirects settings pages to sign-in with settings redirect", () => {
    ;(isTokenValid as jest.Mock).mockReturnValue(false)
    ;(getLocalizedPath as jest.Mock).mockReturnValue("/sign-in?redirect=settings")
    const WrappedSettingsRedirect = withAuthentication(TestComponent, {
      redirectType: "settings" as RedirectType,
    })

    render(
      <UserContext.Provider value={mockContextValue}>
        <WrappedSettingsRedirect />
      </UserContext.Provider>
    )

    expect(getLocalizedPath).toHaveBeenCalledWith("/sign-in", "en", "?redirect=settings")
    expect(window.location.assign).toHaveBeenCalledWith("/sign-in?redirect=settings")
  })

  it("returns null while loading", () => {
    ;(isTokenValid as jest.Mock).mockReturnValue(true)
    mockContextValue.loading = true

    const { container } = render(
      <UserContext.Provider value={mockContextValue}>
        <WrappedComponent />
      </UserContext.Provider>
    )

    expect(container.firstChild).toBeNull()
  })

  it("returns null when profile is undefined", () => {
    ;(isTokenValid as jest.Mock).mockReturnValue(true)
    mockContextValue.profile = undefined

    const { container } = render(
      <UserContext.Provider value={mockContextValue}>
        <WrappedComponent />
      </UserContext.Provider>
    )

    expect(container.firstChild).toBeNull()
  })

  it("sets display name for debugging", () => {
    const TestComponentWithName = () => <div>Named Component</div>
    TestComponentWithName.displayName = "TestComponentWithName"
    const WrappedWithName = withAuthentication(TestComponentWithName)

    expect(WrappedWithName.displayName).toBe("WithAuthentication(TestComponentWithName)")
  })

  it("pushes to data layer and cleans URL when account is confirmed", () => {
    // Setup token as valid
    ;(isTokenValid as jest.Mock).mockReturnValue(true)

    // Mock URL params for account confirmation
    const mockGet = jest.fn((key: string) => {
      if (key === "access-token") return "test-token"
      if (key === "accountConfirmed") return "true"
      if (key === "account_confirmation_success") return "true"
      return null
    })
    ;(parseUrlParams as jest.Mock).mockReturnValue({
      get: mockGet,
    })

    // Mock window.history.replaceState
    const originalReplaceState = window.history.replaceState
    window.history.replaceState = jest.fn()

    // Set up mock location
    const mockLocation = {
      origin: "http://dahlia.com",
      pathname: "/account",
      href: "http://dahlia.com/account?access-token=test-token&accountConfirmed=true&account_confirmation_success=true",
    }
    Object.defineProperty(window, "location", { value: mockLocation, writable: true })

    render(
      <UserContext.Provider value={mockContextValue}>
        <WrappedComponent />
      </UserContext.Provider>
    )

    // Verify data layer was called with correct params
    expect(TagManager.dataLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        dataLayer: expect.objectContaining({
          event: "account_create_completed",
          user_id: mockContextValue.profile?.id,
        }),
      })
    )

    // Verify URL params were cleaned up
    expect(window.history.replaceState).toHaveBeenCalledWith(
      {},
      document.title,
      window.location?.origin + "/account"
    )

    // Restore original replaceState
    window.history.replaceState = originalReplaceState
  })

  describe("when Clerk auth is enabled", () => {
    beforeEach(() => {
      ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
    })

    it("throws when the wrapped component is missing a pageName", () => {
      expect(() =>
        render(
          <UserContext.Provider value={mockContextValue}>
            <WrappedComponent />
          </UserContext.Provider>
        )
      ).toThrow("wrapped component is missing pageName param for withAuthentication")
    })

    it("renders the wrapped component when signed in with a profile", () => {
      const { getByText } = render(
        <UserContext.Provider value={mockContextValue}>
          <WrappedClerkComponent />
        </UserContext.Provider>
      )

      expect(getByText("Protected Component")).toBeInTheDocument()
    })

    it("delegates redirect decisions to clerkRedirectManager", async () => {
      ;(useLocation as jest.Mock).mockReturnValue({
        state: { flow: "createAccount", verificationCodeEmailAddress: "test@example.com" },
      })
      ;(clerkRedirectManager as jest.Mock).mockReturnValue({
        redirectUrl: "/add-profile",
        returnUrl: "/account",
      })

      render(
        <UserContext.Provider value={mockContextValue}>
          <WrappedClerkComponent />
        </UserContext.Provider>
      )

      await waitFor(() => {
        expect(clerkRedirectManager).toHaveBeenCalledWith(AppPages.Account, {
          isSignedIn: true,
          hasProfile: true,
          hasPassword: true,
        })
      })
      expect(mockNavigate).toHaveBeenCalledWith("/add-profile", {
        state: { returnUrl: "/account", flow: "createAccount" },
      })
    })

    it.each([
      [AppPages.AddProfile, "/listings/test/apply", { accountReady: true }],
      [AppPages.AddPassword, "/account", {}],
    ])("redirects %s to %s once there is a profile", (pageName, path, state) => {
      const WrappedSignUpPage = withAuthentication(TestComponent, { pageName })
      ;(useLocation as jest.Mock).mockReturnValue({ state: { returnUrl: "/listings/test/apply" } })
      ;(clerkRedirectManager as jest.Mock).mockReturnValue({ redirectUrl: "/account" })
      ;(getMyAccountPath as jest.Mock).mockReturnValue("/account")

      render(
        <UserContext.Provider value={mockContextValue}>
          <WrappedSignUpPage />
        </UserContext.Provider>
      )

      expect(mockNavigate).toHaveBeenCalledTimes(1)
      expect(mockNavigate).toHaveBeenCalledWith(path, { state })
    })

    it("keeps returnUrl when add-password redirects to add-profile", () => {
      const WrappedAddPassword = withAuthentication(TestComponent, {
        pageName: AppPages.AddPassword,
      })
      ;(useLocation as jest.Mock).mockReturnValue({ state: { returnUrl: "/listings/test/apply" } })
      ;(clerkRedirectManager as jest.Mock).mockReturnValue({ redirectUrl: "/add-profile" })

      render(
        <UserContext.Provider
          value={{ ...mockContextValue, profile: undefined, profileMissing: true }}
        >
          <WrappedAddPassword />
        </UserContext.Provider>
      )

      expect(mockNavigate).toHaveBeenCalledWith("/add-profile", {
        state: { returnUrl: "/listings/test/apply" },
      })
    })

    describe("when a signed-in user's session ends while on the page", () => {
      const renderSignedOut = ({ signingOut }: { signingOut: boolean }) => {
        ;(useAuthSession as jest.Mock).mockReturnValue({
          status: { kind: "signedOut" },
          getCredentials: jest.fn(),
          signOut: jest.fn(),
          isSigningOut: () => signingOut,
        })
        ;(clerkRedirectManager as jest.Mock).mockReturnValue({
          redirectUrl: "/sign-in",
          returnUrl: "/account",
        })
        return render(
          <UserContext.Provider value={{ ...mockContextValue, profile: undefined }}>
            <WrappedClerkComponent />
          </UserContext.Provider>
        )
      }

      // Regression: the gate's own redirect used to race the sign-out caller's
      // navigation to sign-in, dropping the state that carries the sign-out toast.
      it("leaves the redirect to whoever signed the user out", () => {
        const { queryByText } = renderSignedOut({ signingOut: true })

        expect(mockNavigate).not.toHaveBeenCalled()
        expect(queryByText("Protected Component")).toBeNull()
      })

      it("still redirects to sign-in when the session ends some other way", () => {
        const { queryByText } = renderSignedOut({ signingOut: false })

        expect(mockNavigate).toHaveBeenCalledWith("/sign-in", {
          state: { returnUrl: "/account" },
        })
        expect(queryByText("Protected Component")).toBeNull()
      })
    })
  })
})
