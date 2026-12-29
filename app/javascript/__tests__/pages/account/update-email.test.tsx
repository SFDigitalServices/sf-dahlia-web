import { t } from "@bloom-housing/ui-components"
import { useAuth } from "@clerk/react"
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import React from "react"
import { useLocation, useNavigate } from "react-router"
import { useSignUpSession } from "../../../authentication/session/useSignUpSession"
import { useFeatureFlag } from "../../../hooks/useFeatureFlag"
import { useSignedInAsHousingCounselor } from "../../../hooks/useSignedInAsHousingCounselor"
import { AUTH_FLOW } from "../../../modules/constants"
import UpdateEmail from "../../../pages/account/update-email"
import {
  getMyAccountSettingsPath,
  getReverificationPath,
  getSignInPath,
  getUpdateEmailCodePath,
} from "../../../util/routeUtil"
import { mockProfileStub, setupUserContext } from "../../__util__/accountUtils"
import {
  mockWindowLocation,
  renderAndLoadAsync,
  restoreWindowLocation,
} from "../../__util__/renderUtils"

jest.mock("@clerk/react", () => {
  const Clerk = jest.requireActual("@clerk/react")
  return {
    ...Clerk,
    ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: jest.fn(),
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

jest.mock("../../../authentication/session/useSignUpSession", () => ({
  useSignUpSession: jest.fn(),
}))

jest.mock("../../../hooks/useSignedInAsHousingCounselor", () => ({
  useSignedInAsHousingCounselor: jest.fn(),
}))

const makeUser = (overrides = {}) => ({
  primaryEmailAddress: { emailAddress: "current@example.com" },
  primaryEmailAddressId: "current",
  emailAddresses: [],
  createEmailAddress: jest.fn().mockResolvedValue({
    prepareVerification: jest.fn().mockResolvedValue(undefined),
  }),
  ...overrides,
})

const renderPage = async (user: unknown = makeUser()) => {
  cleanup()
  ;(useSignUpSession as jest.Mock).mockReturnValue({ user, isAccountInitialized: true })
  await renderAndLoadAsync(<UpdateEmail assetPaths={{}} />)
}

const submitEmail = async (
  email: string,
  buttonName = t("accountSettings.email.getCodeButton.aria")
) => {
  const user = userEvent.setup()
  await user.type(screen.getByRole("textbox"), email)
  await user.click(screen.getByRole("button", { name: buttonName }))
}

describe("<UpdateEmail />", () => {
  let originalLocation: Location
  let mockNavigate: jest.Mock

  beforeEach(() => {
    document.documentElement.lang = "en"
    originalLocation = mockWindowLocation()
    setupUserContext({ loggedIn: true })
    mockNavigate = jest.fn()
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    ;(useLocation as jest.Mock).mockReturnValue({ pathname: "/update-email", state: null })
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
    ;(useSignedInAsHousingCounselor as jest.Mock).mockReturnValue({
      signedInAsCounselor: false,
      counselorStatusSettled: true,
    })
    // Same object every call, so getToken keeps one identity across renders
    ;(useAuth as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      getToken: jest.fn().mockResolvedValue("clerk-session-token"),
      has: jest.fn().mockReturnValue(true),
    })
  })

  afterEach(() => {
    jest.restoreAllMocks()
    restoreWindowLocation(originalLocation)
    cleanup()
  })

  // DAH-4320
  // Given the HC flag is on and a housing counselor signed in as themselves
  // When they go straight to the update-email page
  // Then they are sent back to account settings, and no verification code is sent
  describe("when a housing counselor signed in as themselves opens the page", () => {
    beforeEach(() => {
      ;(useSignedInAsHousingCounselor as jest.Mock).mockReturnValue({
        signedInAsCounselor: true,
        counselorStatusSettled: true,
      })
    })

    it("sends them back to account settings", async () => {
      await renderPage()

      expect(mockNavigate).toHaveBeenCalledWith(getMyAccountSettingsPath())
    })

    it("does not show the form, so no verification code can be requested", async () => {
      const user = makeUser()
      await renderPage(user)

      expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
      expect(user.createEmailAddress).not.toHaveBeenCalled()
    })
  })

  // Given a housing counselor acting for an applicant (signed in to Clerk as themselves)
  // When they go straight to the update-email page
  // Then they are sent back to account settings, so they can't change their own login email
  describe("when a housing counselor acting for an applicant opens the page", () => {
    beforeEach(() => {
      setupUserContext({ loggedIn: true, mockProfile: { ...mockProfileStub, isDelegated: true } })
    })

    it("sends them back to account settings", async () => {
      await renderPage()

      expect(mockNavigate).toHaveBeenCalledWith(getMyAccountSettingsPath())
    })

    it("does not show the form, so no verification code can be requested", async () => {
      const user = makeUser()
      await renderPage(user)

      expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
      expect(user.createEmailAddress).not.toHaveBeenCalled()
    })
  })

  // Given a signed-in user whose profile request failed
  // When they go straight to the update-email page
  // Then the form stays hidden, because they could be a counselor acting for an applicant
  it("does not show the form when the profile request fails", async () => {
    setupUserContext({ loggedIn: true, hasProfile: false, profileMissing: false })
    // setupUserContext replaces the useAuth mock, so restore a session that needs no reverification
    ;(useAuth as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      getToken: jest.fn().mockResolvedValue("clerk-session-token"),
      has: jest.fn().mockReturnValue(true),
    })
    await renderPage()

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  // Given the counselor check hasn't finished yet
  // When the page renders
  // Then the form stays hidden and nothing redirects until the answer is known
  describe("while the housing counselor check is still loading", () => {
    beforeEach(() => {
      ;(useSignedInAsHousingCounselor as jest.Mock).mockReturnValue({
        signedInAsCounselor: false,
        counselorStatusSettled: false,
      })
    })

    it("does not show the form", async () => {
      const user = makeUser()
      await renderPage(user)

      expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
      expect(user.createEmailAddress).not.toHaveBeenCalled()
    })

    it("does not send a stale session to reverification yet", async () => {
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        getToken: jest.fn().mockResolvedValue("clerk-session-token"),
        has: jest.fn().mockReturnValue(false),
      })
      await renderPage()

      expect(mockNavigate).not.toHaveBeenCalled()
    })
  })

  it("redirects to sign-in when clerk is disabled", async () => {
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: false })
    await renderPage()

    expect(mockNavigate).toHaveBeenCalledWith(getSignInPath())
  })

  it("redirects to reverification when the session is stale", async () => {
    ;(useAuth as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      getToken: jest.fn().mockResolvedValue("clerk-session-token"),
      has: jest.fn().mockReturnValue(false),
    })
    await renderPage()

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        { pathname: getReverificationPath(), search: "flow=updateEmail" },
        { replace: true }
      )
    })
    expect(screen.queryByRole("textbox")).toBeNull()
  })

  it("renders nothing while flags are loading", async () => {
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: false, unleashFlag: false })
    ;(useAuth as jest.Mock).mockReturnValue({
      isLoaded: false,
      isSignedIn: false,
      has: jest.fn().mockReturnValue(true),
    })
    await renderPage()

    expect(screen.queryByRole("textbox")).toBeNull()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("renders nothing while auth is loading", async () => {
    ;(useAuth as jest.Mock).mockReturnValue({
      isLoaded: false,
      isSignedIn: false,
      has: jest.fn().mockReturnValue(true),
    })
    await renderPage()

    expect(screen.queryByRole("textbox")).toBeNull()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("redirects to sign-in when signed out", async () => {
    ;(useAuth as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: false,
      has: jest.fn().mockReturnValue(true),
    })
    await renderPage()

    expect(mockNavigate).toHaveBeenCalledWith(getSignInPath())
  })

  it("renders nothing while the user is loading", async () => {
    cleanup()
    ;(useSignUpSession as jest.Mock).mockReturnValue({ user: null, isAccountInitialized: false })
    await renderAndLoadAsync(<UpdateEmail assetPaths={{}} />)

    expect(screen.queryByRole("textbox")).toBeNull()
  })

  it.each([["account settings", null, getMyAccountSettingsPath()]])(
    "navigates back to %s on cancel",
    async (_page, state, expectedPath) => {
      ;(useLocation as jest.Mock).mockReturnValue({ pathname: "/update-email", state })
      await renderPage()
      fireEvent.click(screen.getByRole("button", { name: t("label.cancel") }))

      expect(mockNavigate).toHaveBeenCalledWith(expectedPath)
    }
  )

  it("shows a validation error when the email is empty", async () => {
    const user = makeUser()
    await renderPage(user)

    await act(async () => {
      fireEvent.submit(
        screen.getByRole("button", {
          name: t("accountSettings.email.getCodeButton.aria"),
        })
      )
      await Promise.resolve()
    })

    expect(user.createEmailAddress).not.toHaveBeenCalled()
  })

  it("does not create an email when it matches the current email", async () => {
    const user = makeUser()
    await renderPage(user)
    await submitEmail("Current@Example.com")

    expect(user.createEmailAddress).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("removes a leftover unverified email, sends a code, and navigates", async () => {
    const leftover = {
      id: "leftover",
      emailAddress: "new@example.com",
      linkedTo: [],
      destroy: jest.fn().mockResolvedValue(undefined),
    }
    const user = makeUser({ emailAddresses: [leftover] })
    await renderPage(user)
    await submitEmail("new@example.com")

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(getUpdateEmailCodePath(), {
        state: {
          verificationCodeEmailAddress: "new@example.com",
          flow: AUTH_FLOW.UPDATE_EMAIL,
        },
      })
    })
    expect(leftover.destroy).toHaveBeenCalled()
    expect(user.createEmailAddress).toHaveBeenCalledWith({ email: "new@example.com" })
  })

  it("does not remove the matching email when it is the primary email", async () => {
    const primary = { id: "current", emailAddress: "new@example.com", destroy: jest.fn() }
    const user = makeUser({ primaryEmailAddress: null, emailAddresses: [primary] })
    await renderPage(user)
    await submitEmail("new@example.com")

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalled()
    })
    expect(primary.destroy).not.toHaveBeenCalled()
  })

  it("does not navigate when creating the email fails", async () => {
    const user = makeUser({
      createEmailAddress: jest.fn().mockRejectedValue(new Error("create failed")),
    })
    await renderPage(user)
    await submitEmail("new@example.com")

    await waitFor(() => {
      expect(user.createEmailAddress).toHaveBeenCalled()
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("ignores a second submit while the first is loading", async () => {
    const user = makeUser({ createEmailAddress: jest.fn(() => new Promise(() => {})) })
    await renderPage(user)
    await submitEmail("new@example.com")

    await waitFor(() => {
      expect(user.createEmailAddress).toHaveBeenCalledTimes(1)
    })

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", {
          name: t("accountSettings.email.getCodeButton.aria"),
        })
      )
      await Promise.resolve()
    })

    expect(user.createEmailAddress).toHaveBeenCalledTimes(1)
  })

  it("removes stale verified addresses but never the primary or linked addresses", async () => {
    const primary = {
      id: "current",
      emailAddress: "current@example.com",
      verification: { status: "verified" },
      linkedTo: [],
      destroy: jest.fn(),
    }
    const staleVerified = {
      id: "stale",
      emailAddress: "stale@example.com",
      verification: { status: "verified" },
      linkedTo: [],
      destroy: jest.fn().mockResolvedValue(undefined),
    }
    const linked = {
      id: "linked",
      emailAddress: "google@example.com",
      verification: { status: "verified" },
      linkedTo: [{ id: "oauth_google", type: "oauth_google" }],
      destroy: jest.fn(),
    }
    const user = makeUser({
      primaryEmailAddress: primary,
      emailAddresses: [primary, staleVerified, linked],
    })
    await renderPage(user)
    await submitEmail("new@example.com")

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(getUpdateEmailCodePath(), {
        state: {
          verificationCodeEmailAddress: "new@example.com",
          flow: AUTH_FLOW.UPDATE_EMAIL,
        },
      })
    })
    expect(staleVerified.destroy).toHaveBeenCalled()
    expect(primary.destroy).not.toHaveBeenCalled()
    expect(linked.destroy).not.toHaveBeenCalled()
  })
})
