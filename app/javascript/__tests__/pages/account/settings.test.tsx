import React from "react"
import {
  renderAndLoadAsync,
  mockWindowLocation,
  restoreWindowLocation,
} from "../../__util__/renderUtils"
import SettingsPage from "../../../pages/account/settings"
import { fireEvent, screen, within, act, waitFor } from "@testing-library/react"
import { authenticatedPut, get, put } from "../../../api/apiService"
import { mockProfileStub, setupUserContext } from "../../__util__/accountUtils"
import { useFeatureFlag } from "../../../hooks/useFeatureFlag"
import { useAuth, useUser } from "@clerk/react"
import { useLocation, useNavigate } from "react-router"
import { getUpdateEmailPath } from "../../../util/routeUtil"
import { AUTH_FLOW, UNLEASH_FLAG } from "../../../modules/constants"
import * as authStatus from "../../../authentication/session/authStatus"

jest.mock("../../../api/apiService", () => ({
  authenticatedPut: jest.fn(),
  authenticatedGet: jest.fn(),
  get: jest.fn(),
  put: jest.fn(),
}))

jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useNavigate: jest.fn(),
  useLocation: jest.fn(),
}))

jest.mock("../../../hooks/useFeatureFlag", () => ({
  useFeatureFlag: jest.fn(() => ({ flagsReady: true, unleashFlag: true })),
}))

jest.mock("@clerk/react", () => {
  const Clerk = jest.requireActual("@clerk/react")
  return {
    ...Clerk,
    ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: jest.fn(),
    useUser: jest.fn(),
    useSignUp: () => ({ fetchStatus: "idle", signUp: {} }),
    useSession: () => ({ session: null }),
  }
})

const mockAgencies = [
  { id: "123", name: "Test Agency A", shortName: "A" },
  { id: "456", name: "Test Agency B", shortName: "B" },
]

const fillAndSubmitDevisePassword = async (currentPassword: string, newPassword?: string) => {
  const newPasswordField = screen.getByLabelText(/choose a new password/i)
  const passwordForm = newPasswordField.closest("form") as HTMLElement

  await act(async () => {
    fireEvent.change(screen.getByLabelText(/current password/i), {
      target: { value: currentPassword },
    })
    if (newPassword !== undefined) {
      fireEvent.change(newPasswordField, { target: { value: newPassword } })
    }
    fireEvent.click(within(passwordForm).getByRole("button", { name: "Save password" }))
    await Promise.resolve()
  })
}

const contactEmailNote = /also use this email address to contact you/i

const expectUsualEmailSection = () => {
  expect(screen.getByRole("button", { name: /change email/i })).toBeEnabled()
  expect(screen.queryByText(/as a housing counselor, you must/i)).not.toBeInTheDocument()
  expect(screen.getByText(contactEmailNote)).toBeInTheDocument()
}

