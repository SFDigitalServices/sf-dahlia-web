import React from "react"
import { useSignIn, useSignUp } from "@clerk/react"
import { screen, waitFor, within, cleanup } from "@testing-library/react"
import { userEvent } from "@testing-library/user-event"
import { useNavigate } from "react-router"
import CreateAnAccount from "../../../pages/account/create-an-account"
import {
  renderAndLoadAsync,
  mockWindowLocation,
  restoreWindowLocation,
} from "../../__util__/renderUtils"
import { setupUserContext } from "../../__util__/accountUtils"
import { AUTH_FLOW } from "../../../modules/constants"

jest.mock("@clerk/react", () => {
  const Clerk = jest.requireActual("@clerk/react")
  return {
    ...Clerk,
    ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: jest.fn(() => ({ isLoaded: true, isSignedIn: false })),
    useSignUp: jest.fn(),
    useSession: () => ({ session: null }),
    useUser: jest.fn(),
    useSignIn: jest.fn(),
    useClerk: () => ({ client: undefined }),
  }
})

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useNavigate: jest.fn(),
}))

describe("<CreateAnAccount />", () => {
  let originalLocation: Location
  let mockNavigate: jest.Mock
  let mockSignUpCreate: jest.Mock
  let mockSendEmailCode: jest.Mock
  let mockSignInCreate: jest.Mock
  let mockSignInSendCode: jest.Mock
  let mockSignInResource: {
    create: jest.Mock
    status: string
    emailCode: { sendCode: jest.Mock }
  }

  beforeEach(async () => {
    document.documentElement.lang = "en"
    originalLocation = mockWindowLocation()
    setupUserContext({ loggedIn: false })
    mockNavigate = jest.fn()
    ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
    mockSignUpCreate = jest.fn().mockResolvedValue({ error: undefined })
    mockSendEmailCode = jest.fn().mockResolvedValue({ error: null })
    mockSignInCreate = jest.fn().mockResolvedValue({ error: undefined })
    mockSignInSendCode = jest.fn().mockResolvedValue({ error: undefined })
    mockSignInResource = {
      create: mockSignInCreate,
      status: "needs_first_factor",
      emailCode: {
        sendCode: mockSignInSendCode,
      },
    }
    ;(useSignUp as jest.Mock).mockReturnValue({
      fetchStatus: "idle",
      signUp: {
        create: mockSignUpCreate,
        status: "missing_requirements",
        unverifiedFields: ["email_address"],
        missingFields: [],
        verifications: {
          sendEmailCode: mockSendEmailCode,
        },
      },
    })
    ;(useSignIn as jest.Mock).mockReturnValue({
      fetchStatus: "idle",
      signIn: mockSignInResource,
    })
    await renderAndLoadAsync(<CreateAnAccount assetPaths={{}} />)
  })

  afterEach(() => {
    restoreWindowLocation(originalLocation)
    cleanup()
  })

  it("shows the create account form", () => {
    expect(screen.getByRole("heading", { name: /create an account/i, level: 1 })).not.toBeNull()
    expect(screen.getByText(/enter your email address and we'll send you a code/i)).not.toBeNull()
    expect(screen.getByRole("button", { name: /get a code/i })).not.toBeNull()
    expect(screen.getByRole("heading", { name: /already have an account\?/i })).not.toBeNull()

    const signInLink = screen.getByRole("link", {
      name: "Sign in to DAHLIA if you already have an account",
    })
    expect(signInLink.getAttribute("href")).toBe("/sign-in")

    expect(screen.getByRole("heading", { name: /get help/i })).not.toBeNull()
  })

  // Given I'm on the create account page
  // When a screen reader focuses the "Get a code" button
  // Then it announces "Get a code to set up a DAHLIA account", and sighted users still see "Get a code"
  it("gives the Get a code button a descriptive accessible name", () => {
    const getCodeButton = screen.getByRole("button", {
      name: "Get a code to set up a DAHLIA account",
    })
    expect(getCodeButton).toHaveTextContent("Get a code")
  })

  // Given I'm on the create account page
  // When a screen reader focuses the "Sign in" link
  // Then it announces "Sign in to DAHLIA if you already have an account", and it still goes to sign in
  it("gives the Sign in link a descriptive accessible name", () => {
    const signInLink = screen.getByRole("link", {
      name: "Sign in to DAHLIA if you already have an account",
    })
    expect(signInLink).toHaveTextContent("Sign in")
    expect(signInLink.getAttribute("href")).toBe("/sign-in")
  })

  it("shows an error when email is missing", async () => {
    const user = userEvent.setup()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    const emailField = within(emailGroup).getByRole("textbox")

    await user.click(emailField)
    await user.tab()

    expect(screen.getByText("Enter email address like: example@web.com")).not.toBeNull()
  })

  it("initializes the account creation process", async () => {
    const user = userEvent.setup()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    const emailField = within(emailGroup).getByRole("textbox")

    await user.type(emailField, "test@example.com")
    await user.click(screen.getByRole("button", { name: /get a code/i }))

    await waitFor(() => {
      expect(mockSignUpCreate).toHaveBeenCalledWith({
        emailAddress: "test@example.com",
        locale: "en",
        unsafeMetadata: { locale: "en" },
      })
    })

    expect(mockSendEmailCode).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith("/create-account/code", {
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.CREATE_ACCOUNT },
    })
  })

  it("shows a too many codes error and stays on the page when the code is rate-limited", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    mockSendEmailCode.mockResolvedValueOnce({
      error: { errors: [{ code: "verification_code_rate_limit_exceeded" }] },
    })
    const user = userEvent.setup()
    const emailField = within(screen.getByRole("group", { name: /email/i })).getByRole("textbox")

    await user.type(emailField, "test@example.com")
    await user.click(screen.getByRole("button", { name: /get a code/i }))

    expect(await screen.findByText(/you requested too many codes/i)).not.toBeNull()
    expect(mockNavigate).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it("transfers from create-an-account to sign-in flow when the account already exists", async () => {
    mockSignUpCreate.mockResolvedValueOnce({
      error: { errors: [{ code: "form_identifier_exists" }] },
    })
    const user = userEvent.setup()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    const emailField = within(emailGroup).getByRole("textbox")

    await user.type(emailField, "test@example.com")
    await user.click(screen.getByRole("button", { name: /get a code/i }))

    await waitFor(() => {
      expect(mockSignInCreate).toHaveBeenCalledWith({
        identifier: "test@example.com",
        signUpIfMissing: true,
      })
    })
    expect(mockSignInSendCode).toHaveBeenCalledTimes(1)
    expect(mockSendEmailCode).not.toHaveBeenCalled()
    expect(mockNavigate).toHaveBeenCalledWith("/sign-in/code", {
      state: { verificationCodeEmailAddress: "test@example.com", flow: AUTH_FLOW.SIGN_IN },
    })
  })

  it("logs an error when transfer sign-in creation fails", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const signInCreateError = { errors: [{ code: "bad_request" }] }
    mockSignUpCreate.mockResolvedValueOnce({
      error: { errors: [{ code: "form_identifier_exists" }] },
    })
    mockSignInCreate.mockResolvedValueOnce({ error: signInCreateError })
    const user = userEvent.setup()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    const emailField = within(emailGroup).getByRole("textbox")

    await user.type(emailField, "test@example.com")
    await user.click(screen.getByRole("button", { name: /get a code/i }))

    await waitFor(() => {
      expect(mockSignInCreate).toHaveBeenCalledWith({
        identifier: "test@example.com",
        signUpIfMissing: true,
      })
    })
    expect(consoleError).toHaveBeenCalledWith("Sign in get code error:", signInCreateError)
    expect(mockSignInSendCode).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it("logs an error when transfer sign-in send code fails", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    const sendCodeError = { errors: [{ code: "rate_limited" }] }
    mockSignUpCreate.mockResolvedValueOnce({
      error: { errors: [{ code: "form_identifier_exists" }] },
    })
    mockSignInSendCode.mockResolvedValueOnce({ error: sendCodeError })
    const user = userEvent.setup()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    const emailField = within(emailGroup).getByRole("textbox")

    await user.type(emailField, "test@example.com")
    await user.click(screen.getByRole("button", { name: /get a code/i }))

    await waitFor(() => {
      expect(mockSignInSendCode).toHaveBeenCalledTimes(1)
    })
    expect(consoleError).toHaveBeenCalledWith("Sign in send code error:", sendCodeError)
    expect(mockNavigate).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })

  it("logs an error when transfer sign-in status is not first factor", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {})
    mockSignUpCreate.mockResolvedValueOnce({
      error: { errors: [{ code: "form_identifier_exists" }] },
    })
    mockSignInResource.status = "complete"
    const user = userEvent.setup()
    const emailGroup = screen.getByRole("group", { name: /email/i })
    const emailField = within(emailGroup).getByRole("textbox")

    await user.type(emailField, "test@example.com")
    await user.click(screen.getByRole("button", { name: /get a code/i }))

    await waitFor(() => {
      expect(mockSignInSendCode).toHaveBeenCalledTimes(1)
    })
    expect(consoleError).toHaveBeenCalledWith("Sign in code error:", "complete")
    expect(mockNavigate).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })
})
