import React from "react"
import { useClerk, useSignIn } from "@clerk/react"
import { screen, waitFor, within, cleanup } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { useNavigate } from "react-router"
import { ForgotPasswordFlow } from "../../authentication/ForgotPasswordFlow"
import { AuthSessionProvider } from "../../authentication/session/AuthSessionProvider"
import {
  renderAndLoadAsync,
  mockWindowLocation,
  restoreWindowLocation,
} from "../__util__/renderUtils"
import { setupUserContext } from "../__util__/accountUtils"
import { AUTH_FLOW } from "../../modules/constants"

jest.mock("@clerk/react", () => {
  const Clerk = jest.requireActual("@clerk/react")
  return {
    ...Clerk,
    ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: jest.fn(() => ({ isLoaded: true, isSignedIn: false })),
    useSignIn: jest.fn(),
    useClerk: jest.fn(),
  }
})

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useNavigate: jest.fn(),
}))

const submit = async (email = "test@example.com") => {
  const user = userEvent.setup()
  const emailGroup = screen.getByRole("group", { name: /email/i })
  await user.type(within(emailGroup).getByRole("textbox"), email)
  await user.click(screen.getByRole("button", { name: /get a code/i }))
}
describe("<ForgotPasswordFlow />", () => {
  let originalLocation: Location
  let mockNavigate: jest.Mock
  let mockSignInCreate: jest.Mock
  let mockSendResetCode: jest.Mock

  beforeEach(async () => {
    document.documentElement.lang = "en"
    originalLocation = mockWindowLocation()
    setupUserContext({ loggedIn: false })
    mockNavigate = jest.fn()
    mockSignInCreate = jest.fn().mockResolvedValue({ error: null })
    mockSendResetCode = jest.fn().mockResolvedValue({ error: null })
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    ;(useClerk as jest.Mock).mockReturnValue({ client: undefined })
    ;(useSignIn as jest.Mock).mockReturnValue({
      fetchStatus: "idle",
      signIn: {
        create: mockSignInCreate,
        resetPasswordEmailCode: { sendCode: mockSendResetCode },
      },
    })
    await renderAndLoadAsync(
      <AuthSessionProvider>
        <ForgotPasswordFlow />
      </AuthSessionProvider>
    )
  })

  afterEach(() => {
    restoreWindowLocation(originalLocation)
    jest.restoreAllMocks()
    cleanup()
  })

  it("shows the forgot password form", () => {
    expect(screen.getByRole("heading", { name: /forgot password/i, level: 1 })).not.toBeNull()
    expect(screen.getByRole("group", { name: /email/i })).not.toBeNull()
    expect(screen.getByRole("button", { name: /get a code/i })).not.toBeNull()
  })

  // Given I'm on the forgot password page
  // When a screen reader focuses the "Get a code" button
  // Then it announces "Get a code to sign in to DAHLIA", and sighted users still see "Get a code"
  it("gives the Get a code button a descriptive accessible name", () => {
    const getCodeButton = screen.getByRole("button", { name: "Get a code to sign in to DAHLIA" })
    expect(getCodeButton).toHaveTextContent("Get a code")
  })

  it("sends an email with reset code and routes to the verification code page", async () => {
    await submit()

    await waitFor(() => {
      expect(mockSignInCreate).toHaveBeenCalledWith({ identifier: "test@example.com" })
    })
    expect(mockSendResetCode).toHaveBeenCalledWith()
    expect(mockNavigate).toHaveBeenCalledWith("/forgot-password/code", {
      state: {
        verificationCodeEmailAddress: "test@example.com",
        flow: AUTH_FLOW.FORGOT_PASSWORD,
      },
    })
  })

  it("redirects to sign in with err=code when requesting forgot password fails", async () => {
    const createError = { errors: [{ code: "resource_not_found" }] }
    jest.spyOn(console, "error").mockImplementation(() => {})
    mockSignInCreate.mockResolvedValue({ error: createError })

    await submit()

    await waitFor(() => {
      expect(mockSignInCreate).toHaveBeenCalledWith({ identifier: "test@example.com" })
    })
    expect(console.error).toHaveBeenCalledWith("Forgot password error:", createError)
    expect(mockSendResetCode).not.toHaveBeenCalled()
    expect(mockNavigate).toHaveBeenCalledWith("/sign-in?err=code")
  })

  it("does not submit when sign-in is currently fetching", async () => {
    cleanup()
    ;(useSignIn as jest.Mock).mockReturnValue({
      fetchStatus: "fetching",
      signIn: {
        create: mockSignInCreate,
        resetPasswordEmailCode: { sendCode: mockSendResetCode },
      },
    })
    await renderAndLoadAsync(
      <AuthSessionProvider>
        <ForgotPasswordFlow />
      </AuthSessionProvider>
    )

    await submit()

    expect(mockSignInCreate).not.toHaveBeenCalled()
    expect(mockSendResetCode).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })
})
