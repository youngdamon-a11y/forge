import { isNative } from '../native'

export interface CloudConfig {
  apiKey: string
  projectId: string
  appId?: string
  /** The Web client ID from Firebase: Authentication, Sign-in method, Google. */
  clientId: string
  /** Set by the tests, to use a copy of Google's services running on this computer. */
  local?: boolean
}

/**
 * Forge's own Firebase project. These values only say which project to talk to and are meant to be public.
 * What keeps people's data private is firestore.rules. While this is null, everything to do with accounts is hidden.
 */
const LIVE: CloudConfig | null = null

const fromTests = import.meta.env.VITE_CLOUD as string | undefined
export const cloudConfig: CloudConfig | null = fromTests ? (JSON.parse(fromTests) as CloudConfig) : LIVE

/** Google doesn't allow its sign-in page inside an app's own web view, so the iPhone app build needs a different way in. */
export const hasAccounts = !!cloudConfig && !isNative
