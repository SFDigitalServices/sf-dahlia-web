import { useContext, useEffect, useState } from "react"
import { getHousingCounselorStatus } from "../api/authApiService"
import UserContext from "../authentication/context/UserContext"
import { useAuthSession } from "../authentication/session/AuthSessionProvider"
import { bearerToken } from "../authentication/session/authStatus"
import { UNLEASH_FLAG } from "../modules/constants"
import { useFeatureFlag } from "./useFeatureFlag"

export type CounselorStatus = { signedInAsCounselor: boolean; counselorStatusSettled: boolean }

const UNKNOWN: CounselorStatus = { signedInAsCounselor: false, counselorStatusSettled: false }
const NOT_COUNSELOR: CounselorStatus = { signedInAsCounselor: false, counselorStatusSettled: true }

type StatusConditions = {
  flagsReady: boolean
  housingCounselorAccessEnabled: boolean
  profileLoaded: boolean
  actingAsThemselves: boolean
}

// Decides without a network request when it can; null means "ask Salesforce".
// Order matters: while flags or the profile load, their values read as "off"/"no
// profile", which would otherwise look like "not a counselor".
const statusWithoutLookup = ({
  flagsReady,
  housingCounselorAccessEnabled,
  profileLoaded,
  actingAsThemselves,
}: StatusConditions): CounselorStatus | null => {
  if (!flagsReady) return UNKNOWN
  if (!housingCounselorAccessEnabled) return NOT_COUNSELOR
  if (!profileLoaded) return UNKNOWN
  if (!actingAsThemselves) return NOT_COUNSELOR
  return null
}

// Display only (DAH-4320, DAH-4317). Rails refuses a counselor's own email and agency
// changes itself.
export const useSignedInAsHousingCounselor = (): CounselorStatus => {
  const { profile, initialStateLoaded } = useContext(UserContext)
  const { getCredentials } = useAuthSession()
  const { unleashFlag: housingCounselorAccessEnabled, flagsReady } = useFeatureFlag(
    UNLEASH_FLAG.HOUSING_COUNSELOR_ACCESS,
    false
  )
  const decided = statusWithoutLookup({
    flagsReady,
    housingCounselorAccessEnabled,
    // UserProvider never sets initialStateLoaded when a profile loads, only when it gives up
    // (signed out, missing, or failed), so either one means the profile has settled.
    profileLoaded: Boolean(profile) || Boolean(initialStateLoaded),
    actingAsThemselves: Boolean(profile) && !profile?.isDelegated,
  })
  const needsLookup = decided === null
  const [lookup, setLookup] = useState<CounselorStatus>(UNKNOWN)

  useEffect(() => {
    if (!needsLookup) return
    let superseded = false
    void (async () => {
      let isCounselor = false
      try {
        const sessionToken = bearerToken(await getCredentials())
        if (sessionToken) isCounselor = await getHousingCounselorStatus(sessionToken)
      } catch {
        // An unknown status shows the usual sections; Rails still refuses the change.
      }
      if (!superseded) setLookup({ signedInAsCounselor: isCounselor, counselorStatusSettled: true })
    })()
    return () => {
      superseded = true
      setLookup(UNKNOWN)
    }
  }, [needsLookup, getCredentials])

  return decided ?? lookup
}
