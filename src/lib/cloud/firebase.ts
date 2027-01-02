// Everything that talks to Google's servers. Loaded only once someone has an account, so Forge opens just as fast without one.
import { initializeApp } from 'firebase/app'
import { browserLocalPersistence, connectAuthEmulator, deleteUser, GoogleAuthProvider, indexedDBLocalPersistence, initializeAuth, signInWithCredential, signOut } from 'firebase/auth'
import {
  collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, limit, orderBy, query, runTransaction, serverTimestamp, setDoc,
  Timestamp, updateDoc, where, writeBatch, type DocumentReference, type QuerySnapshot,
} from 'firebase/firestore/lite'
import type { CheckIn } from '../types'
import { cloudConfig } from './config'
import type { Doc, Remote } from './sync'

export interface User {
  uid: string
  name: string
  email: string
  photo: string
}

export interface Member { uid: string; name: string; photo: string; at: number }
export interface Post { id: string; by: string; name: string; kind: 'check-in' | 'message'; week: string; body: string; at: number }
export interface Comment { id: string; post: string; by: string; name: string; text: string; at: number }
export interface Feed { name: string; owner: string; code: string; members: Member[]; posts: Post[]; comments: Comment[] }

const { local, clientId: _, ...options } = cloudConfig!
const app = initializeApp(options)
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
const db = getFirestore(app)
if (local) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

const code = () => Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => b.toString(16).padStart(2, '0')).join('')
const ms = (x: unknown) => (x instanceof Timestamp ? x.toMillis() : Date.now())
const rows = <T,>(snap: QuerySnapshot) => snap.docs.map((d) => ({ ...d.data(), id: d.id, at: ms(d.data().at) }) as T)

/** What went wrong, in words, and whether trying again later is likely to help. */
export function explain(e: unknown): { text: string; later: boolean } {
  const c = String((e as { code?: string })?.code ?? '')
  if (/unavailable|network|deadline|cancelled/.test(c) || e instanceof TypeError) return { text: "Can't reach your account. Check your connection.", later: true }
  if (/resource-exhausted/.test(c)) return { text: "Google's free daily limit has been reached. Saving starts again tomorrow, and nothing is lost.", later: true }
  if (/permission-denied/.test(c)) return { text: "Your account wouldn't allow that.", later: false }
  if (/unauthenticated|user-token|user-disabled|user-not-found/.test(c)) return { text: 'Sign in again to keep saving.', later: false }
  if (/invalid-credential|invalid-idp|missing-or-invalid-nonce|account-exists/.test(c)) return { text: "Google didn't accept that sign-in. Try again.", later: false }
  return { text: (e as Error)?.message || 'Something went wrong.', later: false }
}
export const isDenied = (e: unknown) => (e as { code?: string })?.code === 'permission-denied'

export async function signIn(idToken: string): Promise<User> {
  const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken))
  return { uid: user.uid, name: user.displayName ?? '', email: user.email ?? '', photo: user.photoURL ?? '' }
}
export const leave = () => signOut(auth)
export async function signedInAs(): Promise<string | null> {
  await auth.authStateReady()
  return auth.currentUser?.uid ?? null
}

const pieces = (uid: string) => collection(db, 'users', uid, 'pieces')

export const remoteFor = (uid: string): Remote => ({
  async changes(since) {
    // Looks back two minutes further than needed, in case two saves were stamped slightly out of order.
    const from = where('at', '>', Timestamp.fromMillis(Math.max(0, since - 120_000)))
    const snap = await getDocs(since ? query(pieces(uid), from) : pieces(uid))
    return {
      docs: snap.docs.map((d) => ({ piece: d.id, text: d.data().text, version: d.data().version })),
      seen: snap.docs.reduce((t, d) => Math.max(t, ms(d.data().at)), since),
    }
  },
  save: (docs: Doc[]) => runTransaction(db, async (t) => {
    const refs = docs.map((d) => doc(pieces(uid), d.piece))
    const have = await Promise.all(refs.map((r) => t.get(r)))
    if (have.some((h, i) => (h.exists() ? h.data().version : 0) !== docs[i].version)) return false
    docs.forEach((d, i) => t.set(refs[i], { text: d.text, version: d.version + 1, at: serverTimestamp() }))
    return true
  }),
})

async function removeAll(refs: DocumentReference[]) {
  for (let i = 0; i < refs.length; i += 200) {
    const batch = writeBatch(db)
    refs.slice(i, i + 200).forEach((r) => batch.delete(r))
    await batch.commit()
  }
}

/** Removes everything the account holds, then the account itself. The group is left first. */
export async function deleteAccount(uid: string, group: string | null) {
  if (group) await leaveGroup(group, uid)
  await removeAll((await getDocs(pieces(uid))).docs.map((d) => d.ref))
  await removeReminder(uid)
  if (auth.currentUser?.uid === uid) await deleteUser(auth.currentUser)
}

// Monday reminders. Until the setup has been run with the rules for them, Google refuses these, which means there are none.

const refusedMeansNone = (e: unknown) => { if (isDenied(e)) return null; throw e }
const reminder = (uid: string) => doc(db, 'reminders', uid)
export const pushKey = (): Promise<string | null> => getDoc(doc(db, 'public', 'push')).then((d) => d.data()?.key ?? null, refusedMeansNone)
/** The phone it goes to, or null when it's off. */
export const reminderFor = (uid: string): Promise<string | null> => getDoc(reminder(uid)).then((d) => d.data()?.endpoint ?? null, refusedMeansNone)
export const removeReminder = (uid: string) => deleteDoc(reminder(uid)).catch(refusedMeansNone)
export const saveReminder = (uid: string, phone: { endpoint: string; p256dh: string; auth: string }, done: string) => setDoc(reminder(uid), { ...phone, done, sent: '' })
/** Nobody gets reminded about a week they've already done. */
export const markDone = (uid: string, week: string) => updateDoc(reminder(uid), { done: week }).catch((e) => { if (!isDenied(e) && (e as { code?: string }).code !== 'not-found') throw e })

