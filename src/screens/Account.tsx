import { useEffect, useState } from 'react'
import { ago, Avatar, GoogleButton } from '../components/People'
import { Confirm, Section, Top, toast } from '../components/ui'
import { clearProblem, signInToDelete, signOut, sync, unsaved, useAccount } from '../lib/cloud/account'
import { forgetInvite, keptInvite } from '../lib/cloud/group'
import { go } from '../lib/router'
import { listPhotos } from '../lib/store'
import { plural } from '../lib/util'

const fromIcon = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export function AccountScreen() {
  const a = useAccount()
  const [leaving, setLeaving] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  useEffect(() => {
    // Someone who followed an invite goes back to it once they're signed in.
    const invite = keptInvite()
    if (a.user && a.status !== 'busy' && invite) go(invite, true)
  }, [a.user, a.status])

  const askToLeave = async () => {
    await sync()
    const [left, photos] = [await unsaved(), (await listPhotos()).length]
    setLeaving([
      left ? `${plural(left, 'change')} couldn't be saved to your account and will be lost.` : 'Everything you logged is in your account and comes back when you sign in.',
      photos ? `${plural(photos, 'progress photo')} on this phone will be deleted, because photos aren't kept in your account. Save a backup first to keep ${photos === 1 ? 'it' : 'them'}.` : '',
    ].filter(Boolean).join(' '))
  }

  return (
    <main className="screen">
      <Top title="Your account" back="/you" />
      {a.problem && <div className="card between" style={{ marginBottom: 10 }}><p className="error" role="alert">{a.problem}</p><button type="button" className="link" onClick={clearProblem}>OK</button></div>}
      {a.user ? (
        <>
          <section className="card stack">
            <div className="row">
              <Avatar name={a.user.name || a.user.email} photo={a.user.photo} size={52} />
              <div className="grow"><h2 className="clip">{a.user.name || a.user.email}</h2><p className="small muted clip">{a.user.email}</p></div>
            </div>
            <p className="muted" role="status">
              {a.status === 'busy' ? 'Saving…' : a.status === 'waiting' ? "Waiting for a connection. It's all safe on this phone." : a.status === 'stopped' ? 'Not saving at the moment.' : a.syncedAt ? `Everything is saved. Last checked ${ago(a.syncedAt)}.` : ''}
            </p>
            {a.status === 'stopped' ? <GoogleButton /> : <button type="button" className="btn" disabled={a.status === 'busy'} onClick={() => void sync()}>Save now</button>}
          </section>
          <Section title="Good to know">
            <div className="card stack">
              <p className="muted">Sign in with the same Google account on any device to see the same workouts, food, weight and goals. Forge still works with no signal and catches up later.</p>
              <p className="muted">Progress photos and a workout you haven't finished stay on this phone.</p>
              <p className="muted">Nobody else can see your data in Forge, apart from what you post in your group. The person who runs this copy of Forge looks after the database, so they could look up what's stored in it.</p>
            </div>
          </Section>
          <div className="stack" style={{ marginTop: 26 }}>
            <button type="button" className="btn wide" style={{ background: 'var(--surface)' }} disabled={a.status === 'busy'} onClick={() => void askToLeave()}>Sign out</button>
            <button type="button" className="btn danger wide" style={{ background: 'none' }} onClick={() => setDeleting(true)}>Delete my account</button>
          </div>
        </>
      ) : (
        <>
          <section className="card stack">
            <h2>{a.status === 'busy' ? 'Signing you in…' : 'Keep everything safe'}</h2>
            <p className="muted">Sign in and Forge saves your workouts, food, weight and goals to your own account. Lose or change your phone and it's all still there. What's already on this phone is added to it.</p>
            {a.status !== 'busy' && <GoogleButton />}
            <p className="small muted">Forge gets your name, email and picture from Google. It can't see your emails, files or anything else.</p>
          </section>
          {!fromIcon() && /iPhone|iPad/.test(navigator.userAgent) && (
            <p className="muted" style={{ marginTop: 16 }}>Want Forge as an app? Tap Share, then Add to Home Screen, and sign in there. The app and Safari don't share a sign-in.</p>
          )}
        </>
      )}
      {leaving !== null && <Confirm title="Sign out?" text={`This clears Forge on this phone. ${leaving}`} action="Sign out and clear this phone" onClose={() => setLeaving(null)}
        onYes={() => void signOut().then(() => { forgetInvite(); toast('Signed out.'); go('/', true) }, () => toast("That didn't work. Try again."))} />}
      {deleting && <Confirm title="Delete your account?" text="This removes everything Forge saved online, including your check-ins and comments. It can't be undone. What's on this phone stays. Google will ask you to sign in once more to confirm it's you." action="Continue to Google" onClose={() => setDeleting(false)} onYes={signInToDelete} />}
    </main>
  )
}