describe("<SettingsPage />", () => {
  describe("when the user is signed in", () => {
    let promise
    let originalLocation: Location
    let mockNavigate: jest.Mock

    beforeEach(async () => {
      document.documentElement.lang = "en"
      originalLocation = mockWindowLocation()
      ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
      setupUserContext({ loggedIn: true })
      ;(get as jest.Mock).mockResolvedValue({ data: { agencies: [] } })
      ;(useUser as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        user: { passwordEnabled: true },
        primaryEmailAddress: { emailAddress: "test@example.com" },
      })
      mockNavigate = jest.fn()
      ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
      ;(useLocation as jest.Mock).mockReturnValue({
        pathname: "/account/settings",
        state: null,
      })
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        getToken: jest.fn().mockResolvedValue("clerk-session-token"),
        has: jest.fn().mockReturnValue(true),
      })
      promise = Promise.resolve()
      await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
    })

    afterEach(() => {
      jest.restoreAllMocks()
      restoreWindowLocation(originalLocation)
    })

    it("shows the correct header text", () => {
      const title = screen.getByRole("heading", { name: "Account settings", level: 1 })

      expect(title).not.toBeNull()
    })

    describe("when the user updates their name and DOB", () => {
      it("updates Name", async () => {
        ;(put as jest.Mock).mockResolvedValue({
          data: {
            contact: { ...mockProfileStub, firstName: "NewFirstName", lastName: "NewLastName" },
          },
        })

        const button = screen.getByRole("button", { name: "Save name" })
        const firstNameField: Element = screen.getByRole("textbox", {
          name: /first name/i,
        })
        const lastNameField: Element = screen.getByRole("textbox", {
          name: /last name/i,
        })

        await act(async () => {
          fireEvent.change(firstNameField, { target: { value: "NewFirstName" } })
          fireEvent.change(lastNameField, { target: { value: "NewLastName" } })
          expect(
            screen.getByText("We will update any applications you have not submitted yet.")
          ).not.toBeNull()
          const closeButton = screen.getByLabelText("Close")

          fireEvent.click(closeButton)
          fireEvent.click(button)
          await promise
        })

        expect(screen.getByText("Name updated.")).toBeInTheDocument()

        await act(async () => {
          const closeButton = screen.getByLabelText("Close")
          fireEvent.click(closeButton)

          await promise
        })

        expect(
          screen.queryByText(
            "We sent you an email. Check your email and follow the link to finish changing your information."
          )
        ).toBeNull()

        expect(screen.getByText("Name updated.")).not.toBeVisible()

        expect(put).toHaveBeenCalledWith(
          "/api/v1/account/update",
          expect.objectContaining({
            contact: expect.objectContaining({
              firstName: "NewFirstName",
              lastName: "NewLastName",
            }),
          }),
          { headers: { Authorization: "Bearer clerk-session-token" } }
        )

        expect(firstNameField.getAttribute("value")).toBe("NewFirstName")

        expect(lastNameField.getAttribute("value")).toBe("NewLastName")
      })

      it("updates DOB", async () => {
        ;(put as jest.Mock).mockResolvedValue({
          data: {
            contact: {
              ...mockProfileStub,
              DOB: "2000-02-06",
              dobObject: { birthYear: "2000", birthMonth: "02", birthDay: "06" },
            },
          },
        })

        const dobButton = screen.getByRole("button", { name: "Save date of birth" })
        const monthField: Element = screen.getByRole("spinbutton", {
          name: /month/i,
        })
        const dayField: Element = screen.getByRole("spinbutton", {
          name: /day/i,
        })
        const yearField: Element = screen.getByRole("spinbutton", {
          name: /year/i,
        })

        await act(async () => {
          fireEvent.change(monthField, { target: { value: 2 } })
          fireEvent.change(dayField, { target: { value: 6 } })
          fireEvent.change(yearField, { target: { value: 2000 } })
          expect(
            screen.getByText("We will update any applications you have not submitted yet.")
          ).not.toBeNull()
          const closeButton = screen.getByLabelText("Close")

          fireEvent.click(closeButton)

          fireEvent.click(dobButton)
          await promise
        })

        expect(
          screen.queryByText("We will update any applications you have not submitted yet.")
        ).toBeNull()
        expect(screen.getByText("Date of birth updated.")).toBeInTheDocument()

        await act(async () => {
          const closeButton = screen.getByLabelText("Close")
          fireEvent.click(closeButton)
          await promise
        })

        expect(screen.getByText("Date of birth updated.")).not.toBeVisible()

        expect(put).toHaveBeenCalledWith(
          "/api/v1/account/update",
          expect.objectContaining({
            contact: expect.objectContaining({
              DOB: "2000-02-06",
            }),
          }),
          { headers: { Authorization: "Bearer clerk-session-token" } }
        )
      })

      it("blocks a DOB update if invalid", async () => {
        const dobButton = screen.getByRole("button", { name: "Save date of birth" })
        const monthField: Element = screen.getByRole("spinbutton", {
          name: /month/i,
        })
        const dayField: Element = screen.getByRole("spinbutton", {
          name: /day/i,
        })
        const yearField: Element = screen.getByRole("spinbutton", {
          name: /year/i,
        })

        await act(async () => {
          fireEvent.change(monthField, { target: { value: 15 } }) // invalid
          fireEvent.change(dayField, { target: { value: 6 } })
          fireEvent.change(yearField, { target: { value: 2000 } })
          fireEvent.click(dobButton)
          await promise
        })

        expect(put).not.toHaveBeenCalled()

        await act(async () => {
          fireEvent.change(monthField, { target: { value: 2 } })
          fireEvent.change(dayField, { target: { value: 74 } }) // invalid
          fireEvent.change(yearField, { target: { value: 2000 } })
          fireEvent.click(dobButton)
          await promise
        })

        expect(put).not.toHaveBeenCalled()

        await act(async () => {
          fireEvent.change(monthField, { target: { value: 2 } })
          fireEvent.change(dayField, { target: { value: 6 } })
          fireEvent.change(yearField, { target: { value: 1823 } }) // invalid
          fireEvent.click(dobButton)
          await promise
        })

        expect(put).not.toHaveBeenCalled()
      })

      it("does not update name or DOB when getting the token throws", async () => {
        const tokenSpy = jest.spyOn(authStatus, "bearerToken").mockImplementation(() => {
          throw new Error("no session")
        })

        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: "Save name" }))
          fireEvent.click(screen.getByRole("button", { name: "Save date of birth" }))
          await Promise.resolve()
        })

        await waitFor(() => expect(tokenSpy).toHaveBeenCalledTimes(2))
        expect(put).not.toHaveBeenCalled()
      })

      it("does not update name or DOB when there is no token", async () => {
        const tokenSpy = jest.spyOn(authStatus, "bearerToken").mockReturnValue(null)

        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: "Save name" }))
          fireEvent.click(screen.getByRole("button", { name: "Save date of birth" }))
          await Promise.resolve()
        })

        await waitFor(() => expect(tokenSpy).toHaveBeenCalledTimes(2))
        expect(put).not.toHaveBeenCalled()
      })
      it("does not update DOB when getting the token throws", async () => {
        const tokenSpy = jest.spyOn(authStatus, "bearerToken").mockImplementation(() => {
          throw new Error("no session")
        })

        await act(async () => {
          fireEvent.change(screen.getByRole("spinbutton", { name: /month/i }), {
            target: { value: 2 },
          })
          fireEvent.change(screen.getByRole("spinbutton", { name: /day/i }), {
            target: { value: 6 },
          })
          fireEvent.change(screen.getByRole("spinbutton", { name: /year/i }), {
            target: { value: 2000 },
          })
          fireEvent.click(screen.getByRole("button", { name: "Save date of birth" }))
          await Promise.resolve()
        })

        await waitFor(() => expect(tokenSpy).toHaveBeenCalled())
        expect(put).not.toHaveBeenCalled()
      })

      it("does not update DOB when there is no token", async () => {
        const tokenSpy = jest.spyOn(authStatus, "bearerToken").mockReturnValue(null)

        await act(async () => {
          fireEvent.change(screen.getByRole("spinbutton", { name: /month/i }), {
            target: { value: 2 },
          })
          fireEvent.change(screen.getByRole("spinbutton", { name: /day/i }), {
            target: { value: 6 },
          })
          fireEvent.change(screen.getByRole("spinbutton", { name: /year/i }), {
            target: { value: 2000 },
          })
          fireEvent.click(screen.getByRole("button", { name: "Save date of birth" }))
          await Promise.resolve()
        })

        await waitFor(() => expect(tokenSpy).toHaveBeenCalled())
        expect(put).not.toHaveBeenCalled()
      })
    })
    describe("the email section", () => {
      it("navigates to the update login email page", async () => {
        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: /change email/i }))
          await promise
        })

        expect(mockNavigate).toHaveBeenCalledWith(getUpdateEmailPath(), {
          state: { flow: AUTH_FLOW.UPDATE_EMAIL },
        })
      })
    })
    describe("the password section", () => {
      it("shows a change password button when the user has a password", () => {
        expect(screen.getByRole("button", { name: "Change password" })).not.toBeNull()
        expect(screen.getByText("••••••••")).not.toBeNull()
        expect(screen.queryByRole("button", { name: "Add password" })).toBeNull()
      })

      it("navigates to the change password page", async () => {
        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: "Change password" }))
          await promise
        })

        expect(mockNavigate).toHaveBeenCalledWith("/change-password", {
          state: { accountSettingsFlow: true },
        })
      })
    })
    describe("renders the correct errors", () => {
      it("name Errors", async () => {
        ;(put as jest.Mock).mockRejectedValue({
          response: {
            data: {
              errors: {
                firstName: ["unknown error"],
                lastName: ["unknown error"],
                full_messages: ["unknown error", "unknown error"],
              },
            },
          },
        })

        const button = screen.getByRole("button", { name: "Save name" })
        const firstNameField: Element = screen.getByRole("textbox", {
          name: /first name/i,
        })

        const lastNameField: Element = screen.getByRole("textbox", {
          name: /last name/i,
        })

        await act(async () => {
          fireEvent.change(firstNameField, { target: { value: "" } })
          fireEvent.change(lastNameField, { target: { value: "" } })
          fireEvent.click(button)
          await promise
        })

        expect(screen.getAllByText("Enter first name")).toHaveLength(2)
        expect(screen.getAllByText("Enter last name")).toHaveLength(2)

        await act(async () => {
          screen
            .getByRole("button", {
              name: /enter last name/i,
            })
            .dispatchEvent(new MouseEvent("click"))
          await promise
        })

        expect(firstNameField).toHaveFocus()

        await act(async () => {
          fireEvent.change(firstNameField, { target: { value: "First Name" } })
          fireEvent.change(lastNameField, { target: { value: "Last Name" } })
          fireEvent.click(button)
          await promise
        })

        expect(
          screen.getAllByRole("button", {
            name: /something went wrong/i,
          })
        ).not.toBeNull()
        expect(
          screen.getAllByText(/something went wrong\. try again or check back later/i)
        ).not.toBeNull()
      })

      it("date of birth errors", async () => {
        const dobButton = screen.getByRole("button", { name: "Save date of birth" })
        const monthField: Element = screen.getByRole("spinbutton", {
          name: /month/i,
        })
        const dayField: Element = screen.getByRole("spinbutton", {
          name: /day/i,
        })
        const yearField: Element = screen.getByRole("spinbutton", {
          name: /year/i,
        })

        await act(async () => {
          fireEvent.change(monthField, { target: { value: 45 } }) // invalid
          fireEvent.change(dayField, { target: { value: 56 } }) // invalid
          fireEvent.change(yearField, { target: { value: 1800 } }) // invalid
          fireEvent.click(dobButton)

          await promise
        })
        expect(
          screen.getByRole("button", {
            name: /enter a valid date of birth/i,
          })
        ).not.toBeNull()

        await act(async () => {
          fireEvent.change(monthField, { target: { value: 1 } })
          fireEvent.change(dayField, { target: { value: 56 } }) // invalid
          fireEvent.change(yearField, { target: { value: 1800 } }) // invalid
          fireEvent.click(dobButton)

          await promise
        })
        expect(
          screen.getByRole("button", {
            name: /enter a valid date of birth/i,
          })
        ).not.toBeNull()

        await act(async () => {
          fireEvent.change(monthField, { target: { value: 1 } })
          fireEvent.change(dayField, { target: { value: 1 } }) // invalid
          fireEvent.change(yearField, { target: { value: 202 } }) // invalid
          fireEvent.click(dobButton)

          await promise
        })
        expect(
          screen.getByRole("button", {
            name: /enter a valid date of birth/i,
          })
        ).not.toBeNull()

        await act(async () => {
          fireEvent.change(monthField, { target: { value: 1 } })
          fireEvent.change(dayField, { target: { value: 56 } }) // invalid
          fireEvent.change(yearField, { target: { value: 1999 } })
          fireEvent.click(dobButton)

          await promise
        })
        expect(
          screen.getByRole("button", {
            name: /enter a valid date of birth/i,
          })
        ).not.toBeNull()
        expect(
          screen.getByText(/enter a valid date of birth\. enter date like: mm dd yyyy/i)
        ).not.toBeNull()
        expect(
          screen.queryByText(
            /you must be 18 or older\. if you are under 18, email to get info on housing resources for youth/i
          )
        ).toBeNull()
        ;(put as jest.Mock).mockRejectedValueOnce({
          response: {
            status: 422, // Indicates that the age is too young
            data: {
              message: "Unprocessable Entity",
            },
          },
        })
        await act(async () => {
          fireEvent.change(monthField, { target: { value: 1 } })
          fireEvent.change(dayField, { target: { value: 12 } })
          fireEvent.change(yearField, { target: { value: 1998 } })
          fireEvent.click(dobButton)

          await promise
        })
        expect(
          screen.getByText(/enter a valid date of birth\. enter date like: mm dd yyyy/i)
        ).not.toBeNull()
        ;(put as jest.Mock).mockRejectedValueOnce({
          response: {
            status: 500, // General server error
          },
        })
        await act(async () => {
          fireEvent.change(monthField, { target: { value: 1 } })
          fireEvent.change(dayField, { target: { value: 12 } })
          fireEvent.change(yearField, { target: { value: 1998 } })
          fireEvent.click(dobButton)

          await promise
        })
        expect(
          screen.getByText(/something went wrong\. try again or check back later/i)
        ).not.toBeNull()
      })
    })
    it("saving name server errors", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined)
      ;(put as jest.Mock)
        .mockRejectedValueOnce({
          response: {
            data: { errors: { lastName: ["unknown error"], full_messages: ["unknown error"] } },
          },
        })
        .mockRejectedValueOnce({ response: { data: {} } })

      const saveNameButton = screen.getByRole("button", { name: "Save name" })

      await act(async () => {
        fireEvent.click(saveNameButton)
        await Promise.resolve()
      })
      expect(
        (await screen.findAllByText(/something went wrong\. try again or check back later/i)).length
      ).toBeGreaterThan(0)
      await waitFor(() => expect(saveNameButton).not.toBeDisabled())

      await act(async () => {
        fireEvent.click(saveNameButton)
        await Promise.resolve()
      })
      await waitFor(() =>
        expect(errorSpy).toHaveBeenCalledWith("Unhandled name update error", expect.anything())
      )
    })
  })

  describe("when the user has no password", () => {
    let originalLocation: Location
    let mockNavigate: jest.Mock

    beforeEach(async () => {
      document.documentElement.lang = "en"
      originalLocation = mockWindowLocation()
      ;(useFeatureFlag as jest.Mock).mockReturnValue({
        flagsReady: true,
        unleashFlag: true,
      })
      setupUserContext({ loggedIn: true })
      ;(get as jest.Mock).mockResolvedValue({ data: { agencies: [] } })
      ;(useUser as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        user: { passwordEnabled: false },
      })
      mockNavigate = jest.fn()
      ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
      ;(useLocation as jest.Mock).mockReturnValue({
        pathname: "/account/settings",
        state: null,
      })
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        getToken: jest.fn().mockResolvedValue("clerk-session-token"),
        has: jest.fn().mockReturnValue(true),
      })
      await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
    })

    afterEach(() => {
      jest.restoreAllMocks()
      restoreWindowLocation(originalLocation)
    })

    it("shows an add password button", () => {
      expect(screen.getByRole("button", { name: "Add password" })).not.toBeNull()
      expect(screen.queryByRole("button", { name: "Change password" })).toBeNull()
      expect(screen.queryByText("••••")).toBeNull()
    })

    it("navigates to the add password page with the account settings flow state", async () => {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Add password" }))
        await Promise.resolve()
      })

      expect(mockNavigate).toHaveBeenCalledWith("/add-password", {
        state: { accountSettingsFlow: true },
      })
    })
  })

  describe("when arriving after a password change", () => {
    let originalLocation: Location
    let mockNavigate: jest.Mock

    beforeEach(async () => {
      document.documentElement.lang = "en"
      originalLocation = mockWindowLocation()
      ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
      setupUserContext({ loggedIn: true })
      ;(get as jest.Mock).mockResolvedValue({ data: { agencies: [] } })
      ;(useUser as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        user: { passwordEnabled: true },
      })
      mockNavigate = jest.fn()
      ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
      ;(useLocation as jest.Mock).mockReturnValue({
        pathname: "/account/settings",
        state: { passwordChanged: true },
      })
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        getToken: jest.fn().mockResolvedValue("clerk-session-token"),
        has: jest.fn().mockReturnValue(true),
      })
      await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
    })

    afterEach(() => {
      jest.restoreAllMocks()
      restoreWindowLocation(originalLocation)
    })

    it("shows the confirmation banner and clears the navigation state", () => {
      expect(screen.getByText("New password saved.")).not.toBeNull()
      expect(mockNavigate).toHaveBeenCalledWith("/account/settings", {
        replace: true,
        state: null,
      })
    })

    it("dismisses the banner", async () => {
      await act(async () => {
        fireEvent.click(screen.getByLabelText("Close"))
        await Promise.resolve()
      })

      expect(screen.getByText("New password saved.")).not.toBeVisible()
    })
  })

  describe("when the user grants their housing counselor agency access", () => {
    let originalLocation: Location
    let mockContext: ReturnType<typeof setupUserContext>

    afterEach(() => {
      jest.restoreAllMocks()
      restoreWindowLocation(originalLocation)
    })

    describe("when the feature flag is enabled", () => {
      beforeEach(async () => {
        document.documentElement.lang = "en"
        originalLocation = mockWindowLocation()
        ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
        ;(useLocation as jest.Mock).mockReturnValue({
          pathname: "/account/settings",
          state: null,
        })
        mockContext = setupUserContext({ loggedIn: true })
        ;(get as jest.Mock).mockResolvedValue({ data: { agencies: mockAgencies } })
        await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
      })

      it("renders the housing counselor section on the page", async () => {
        expect(
          await screen.findByRole("group", {
            name: /share your account with a counseling agency/i,
          })
        ).toBeInTheDocument()
        expect(screen.getByRole("button", { name: /share my account/i })).toBeInTheDocument()
      })

      it("shares access with a housing counselor agency when the user clicks the share button", async () => {
        ;(put as jest.Mock).mockResolvedValue({
          data: {
            contact: {
              ...mockProfileStub,
              housingCounselingAgencyId: "123",
            },
          },
        })

        const agencySelect = await screen.findByLabelText(/counseling agency/i)
        const agreeCheckbox = screen.getByLabelText(/i agree to share my account with this agency/i)
        const shareButton = screen.getByRole("button", { name: /share my account/i })

        await act(async () => {
          fireEvent.change(agencySelect, { target: { value: "123" } })
          fireEvent.click(agreeCheckbox)
          fireEvent.click(shareButton)
          await Promise.resolve()
        })

        expect(
          await screen.findByText(
            /you shared your account\. we sent a confirmation to your email\./i
          )
        ).toBeInTheDocument()
        expect(put).toHaveBeenCalledWith(
          "/api/v1/account/update-housing-counselor",
          expect.objectContaining({
            contact: expect.objectContaining({
              housingCounselingAgencyId: "123",
            }),
          }),
          { headers: { Authorization: "Bearer clerk-session-token" } }
        )
        expect(mockContext.saveProfile).toHaveBeenCalledWith(
          expect.objectContaining({
            housingCounselingAgencyId: "123",
          })
        )
      })

      it("shows an access granted toast", async () => {
        ;(put as jest.Mock).mockResolvedValue({
          data: {
            contact: {
              ...mockProfileStub,
              housingCounselingAgencyId: "123",
            },
          },
        })

        const agencySelect = await screen.findByLabelText(/counseling agency/i)
        const agreeCheckbox = screen.getByLabelText(/i agree to share my account with this agency/i)

        await act(async () => {
          fireEvent.change(agencySelect, { target: { value: "123" } })
          fireEvent.click(agreeCheckbox)
          fireEvent.click(screen.getByRole("button", { name: /share my account/i }))
          await Promise.resolve()
        })

        expect(
          await screen.findByText(
            /you shared your account\. we sent a confirmation to your email\./i
          )
        ).toBeInTheDocument()
        expect(
          screen.queryByText(
            /you stopped sharing your account\. we sent a confirmation to your email\./i
          )
        ).toBeNull()
      })

      it("shows an access revoked toast", async () => {
        ;(put as jest.Mock)
          .mockResolvedValueOnce({
            data: {
              contact: {
                ...mockProfileStub,
                housingCounselingAgencyId: "123",
              },
            },
          })
          .mockResolvedValueOnce({
            data: {
              contact: {
                ...mockProfileStub,
                housingCounselingAgencyId: null,
              },
            },
          })

        const agencySelect = await screen.findByLabelText(/counseling agency/i)
        const agreeCheckbox = screen.getByLabelText(/i agree to share my account with this agency/i)

        await act(async () => {
          fireEvent.change(agencySelect, { target: { value: "123" } })
          fireEvent.click(agreeCheckbox)
          fireEvent.click(screen.getByRole("button", { name: /share my account/i }))
          await Promise.resolve()
        })

        expect(
          await screen.findByText(
            /you shared your account\. we sent a confirmation to your email\./i
          )
        ).toBeInTheDocument()

        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: /stop sharing/i }))
          await Promise.resolve()
        })

        expect(
          await screen.findByText(
            /you stopped sharing your account\. we sent a confirmation to your email\./i
          )
        ).toBeInTheDocument()
        expect(
          screen.queryByText(/you shared your account\. we sent a confirmation to your email\./i)
        ).toBeNull()
      })

      it("does not show a success toast when sharing fails", async () => {
        ;(put as jest.Mock).mockRejectedValue(new Error("Network error"))

        const agencySelect = await screen.findByLabelText(/counseling agency/i)
        const agreeCheckbox = screen.getByLabelText(/i agree to share my account with this agency/i)
        const shareButton = screen.getByRole("button", { name: /share my account/i })

        await act(async () => {
          fireEvent.change(agencySelect, { target: { value: "123" } })
          fireEvent.click(agreeCheckbox)
          fireEvent.click(shareButton)
          await Promise.resolve()
        })

        expect(
          screen.queryByText(/you shared your account\. we sent a confirmation to your email\./i)
        ).toBeNull()
      })
    })

    describe("when the user revokes their housing counselor agency access", () => {
      beforeEach(async () => {
        document.documentElement.lang = "en"
        originalLocation = mockWindowLocation()
        ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
        ;(useLocation as jest.Mock).mockReturnValue({
          pathname: "/account/settings",
          state: null,
        })
        mockContext = setupUserContext({
          loggedIn: true,
          mockProfile: {
            ...mockProfileStub,
            housingCounselingAgencyId: "123",
          },
        })
        ;(get as jest.Mock).mockResolvedValue({ data: { agencies: mockAgencies } })
        await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
      })

      it("revokes housing counselor access when the user clicks the revoke button", async () => {
        ;(put as jest.Mock).mockResolvedValue({
          data: {
            contact: {
              ...mockProfileStub,
              housingCounselingAgencyId: null,
              housingCounselingAgencyName: null,
              housingCounselingAgencyLastModified: null,
            },
          },
        })

        expect(
          await screen.findByText(/your account is shared with test agency a/i)
        ).toBeInTheDocument()

        const revokeButton = screen.getByRole("button", { name: /stop sharing/i })

        await act(async () => {
          fireEvent.click(revokeButton)
          await Promise.resolve()
        })

        expect(
          await screen.findByText(
            /you stopped sharing your account\. we sent a confirmation to your email\./i
          )
        ).toBeInTheDocument()
        expect(put).toHaveBeenCalledWith(
          "/api/v1/account/update-housing-counselor",
          expect.objectContaining({
            contact: expect.objectContaining({
              housingCounselingAgencyId: null,
            }),
          }),
          { headers: { Authorization: "Bearer clerk-session-token" } }
        )
        expect(mockContext.saveProfile).toHaveBeenCalledWith(
          expect.objectContaining({
            housingCounselingAgencyId: null,
            housingCounselingAgencyName: null,
            housingCounselingAgencyLastModified: null,
          })
        )
      })

      it("does not show a success toast when revoking fails", async () => {
        ;(put as jest.Mock).mockRejectedValue(new Error("Network error"))

        expect(
          await screen.findByText(/your account is shared with test agency a/i)
        ).toBeInTheDocument()

        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: /stop sharing/i }))
          await Promise.resolve()
        })

        expect(
          screen.queryByText(
            /you stopped sharing your account\. we sent a confirmation to your email\./i
          )
        ).toBeNull()
        expect(
          screen.queryByText(/you shared your account\. we sent a confirmation to your email\./i)
        ).toBeNull()
      })
    })

    describe("when the feature flag is disabled", () => {
      beforeEach(async () => {
        document.documentElement.lang = "en"
        originalLocation = mockWindowLocation()
        ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: false })
        ;(useLocation as jest.Mock).mockReturnValue({
          pathname: "/account/settings",
          state: null,
        })
        setupUserContext({ loggedIn: true })
        ;(get as jest.Mock).mockResolvedValue({ data: { agencies: mockAgencies } })
        await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
      })

      it("does not render the housing counselor section", () => {
        expect(
          screen.queryByRole("group", {
            name: /share your account with a counseling agency/i,
          })
        ).toBeNull()
        expect(screen.queryByRole("button", { name: /share my account/i })).toBeNull()
      })
    })
  })

  // TODO: DAH-4262 cleanup after clerk flag is on
  // DAH-4320: a housing counselor signed in as themselves can't change their own email.
  // DAH-4317: nor can they share their own account with an agency.
  describe("a housing counselor's own settings", () => {
    const statusUrl = "/api/v1/housing-counselor/status"
    let originalLocation: Location

    const renderSettings = async ({
      isHousingCounselor = true,
      isDelegated = false,
      hcFlagEnabled = true,
      statusRequestFails = false,
      statusPending = false,
    } = {}) => {
      document.documentElement.lang = "en"
      originalLocation = mockWindowLocation()
      ;(useFeatureFlag as jest.Mock).mockImplementation((flagName: string) => ({
        flagsReady: true,
        unleashFlag: flagName === UNLEASH_FLAG.HOUSING_COUNSELOR_ACCESS ? hcFlagEnabled : true,
      }))
      setupUserContext({ loggedIn: true, mockProfile: { ...mockProfileStub, isDelegated } })
      ;(get as jest.Mock).mockImplementation((url: string) => {
        if (url !== statusUrl) return Promise.resolve({ data: { agencies: [] } })
        if (statusPending) return new Promise(() => {})
        return statusRequestFails
          ? Promise.reject(new Error("Network Error"))
          : Promise.resolve({ data: { isHousingCounselor } })
      })
      ;(useUser as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        user: { passwordEnabled: true },
        primaryEmailAddress: { emailAddress: "test@example.com" },
      })
      ;(useNavigate as jest.Mock).mockReturnValue(jest.fn())
      ;(useLocation as jest.Mock).mockReturnValue({ pathname: "/account/settings", state: null })
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        getToken: jest.fn().mockResolvedValue("clerk-session-token"),
        has: jest.fn().mockReturnValue(true),
      })
      await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
    }

    const statusRequested = () =>
      (get as jest.Mock).mock.calls.some(([url]: [string]) => url === statusUrl)

    afterEach(() => {
      jest.restoreAllMocks()
      restoreWindowLocation(originalLocation)
    })

    it("tells a counselor signed in as themselves how to change their email", async () => {
      await renderSettings()

      expect(
        await screen.findByText(/to change your email address as a housing counselor, you must:/i)
      ).toBeInTheDocument()
      expect(
        screen.getByText(/create a dahlia account with your new email address/i)
      ).toBeInTheDocument()
      expect(screen.getByRole("link", { name: "sfhousinginfo@sfgov.org" })).toHaveAttribute(
        "href",
        "mailto:sfhousinginfo@sfgov.org"
      )
      expect(screen.queryByText(contactEmailNote)).not.toBeInTheDocument()
    })

    it("disables changing email for a counselor signed in as themselves", async () => {
      await renderSettings()

      await waitFor(() =>
        expect(screen.getByRole("button", { name: /change email/i })).toBeDisabled()
      )
    })

    it("asks for the counselor status with the Clerk session token", async () => {
      await renderSettings()

      await waitFor(() =>
        expect(get).toHaveBeenCalledWith(statusUrl, {
          headers: { Authorization: "Bearer clerk-session-token" },
        })
      )
    })

    it("asks for the counselor status once per page load", async () => {
      await renderSettings({ isHousingCounselor: false })
      await screen.findByRole("button", { name: /share my account/i })

      const statusRequests = (get as jest.Mock).mock.calls.filter(
        ([url]: [string]) => url === statusUrl
      )
      expect(statusRequests).toHaveLength(1)
    })

    it("shows the applicant's email but disables changing it for a counselor acting for an applicant", async () => {
      await renderSettings({ isDelegated: true })

      expect(screen.getByText(mockProfileStub.email)).toBeInTheDocument()
      expect(screen.queryByText("test@example.com")).not.toBeInTheDocument()
      expect(screen.getByRole("button", { name: /change email/i })).toBeDisabled()
      expect(statusRequested()).toBe(false)
    })

    it("disables changing the password for a counselor acting for an applicant", async () => {
      await renderSettings({ isDelegated: true })

      expect(screen.getByRole("button", { name: /change password/i })).toBeDisabled()
    })

    it("lets a counselor signed in as themselves change their password", async () => {
      await renderSettings()

      expect(screen.getByRole("button", { name: /change password/i })).toBeEnabled()
    })

    it("shows the usual email section to someone who is not a counselor", async () => {
      await renderSettings({ isHousingCounselor: false })

      await waitFor(() => expect(statusRequested()).toBe(true))
      expectUsualEmailSection()
    })

    it("shows the usual email section when the feature flag is off", async () => {
      await renderSettings({ hcFlagEnabled: false })

      expectUsualEmailSection()
      expect(statusRequested()).toBe(false)
    })

    it("shows the usual email section when the status request fails", async () => {
      await renderSettings({ statusRequestFails: true })

      await waitFor(() => expect(statusRequested()).toBe(true))
      expectUsualEmailSection()
    })
    it("disables the account fields for a counselor acting for an applicant", async () => {
      await renderSettings({ isDelegated: true })

      expect(screen.getByRole("textbox", { name: /first name/i })).toBeDisabled()
      expect(screen.getByRole("textbox", { name: /last name/i })).toBeDisabled()
      expect(screen.getByRole("spinbutton", { name: /month/i })).toBeDisabled()
      expect(screen.getByRole("spinbutton", { name: /day/i })).toBeDisabled()
      expect(screen.getByRole("spinbutton", { name: /year/i })).toBeDisabled()
      expect(screen.getByRole("button", { name: "Save name" })).toBeDisabled()
      expect(screen.getByRole("button", { name: "Save date of birth" })).toBeDisabled()
      expect(screen.getByRole("button", { name: "Change password" })).toBeDisabled()
    })
    it("hides the share section from a counselor signed in as themselves", async () => {
      await renderSettings()

      expect(
        await screen.findByText(/to change your email address as a housing counselor, you must:/i)
      ).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /share my account/i })).toBeNull()
    })

    it("shows the share section to someone who is not a counselor", async () => {
      await renderSettings({ isHousingCounselor: false })

      expect(await screen.findByRole("button", { name: /share my account/i })).toBeInTheDocument()
    })

    it("shows the share section to a counselor acting for an applicant", async () => {
      await renderSettings({ isDelegated: true })

      expect(await screen.findByRole("button", { name: /share my account/i })).toBeInTheDocument()
      expect(statusRequested()).toBe(false)
    })

    it("does not show the share section while the counselor status is loading", async () => {
      await renderSettings({ statusPending: true })

      await waitFor(() => expect(statusRequested()).toBe(true))
      expect(screen.getByRole("button", { name: "Save name" })).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /share my account/i })).toBeNull()
    })

    it("shows the share section when the counselor status request fails", async () => {
      await renderSettings({ statusRequestFails: true })

      await waitFor(() => expect(statusRequested()).toBe(true))
      expect(await screen.findByRole("button", { name: /share my account/i })).toBeInTheDocument()
    })
  })

  describe("the Devise legacy sections", () => {
    let originalLocation: Location

    beforeEach(async () => {
      document.documentElement.lang = "en"
      originalLocation = mockWindowLocation()
      jest.clearAllMocks()
      ;(useFeatureFlag as jest.Mock).mockImplementation((flagName: string) => ({
        flagsReady: true,
        unleashFlag: flagName !== UNLEASH_FLAG.CLERK_AUTH,
      }))
      setupUserContext({ loggedIn: true })
      ;(get as jest.Mock).mockResolvedValue({ data: { agencies: [] } })
      ;(useUser as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        user: { passwordEnabled: true },
      })
      ;(useNavigate as jest.Mock).mockReturnValue(jest.fn())
      ;(useLocation as jest.Mock).mockReturnValue({ pathname: "/account/settings", state: null })
      await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
    })

    afterEach(() => {
      jest.restoreAllMocks()
      restoreWindowLocation(originalLocation)
    })

    it("saves the password, shows the banner, and closes it", async () => {
      ;(authenticatedPut as jest.Mock).mockResolvedValue({ data: { status: "success" } })

      await fillAndSubmitDevisePassword("abcd1234", "abcd1234!")

      expect(authenticatedPut).toHaveBeenCalledWith(
        "/api/v1/auth/password",
        expect.objectContaining({
          current_password: "abcd1234",
          password: "abcd1234!",
          password_confirmation: "abcd1234!",
        })
      )
      expect(screen.getByText("Your changes have been saved.")).toBeInTheDocument()

      await act(async () => {
        fireEvent.click(screen.getByLabelText("Close"))
        await Promise.resolve()
      })

      expect(screen.queryByText("Your changes have been saved.")).toBeNull()
    })

    it("shows the server error in the error summary", async () => {
      ;(authenticatedPut as jest.Mock).mockRejectedValueOnce({
        response: {
          status: 422,
          data: { errors: { full_messages: ["Current password is invalid"] } },
        },
      })

      await fillAndSubmitDevisePassword("abcd1234", "password1")

      expect(
        screen.getByRole("button", { name: /current password is incorrect/i })
      ).toBeInTheDocument()
      expect(screen.queryByText("Your changes have been saved.")).toBeNull()
    })

    it("does not call the API when the new password is empty", async () => {
      await fillAndSubmitDevisePassword("abcd1234")

      expect(authenticatedPut).not.toHaveBeenCalled()
    })

    it("closes the email banners", async () => {
      ;(authenticatedPut as jest.Mock).mockResolvedValue({ data: {} })
      const emailField = screen.getByRole("textbox", { name: /email/i })

      await act(async () => {
        fireEvent.change(emailField, { target: { value: "new@example.com" } })
        fireEvent.click(screen.getByLabelText("Close")) // line 219
        fireEvent.click(screen.getByRole("button", { name: /save email/i }))
        await Promise.resolve()
      })

      await act(async () => {
        fireEvent.click(screen.getByLabelText("Close")) // line 226
        await Promise.resolve()
      })

      expect(screen.queryByText(/check your email/i)).toBeNull()
    })
    it("shows an error when the Devise email update fails", async () => {
      ;(authenticatedPut as jest.Mock).mockRejectedValueOnce({ response: { status: 500 } })

      await act(async () => {
        fireEvent.change(screen.getByRole("textbox", { name: /email/i }), {
          target: { value: "new@example.com" },
        })
        fireEvent.click(screen.getByRole("button", { name: /save email/i }))
        await Promise.resolve()
      })

      expect(
        await screen.findByText(/something went wrong\. try again or check back later/i)
      ).toBeInTheDocument()
      expect(authenticatedPut).toHaveBeenCalledWith("/api/v1/auth", {
        user: { email: "new@example.com" },
      })
    })

    it("saves name and date of birth and closes the saved banners", async () => {
      const response = { data: { contact: { ...mockProfileStub, DOB: "2000-02-06" } } }
      ;(put as jest.Mock).mockResolvedValue(response)
      ;(authenticatedPut as jest.Mock).mockResolvedValue(response)

      // Name
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Save name" }))
        await Promise.resolve()
      })

      const nameSaved = await screen.findByText("Your changes have been saved.")
      await act(async () => {
        fireEvent.click(within(nameSaved.parentElement).getByLabelText("Close"))
        await Promise.resolve()
      })
      expect(screen.queryByText("Your changes have been saved.")).toBeNull()

      // Date of birth
      await act(async () => {
        fireEvent.change(screen.getByRole("spinbutton", { name: /month/i }), {
          target: { value: 2 },
        })
        fireEvent.change(screen.getByRole("spinbutton", { name: /day/i }), { target: { value: 6 } })
        fireEvent.change(screen.getByRole("spinbutton", { name: /year/i }), {
          target: { value: 2000 },
        })
        fireEvent.click(screen.getByRole("button", { name: "Save date of birth" }))
        await Promise.resolve()
      })

      const dobSaved = await screen.findByText("Your changes have been saved.")
      await act(async () => {
        fireEvent.click(within(dobSaved.parentElement).getByLabelText("Close"))
        await Promise.resolve()
      })
      expect(screen.queryByText("Your changes have been saved.")).toBeNull()
    })
  })
  describe("when arriving after a failed reverification", () => {
    let originalLocation: Location
    let mockNavigate: jest.Mock

    beforeEach(async () => {
      document.documentElement.lang = "en"
      originalLocation = mockWindowLocation()
      ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
      setupUserContext({ loggedIn: true })
      ;(get as jest.Mock).mockResolvedValue({ data: { agencies: [] } })
      ;(useUser as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        user: { passwordEnabled: true },
      })
      ;(useAuth as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        getToken: jest.fn().mockResolvedValue("clerk-session-token"),
        has: jest.fn().mockReturnValue(true),
      })
      mockNavigate = jest.fn()
      ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
      ;(useLocation as jest.Mock).mockReturnValue({
        pathname: "/account/settings",
        state: { reverificationFailed: true },
      })
      await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
    })

    afterEach(() => {
      jest.restoreAllMocks()
      restoreWindowLocation(originalLocation)
    })

    it("shows the failure banner", () => {
      expect(screen.getByText("Reverification failed. Please try again.")).not.toBeNull()
    })
  })
  describe("when arriving after a failed email change", () => {
    let originalLocation: Location
    let mockNavigate: jest.Mock

    beforeEach(async () => {
      document.documentElement.lang = "en"
      originalLocation = mockWindowLocation()
      ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: true, unleashFlag: true })
      setupUserContext({ loggedIn: true })
      ;(get as jest.Mock).mockResolvedValue({ data: { agencies: [] } })
      ;(useUser as jest.Mock).mockReturnValue({
        isLoaded: true,
        isSignedIn: true,
        user: { passwordEnabled: true },
      })
      mockNavigate = jest.fn()
      ;(useNavigate as jest.Mock).mockReturnValue(mockNavigate)
      ;(useLocation as jest.Mock).mockReturnValue({
        pathname: "/account/settings",
        state: { emailChangeFailed: true },
      })
      await renderAndLoadAsync(<SettingsPage assetPaths={{}} />)
    })

    afterEach(() => {
      jest.restoreAllMocks()
      restoreWindowLocation(originalLocation)
    })

    it("shows the error banner and clears the navigation state", () => {
      expect(
        screen.getByText("Error updating your email. Please try again or contact us.")
      ).not.toBeNull()
      expect(mockNavigate).toHaveBeenCalledWith("/account/settings", {
        replace: true,
        state: null,
      })
    })
  })
})
