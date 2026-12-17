import React from "react"
import { act, renderHook, waitFor } from "@testing-library/react"
import { useSignedInAsHousingCounselor } from "../../hooks/useSignedInAsHousingCounselor"
import UserContext, { ContextProps } from "../../authentication/context/UserContext"
import { useAuthSession } from "../../authentication/session/AuthSessionProvider"
import { getHousingCounselorStatus } from "../../api/authApiService"
import { useFeatureFlag } from "../../hooks/useFeatureFlag"
import { mockProfileStub } from "../__util__/accountUtils"

jest.mock("../../hooks/useFeatureFlag", () => ({ useFeatureFlag: jest.fn() }))
jest.mock("../../authentication/session/AuthSessionProvider", () => ({
  useAuthSession: jest.fn(),
}))
jest.mock("../../api/authApiService", () => ({ getHousingCounselorStatus: jest.fn() }))

const UNKNOWN = { signedInAsCounselor: false, counselorStatusSettled: false }
const NOT_COUNSELOR = { signedInAsCounselor: false, counselorStatusSettled: true }
const COUNSELOR = { signedInAsCounselor: true, counselorStatusSettled: true }

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const settle = async <T,>(
  lookup: { promise: Promise<T>; resolve: (value: T) => void },
  value: T
) => {
  lookup.resolve(value)
  await lookup.promise
}

const setFlag = ({ ready = true, enabled = true } = {}) => {
  ;(useFeatureFlag as jest.Mock).mockReturnValue({ flagsReady: ready, unleashFlag: enabled })
}

describe("useSignedInAsHousingCounselor", () => {
  let context: Partial<ContextProps>
  const getCredentials = jest.fn()

  const renderStatusHook = () =>
    renderHook(() => useSignedInAsHousingCounselor(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <UserContext.Provider value={context}>{children}</UserContext.Provider>
      ),
    })

  beforeEach(() => {
    // The real signed-in shape: UserProvider saves the Clerk profile without ever setting
    // initialStateLoaded (only its sign-out actions do).
    context = { profile: { ...mockProfileStub, isDelegated: false }, initialStateLoaded: false }
    getCredentials.mockResolvedValue({ kind: "bearerToken", token: "clerk-session-token" })
    ;(useAuthSession as jest.Mock).mockReturnValue({ getCredentials })
    ;(getHousingCounselorStatus as jest.Mock).mockResolvedValue(true)
    setFlag()
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it("is unknown while feature flags load", () => {
    setFlag({ ready: false, enabled: false })

    expect(renderStatusHook().result.current).toEqual(UNKNOWN)
    expect(getHousingCounselorStatus).not.toHaveBeenCalled()
  })

  it("is known not to be a counselor right away when the flag is off", () => {
    setFlag({ enabled: false })

    expect(renderStatusHook().result.current).toEqual(NOT_COUNSELOR)
    expect(getHousingCounselorStatus).not.toHaveBeenCalled()
  })

  it("is unknown while the profile loads", () => {
    context = { profile: undefined, initialStateLoaded: false }

    expect(renderStatusHook().result.current).toEqual(UNKNOWN)
  })

  // Regression (review app): a loaded profile with initialStateLoaded still false left the
  // hook unknown forever, so update-email rendered nothing and counselors weren't locked.
  it("looks up a signed-in user whose profile loaded", async () => {
    const { result } = renderStatusHook()

    await waitFor(() => expect(result.current).toEqual(COUNSELOR))
  })

  it("is not a counselor, without a lookup, when the profile failed to load", () => {
    context = { profile: undefined, initialStateLoaded: true, profileMissing: true }

    expect(renderStatusHook().result.current).toEqual(NOT_COUNSELOR)
    expect(getHousingCounselorStatus).not.toHaveBeenCalled()
  })

  it("is not a counselor, without a lookup, when acting for an applicant", () => {
    context.profile = { ...mockProfileStub, isDelegated: true }

    expect(renderStatusHook().result.current).toEqual(NOT_COUNSELOR)
    expect(getHousingCounselorStatus).not.toHaveBeenCalled()
  })

  it("is unknown until the counselor lookup answers, then a counselor", async () => {
    const lookup = deferred<boolean>()
    ;(getHousingCounselorStatus as jest.Mock).mockReturnValue(lookup.promise)

    const { result } = renderStatusHook()
    expect(result.current).toEqual(UNKNOWN)

    await act(() => settle(lookup, true))
    expect(result.current).toEqual(COUNSELOR)
    expect(getHousingCounselorStatus).toHaveBeenCalledWith("clerk-session-token")
  })

  it("is known not to be a counselor when the lookup fails", async () => {
    ;(getHousingCounselorStatus as jest.Mock).mockRejectedValue(new Error("Network Error"))

    const { result } = renderStatusHook()

    await waitFor(() => expect(result.current).toEqual(NOT_COUNSELOR))
  })

  // Review finding: the counselor status must not outlive the conditions that set it.
  it("stops reporting a counselor when the flag turns off", async () => {
    const { result, rerender } = renderStatusHook()
    await waitFor(() => expect(result.current).toEqual(COUNSELOR))

    setFlag({ enabled: false })
    rerender()

    expect(result.current).toEqual(NOT_COUNSELOR)
  })

  it("stops reporting a counselor when the profile becomes delegated", async () => {
    const { result, rerender } = renderStatusHook()
    await waitFor(() => expect(result.current).toEqual(COUNSELOR))

    context = { ...context, profile: { ...mockProfileStub, isDelegated: true } }
    rerender()

    expect(result.current).toEqual(NOT_COUNSELOR)
  })

  // Review finding: a lookup that is superseded must not apply its late answer.
  it("ignores a late answer from a lookup that was superseded", async () => {
    const firstLookup = deferred<boolean>()
    const secondLookup = deferred<boolean>()
    ;(getHousingCounselorStatus as jest.Mock)
      .mockReturnValueOnce(firstLookup.promise)
      .mockReturnValueOnce(secondLookup.promise)
    const { result, rerender } = renderStatusHook()
    await waitFor(() => expect(getHousingCounselorStatus).toHaveBeenCalledTimes(1))

    // Conditions change and change back, so a second lookup starts
    context = { ...context, profile: { ...mockProfileStub, isDelegated: true } }
    rerender()
    context = { ...context, profile: { ...mockProfileStub, isDelegated: false } }
    rerender()
    await waitFor(() => expect(getHousingCounselorStatus).toHaveBeenCalledTimes(2))

    await act(() => settle(firstLookup, true))
    expect(result.current).toEqual(UNKNOWN)

    await act(() => settle(secondLookup, false))
    expect(result.current).toEqual(NOT_COUNSELOR)
  })
})
