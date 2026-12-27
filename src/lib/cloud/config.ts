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
 * What keeps people's data private is firestore.rules. If this is null, everything to do with accounts is hidden.
 */
const LIVE: CloudConfig | null = {
  apiKey: 'AIzaSyBSgYYl5r9BOIDFwfCrzod-hC5sNLEUaUY',
  projectId: 'project-3478cd10-93f6-473d-8b3',
  appId: '1:660086873688:web:58bafc3efed42bb862b42d',
  clientId: '660086873688-cgt5fnn3coci18ogcuqiu27go52iquff.apps.googleusercontent.com',
}

const fromTests = import.meta.env.VITE_CLOUD as string | undefined
export const cloudConfig: CloudConfig | null = fromTests ? (JSON.parse(fromTests) as CloudConfig) : LIVE

/** Google doesn't allow its sign-in page inside an app's own web view, so the iPhone app build needs a different way in. */
export const hasAccounts = !!cloudConfig && !isNative
