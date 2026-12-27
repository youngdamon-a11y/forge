// Checks who can see and change what, against a local copy of Firebase.
// Usage: npx firebase-tools emulators:exec --project demo-forge "node e2e/rules.mjs"
import { deleteApp, initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInAnonymously, signInWithCredential } from 'firebase/auth'
import { collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, serverTimestamp, setDoc, setLogLevel, updateDoc } from 'firebase/firestore/lite'

setLogLevel('silent') // Refusals are what we're testing for.

const apps = []
async function person(name, google = true) {
  const app = initializeApp({ apiKey: 'fake', projectId: 'demo-forge' }, name + Date.now())
  apps.push(app)
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const { user } = google
    ? await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: name + Date.now(), email: `${name}@example.com`, email_verified: true })))
    : await signInAnonymously(auth)
  const db = getFirestore(app)
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  return { uid: user.uid, at: (...path) => doc(db, ...path), all: (...path) => collection(db, ...path) }
}

let bad = 0
let count = 0
const outcome = async (label, work, wanted) => {
  count++
  const got = await work().then(() => 'allowed', (e) => (e.code === 'permission-denied' ? 'refused' : `error ${e.code ?? e.message}`))
  if (got !== wanted) {
    bad++
    console.log(`WRONG  ${label}: ${got}, should be ${wanted}`)
  }
}
const yes = (label, work) => outcome(label, work, 'allowed')
const no = (label, work) => outcome(label, work, 'refused')

const [ann, bob, cat, anon] = await Promise.all([person('ann'), person('bob'), person('cat'), person('anon', false)])
const now = serverTimestamp()
const piece = (o = {}) => ({ text: '[]', version: 1, at: now, ...o })

// The app's public settings
await yes('anyone reads the public settings', () => getDoc(anon.at('public', 'app')))
await no('change the public settings', () => setDoc(ann.at('public', 'app'), { apiKey: 'x' }))
await no('list everything public', () => getDocs(ann.all('public')))

// Private data
await yes('save my own data', () => setDoc(ann.at('users', ann.uid, 'pieces', 'workouts.2026-12'), piece()))
await yes('read my own data', () => getDocs(ann.all('users', ann.uid, 'pieces')))
await no("read someone else's data", () => getDocs(bob.all('users', ann.uid, 'pieces')))
await no("read one of someone else's pieces", () => getDoc(bob.at('users', ann.uid, 'pieces', 'workouts.2026-12')))
await no("change someone else's data", () => setDoc(bob.at('users', ann.uid, 'pieces', 'workouts.2026-12'), piece({ version: 2 })))
await no("delete someone else's data", () => deleteDoc(bob.at('users', ann.uid, 'pieces', 'workouts.2026-12')))
await no('save without a Google account', () => setDoc(anon.at('users', anon.uid, 'pieces', 'x.one'), piece()))
await no('save something huge', () => setDoc(ann.at('users', ann.uid, 'pieces', 'big.one'), piece({ text: 'x'.repeat(1_000_001) })))
await no('save extra fields', () => setDoc(ann.at('users', ann.uid, 'pieces', 'x.one'), piece({ more: 1 })))
await no('fake the time', () => setDoc(ann.at('users', ann.uid, 'pieces', 'x.one'), piece({ at: new Date(0) })))
await no('store files anywhere else', () => setDoc(ann.at('stuff', 'x'), { a: 1 }))

// Getting into a group
const code = 'c'.repeat(28)
const G = `g${Date.now()}`.padEnd(28, 'g') // A new group each time, so it can run twice against the same database.
const badge = (name, o = {}) => ({ name, photo: '', code, at: now, ...o })
await no('start a group in another name', () => setDoc(ann.at('groups', G), { name: 'Crew', owner: bob.uid, code, at: now }))
await yes('start a group', () => setDoc(ann.at('groups', G), { name: 'Crew', owner: ann.uid, code, at: now }))
await yes('the owner joins', () => setDoc(ann.at('groups', G, 'members', ann.uid), badge('Ann')))
await no('look inside before joining', () => getDoc(bob.at('groups', G)))
await no('list every group', () => getDocs(bob.all('groups')))
await no('join with a wrong code', () => setDoc(bob.at('groups', G, 'members', bob.uid), badge('Bob', { code: 'x'.repeat(28) })))
await no('join as someone else', () => setDoc(cat.at('groups', G, 'members', bob.uid), badge('Bob')))
await no('join with a tracking picture', () => setDoc(bob.at('groups', G, 'members', bob.uid), badge('Bob', { photo: 'https://evil.example/x.png' })))
await yes('join with the invite', () => setDoc(bob.at('groups', G, 'members', bob.uid), badge('Bob', { photo: 'https://lh3.googleusercontent.com/a/abc=s96-c' })))
await yes('see inside after joining', () => getDoc(bob.at('groups', G)))