// Groups

const g = (gid: string) => doc(db, 'groups', gid)
const inside = (gid: string, what: 'members' | 'posts' | 'comments') => collection(db, 'groups', gid, what)
const badge = (me: User) => ({ name: (me.name || me.email.split('@')[0] || 'Friend').slice(0, 40), photo: /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\/.{1,400}$/.test(me.photo) ? me.photo : '' })

export async function createGroup(name: string, me: User): Promise<string> {
  const gid = code()
  const invite = code()
  await setDoc(g(gid), { name, owner: me.uid, code: invite, at: serverTimestamp() })
  await setDoc(doc(inside(gid, 'members'), me.uid), { ...badge(me), code: invite, at: serverTimestamp() })
  return gid
}

/** Returns the group's name, or null when the invite no longer works. */
export async function joinGroup(gid: string, invite: string, me: User): Promise<string | null> {
  const here = () => getDoc(g(gid)).then((d) => (d.data()?.name as string) ?? null, (e) => { if (isDenied(e)) return null; throw e })
  const already = await here()
  if (already) return already
  try {
    await setDoc(doc(inside(gid, 'members'), me.uid), { ...badge(me), code: invite, at: serverTimestamp() })
  } catch (e) {
    if (isDenied(e)) return null
    throw e
  }
  return here()
}

export async function loadFeed(gid: string): Promise<Feed> {
  const [group, members, posts] = await Promise.all([getDoc(g(gid)), getDocs(inside(gid, 'members')), getDocs(query(inside(gid, 'posts'), orderBy('at', 'desc'), limit(60)))])
  const list = rows<Post>(posts)
  const comments: Comment[] = []
  for (let i = 0; i < list.length; i += 30) {
    const some = list.slice(i, i + 30).map((p) => p.id)
    comments.push(...rows<Comment>(await getDocs(query(inside(gid, 'comments'), where('post', 'in', some)))))
  }
  const { name, owner, code: invite } = group.data() as { name: string; owner: string; code: string }
  return {
    name, owner, code: invite, posts: list, comments: comments.sort((a, b) => a.at - b.at),
    members: members.docs.map((d) => ({ uid: d.id, name: d.data().name, photo: d.data().photo, at: ms(d.data().at) })).sort((a, b) => a.at - b.at),
  }
}

export const sendMessage = (gid: string, me: Member, text: string) =>
  setDoc(doc(inside(gid, 'posts'), code()), { by: me.uid, name: me.name, kind: 'message', week: '', body: JSON.stringify({ text }), at: serverTimestamp() })

export async function postCheckIn(gid: string, uid: string, c: CheckIn) {
  const ref = doc(inside(gid, 'posts'), `${c.id}_${uid}`)
  const [mine, old] = await Promise.all([getDoc(doc(inside(gid, 'members'), uid)), getDoc(ref)])
  const { mood, went, aim, workouts, planned, classes, change } = c
  const body = JSON.stringify({ mood, went, aim, workouts, planned, classes, change })
  if (old.exists()) await updateDoc(ref, { body, name: mine.data()!.name })
  else await setDoc(ref, { by: uid, name: mine.data()!.name, kind: 'check-in', week: c.id, body, at: serverTimestamp() })
}

export const addComment = (gid: string, me: Member, post: string, text: string) =>
  setDoc(doc(inside(gid, 'comments'), code()), { post, by: me.uid, name: me.name, text, at: serverTimestamp() })
export const removeComment = (gid: string, id: string) => deleteDoc(doc(inside(gid, 'comments'), id))

export async function removePost(gid: string, id: string) {
  await removeAll((await getDocs(query(inside(gid, 'comments'), where('post', '==', id)))).docs.map((d) => d.ref))
  await deleteDoc(doc(inside(gid, 'posts'), id))
}

export const rename = (gid: string, uid: string, name: string) => updateDoc(doc(inside(gid, 'members'), uid), { name })
/** Old invite links stop working. */
export const newInvite = (gid: string) => updateDoc(g(gid), { code: code() })

async function removeWords(gid: string, uid: string) {
  for (const p of (await getDocs(query(inside(gid, 'posts'), where('by', '==', uid)))).docs) await removePost(gid, p.id)
  await removeAll((await getDocs(query(inside(gid, 'comments'), where('by', '==', uid)))).docs.map((d) => d.ref))
}

/** For the person who runs the group. The invite changes too, so they can't come straight back in. */
export async function removeMember(gid: string, uid: string) {
  await newInvite(gid)
  await deleteDoc(doc(inside(gid, 'members'), uid))
  await removeWords(gid, uid)
}

/** Takes your posts and comments with you. The group passes to whoever joined first, or goes when nobody is left. */
export async function leaveGroup(gid: string, uid: string) {
  let group
  try {
    group = await getDoc(g(gid))
  } catch (e) {
    if (isDenied(e)) return // already out
    throw e
  }
  await removeWords(gid, uid)
  if (group.data()?.owner === uid) {
    const next = (await getDocs(inside(gid, 'members'))).docs.filter((m) => m.id !== uid).sort((a, b) => ms(a.data().at) - ms(b.data().at))[0]
    if (next) await updateDoc(g(gid), { owner: next.id })
    else await deleteDoc(g(gid))
  }
  await deleteDoc(doc(inside(gid, 'members'), uid))
}
