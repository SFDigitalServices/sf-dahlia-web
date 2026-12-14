import React from "react"
import { useAuth, useSession, useUser } from "@clerk/react"
import { screen, waitFor, cleanup } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { useNavigate } from "react-router"
import ChangePassword from "../../../pages/account/change-password"
import {
  renderAndLoadAsync,
  mockWindowLocation,
  restoreWindowLocation,
} from "../../__util__/renderUtils"
import { mockProfileStub, setupUserContext } from "../../__util__/accountUtils"
import { useFeatureFlag } from "../../../hooks/useFeatureFlag"

jest.mock("@clerk/react", () => {
  const Clerk = jest.requireActual("@clerk/react")
  return {
    ...Clerk,
    ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: jest.fn(),
    useUser: jest.fn(),
    useSession: jest.fn(),
    useSignUp: () => ({ fetchStatus: "idle", signUp: {} }),
  }
})

jest.mock("@clerk/react/errors", () => ({
  isClerkAPIResponseError: (error: unknown) =>
    Array.isArray((error as { errors?: unknown })?.errors),
}))

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useNavigate: jest.fn(),
}))

jest.mock("../../../hooks/useFeatureFlag", () => ({
  useFeatureFlag: jest.fn(() => ({ flagsReady: true, unleashFlag: true })),
}))

const clerkError = (code: string) =>
  Object.assign(new Error("Clerk error"), {
    errors: [{ code, message: code, longMessage: code }],
  })

describe("<ChangePassword />", () => {
  let originalLocation: Location
  let mockNavigate: jest.Mock
  let mockUpdatePassword: jest.Mock
  let mockStartVerification: jest.Mock
  let mockAttemptFirstFactor: jest.Mock

  beforeEach(async () => {
    document.documentElement.lang = "en"
    document.title = "DAHLIA San Francisco Housing Portal"
    originalLocation = mockWindowLocation()
    setupUserContext({ loggedIn: true })
    mockNavigate = jest.fn()
    mockUpdatePassword = jest.fn().mockResolvedValue(undefined)
    mockStartVerification = jest.fn().mockResolvedValue(undefined)
    mockAttemptFirstFactor = jest.fn().mockResolvedValue(undefined)
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
    ;(useAuth as jest.Mock).mockReturnValue({ isLoaded: true, isSignedIn: true })
    ;(useUser as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      user: { passwordEnabled: true, updatePassword: mockUpdatePassword },
    })
    ;(useSession as jest.Mock).mockReturnValue({
      session: {
        startVerification: mockStartVerification,
        attemptFirstFactorVerification: mockAttemptFirstFactor,
      },
    })
    await renderAndLoadAsync(<ChangePassword assetPaths={{}} />)
  })

  afterEach(() => {
    restoreWindowLocation(originalLocation)
    cleanup()
  })

  it("shows the change password page", () => {
    expect(screen.getByRole("heading", { name: /change password/i, level: 1 })).not.toBeNull()
    expect(screen.getByLabelText(/current password/i)).not.toBeNull()
    expect(screen.getByLabelText(/choose a new password/i)).not.toBeNull()
  })

  it("changes the password and returns to settings", async () => {
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/current password/i), "abcd1234")
    await user.type(screen.getByLabelText(/choose a new password/i), "abcd12345")
    await user.click(screen.getByRole("button", { name: /save password/i }))

    await waitFor(() => {
      expect(mockUpdatePassword).toHaveBeenCalledWith({
        currentPassword: "abcd1234",
        newPassword: "abcd12345",
        signOutOfOtherSessions: true,
      })
    })
    expect(mockAttemptFirstFactor).toHaveBeenCalledWith({
      strategy: "password",
      password: "abcd1234",
    })
    expect(mockNavigate).toHaveBeenCalledWith("/account/settings", {
      state: { passwordChanged: true },
    })
  })

  it("does not submit when fields are empty", async () => {
    const user = userEvent.setup()

    await user.click(screen.getByRole("button", { name: /save password/i }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /enter current password/i })).not.toBeNull()
    })
    expect(mockUpdatePassword).not.toHaveBeenCalled()
  })

  it("shows an error when the current password is incorrect", async () => {
    const user = userEvent.setup()
    mockUpdatePassword.mockRejectedValue(clerkError("form_password_incorrect"))

    await user.type(screen.getByLabelText(/current password/i), "wrongpass1")
    await user.type(screen.getByLabelText(/choose a new password/i), "abcd12345")
    await user.click(screen.getByRole("button", { name: /save password/i }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /current password is incorrect/i })).not.toBeNull()
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("redirects to sign-in when clerk is disabled", async () => {
    cleanup()
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: false })
    await renderAndLoadAsync(<ChangePassword assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/sign-in")
    })
  })

  it("redirects to sign-in page when the user is not signed in", async () => {
    cleanup()
    jest.restoreAllMocks()
    setupUserContext({ loggedIn: false })
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
    ;(useAuth as jest.Mock).mockReturnValue({ isLoaded: true, isSignedIn: false })
    await renderAndLoadAsync(<ChangePassword assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/sign-in")
    })
  })

  it("does not submit when the clerk user is not verified", async () => {
    cleanup()
    ;(useSession as jest.Mock).mockReturnValue({ session: null })
    await renderAndLoadAsync(<ChangePassword assetPaths={{}} />)

    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/current password/i), "abcd1234")
    await user.type(screen.getByLabelText(/choose a new password/i), "abcd12345")
    await user.click(screen.getByRole("button", { name: /save password/i }))

    await waitFor(() => {
      expect(mockStartVerification).not.toHaveBeenCalled()
    })
    expect(mockUpdatePassword).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it("redirects to settings when the user does not have a password", async () => {
    cleanup()
    mockNavigate.mockClear()
    ;(useUser as jest.Mock).mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      user: { passwordEnabled: false, updatePassword: mockUpdatePassword },
    })
    await renderAndLoadAsync(<ChangePassword assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/account/settings", { replace: true })
    })
  })

  it("redirects a counselor acting for an applicant to settings without showing the form", async () => {
    cleanup()
    mockNavigate.mockClear()
    setupUserContext({ loggedIn: true, mockProfile: { ...mockProfileStub, isDelegated: true } })
    await renderAndLoadAsync(<ChangePassword assetPaths={{}} />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/account/settings", { replace: true })
    })
    expect(screen.queryByLabelText(/current password/i)).toBeNull()
  })

  it("does not show the form when the profile request fails", async () => {
    cleanup()
    mockNavigate.mockClear()
    setupUserContext({ loggedIn: true, hasProfile: false, profileMissing: false })
    await renderAndLoadAsync(<ChangePassword assetPaths={{}} />)

    expect(screen.queryByLabelText(/current password/i)).toBeNull()
    expect(mockNavigate).not.toHaveBeenCalled()
  })
})