// Posting
const week = '2026-12-28'
const checkIn = (who, name, o = {}) => ({ by: who.uid, name, kind: 'check-in', week, body: '{"mood":1}', at: now, ...o })
const post = (who, id) => who.at('groups', G, 'posts', id)
await yes('check in', () => setDoc(post(bob, `${week}_${bob.uid}`), checkIn(bob, 'Bob')))
await no('check in twice in a week', () => setDoc(post(bob, 'another'), checkIn(bob, 'Bob')))
await no('check in as someone else', () => setDoc(post(bob, `${week}_${ann.uid}`), checkIn(ann, 'Ann')))
await no("use someone else's name", () => setDoc(post(bob, 'm1'), checkIn(bob, 'Ann', { kind: 'message', week: '' })))
await yes('write a message', () => setDoc(post(ann, 'm1'), checkIn(ann, 'Ann', { kind: 'message', week: '' })))
await yes('edit my check-in', () => updateDoc(post(bob, `${week}_${bob.uid}`), { body: '{"mood":2}' }))
await no("edit someone else's check-in", () => updateDoc(post(ann, `${week}_${bob.uid}`), { body: '{"mood":4}' }))
await no('a stranger reads the forum', () => getDocs(cat.all('groups', G, 'posts')))
await no('a stranger reads the members', () => getDocs(cat.all('groups', G, 'members')))
await no('a stranger posts', () => setDoc(post(cat, `${week}_${cat.uid}`), checkIn(cat, 'Cat')))

// Comments
const comment = (who, name, o = {}) => ({ post: `${week}_${bob.uid}`, by: who.uid, name, text: 'Nice', at: now, ...o })
const c = (who, id) => who.at('groups', G, 'comments', id)
await yes('comment', () => setDoc(c(ann, 'c1'), comment(ann, 'Ann')))
await yes('comment on my own', () => setDoc(c(bob, 'c2'), comment(bob, 'Bob', { post: 'm1' })))
await no('a stranger comments', () => setDoc(c(cat, 'c3'), comment(cat, 'Cat')))
await no('a stranger reads comments', () => getDocs(cat.all('groups', G, 'comments')))
await no('comment as someone else', () => setDoc(c(bob, 'c4'), comment(ann, 'Ann')))
await no('comment on nothing', () => setDoc(c(bob, 'c5'), comment(bob, 'Bob', { post: 'nope' })))
await no('an essay as a comment', () => setDoc(c(bob, 'c6'), comment(bob, 'Bob', { text: 'x'.repeat(1001) })))
await no("rewrite someone's comment", () => updateDoc(c(bob, 'c1'), { text: 'Bad' }))
await yes('remove a comment on my post', () => deleteDoc(c(bob, 'c1')))

// Running the group
await no('take over the group', () => updateDoc(bob.at('groups', G), { owner: bob.uid }))
await no('a member removes someone', () => deleteDoc(bob.at('groups', G, 'members', ann.uid)))
await no("a member deletes someone's post", () => deleteDoc(post(bob, 'm1')))
await no('a member deletes the group', () => deleteDoc(bob.at('groups', G)))
await no('hand the group to an outsider', () => updateDoc(ann.at('groups', G), { owner: cat.uid }))
await yes('the owner changes the invite', () => updateDoc(ann.at('groups', G), { code: 'n'.repeat(28) }))
await yes('the owner removes someone', () => deleteDoc(ann.at('groups', G, 'members', bob.uid)))
await no('a removed member reads the forum', () => getDocs(bob.all('groups', G, 'posts')))
await no('a removed member uses the old invite', () => setDoc(bob.at('groups', G, 'members', bob.uid), badge('Bob')))
await yes('the owner removes their post', () => deleteDoc(post(ann, `${week}_${bob.uid}`)))

await Promise.all(apps.map(deleteApp))
console.log(bad ? `${bad} of ${count} rules are wrong.` : `All ${count} privacy checks passed.`)
process.exit(bad ? 1 : 0)
