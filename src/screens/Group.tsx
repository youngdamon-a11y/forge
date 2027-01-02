import { useEffect, useState } from 'react'
import { ago, Avatar, GoogleButton } from '../components/People'
import { Confirm, Empty, Field, Icon, IconButton, Seg, Sheet, Top, toast } from '../components/ui'
import { checkInDue, lastWeek, MOODS } from '../lib/checkin'
import { sync, useAccount } from '../lib/cloud/account'
import {
  createGroup, forgetInvite, inviteLink, joinGroup, keepInvite, leaveGroup, loadGroup, readInvite, removeComment, removeMember, removePost, rename, reply, say, useFeed,
  type Comment, type Feed, type Member, type Post,
} from '../lib/cloud/group'
import { cloudConfig } from '../lib/cloud/config'
import { useReminder } from '../lib/cloud/reminder'
import { go, type Route } from '../lib/router'
import { getState, setState, useStore } from '../lib/store'
import type { CheckIn, Unit } from '../lib/types'
import { dayKey, fmtKg, plural, shortDate, weekStart } from '../lib/util'
import { SessionRow } from './Classes'

const joinWords = (xs: string[]) => new Intl.ListFormat(undefined, { type: 'conjunction' }).format(xs)

/** Who has checked in this week. People who joined after Monday aren't expected to until the next one. */
export function weekStatus(f: Feed, today = dayKey()) {
  const monday = weekStart(today)
  const done = new Set(f.posts.filter((p) => p.kind === 'check-in' && p.week === monday).map((p) => p.by))
  const expected = f.members.filter((m) => done.has(m.uid) || dayKey(m.at) <= monday)
  return { done, expected, waiting: expected.filter((m) => !done.has(m.uid)) }
}

export function weekLine(f: Feed, me: string): string {
  const { done, expected, waiting } = weekStatus(f)
  if (!expected.length) return 'First check-in is on Monday.'
  if (!waiting.length) return 'Everyone has checked in this week.'
  return `${done.size} of ${expected.length} checked in this week. Waiting for ${joinWords(waiting.map((m) => (m.uid === me ? 'you' : m.name)))}.`
}

const share = async (f: Feed) => {
  const url = inviteLink(f)
  try {
    if (navigator.share) return await navigator.share({ title: f.name, text: `Join ${f.name} on Forge, our gym and food app.`, url })
    await navigator.clipboard.writeText(url)
    toast('Invite link copied.')
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast("The link couldn't be shared. Try again.")
  }
}

export function GroupScreen() {
  const { user } = useAccount()
  const group = useStore((s) => s.group)
  const checkIns = useStore((s) => s.checkIns)
  const due = checkInDue({ group, checkIns })
  const { feed, busy, problem } = useFeed()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [people, setPeople] = useState(false)
  const reminder = useReminder()
  useEffect(() => { void loadGroup(true) }, [group?.id, user?.uid])

  if (!user || !group) return <NoGroup signedIn={!!user} />
  const me = feed?.members.find((m) => m.uid === user.uid)
  return (
    <main className="screen">
      <Top title={group.name} back="/">{feed && <button type="button" className="btn slim" style={{ background: 'var(--surface)' }} onClick={() => void share(feed)}><Icon name="plus" />Invite</button>}</Top>
      {due && <CheckInPrompt />}
      <MondayReminder {...reminder} />
      {feed && me ? (
        <>
          <button type="button" className="card stack" style={{ width: '100%' }} onClick={() => setPeople(true)} aria-label="See who's in the group">
            <span className="faces">{feed.members.slice(0, 8).map((m) => <span key={m.uid} className={weekStatus(feed).done.has(m.uid) ? 'in' : ''}><Avatar name={m.name} photo={m.photo} size={42} /></span>)}</span>
            <span className="muted">{weekLine(feed, user.uid)}</span>
          </button>
          <form className="row" style={{ gap: 8, marginTop: 10 }} onSubmit={async (e) => {
            e.preventDefault()
            setSending(true)
            if (await say(text.trim())) setText('')
            setSending(false)
          }}>
            <input className="input grow" style={{ background: 'var(--surface)' }} aria-label="Message to the group" placeholder="Write to the group" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
            <button className="btn main" disabled={!text.trim() || sending}>Post</button>
          </form>
          <div className="stack" style={{ marginTop: 14 }}>
            {feed.posts.map((p) => <PostCard key={p.id} post={p} feed={feed} me={me} />)}
            {!feed.posts.length && <Empty><p>Nothing here yet. Check-ins and messages show up here for everyone in the group.</p></Empty>}
          </div>
        </>
      ) : problem ? <Empty><p>{problem}</p><button type="button" className="btn" onClick={() => void loadGroup(true)}>Try again</button></Empty>
        : <p className="muted" role="status">{busy ? 'Loading…' : ''}</p>}
      {people && feed && me && <People feed={feed} me={me} onClose={() => setPeople(false)} />}
    </main>
  )
}

function MondayReminder({ state, busy, change }: ReturnType<typeof useReminder>) {
  if (state === 'hidden') return null
  return (
    <label className="card between" style={{ marginBottom: 10 }}>
      <span>Monday reminder<br /><span className="small muted">{state === 'blocked'
        ? "Notifications are off for Forge. Turn them on in your phone's Settings, under Notifications, then Forge."
        : "A notification at 10am, unless you've already checked in."}</span></span>
      {state !== 'blocked' && <input type="checkbox" className="switch" checked={state === 'on'} disabled={busy} onChange={(e) => void change(e.target.checked)} />}
    </label>
  )
}

export function CheckInPrompt() {
  const monday = weekStart(dayKey()) === dayKey()
  return (
    <section className="card stack" style={{ marginBottom: 10 }} aria-label="Weekly check-in">
      <div><h2>{monday ? "It's Monday. Time to check in" : "You haven't checked in this week"}</h2><p className="muted">How did last week go, and what's the aim for this one? It takes a minute.</p></div>
      <button type="button" className="btn main" onClick={() => go('/check-in')}>Check in</button>
    </section>
  )
}

function Details({ body, unit }: { body: string; unit: Unit }) {
  let c: Partial<CheckIn>
  try {
    c = JSON.parse(body) ?? {}
  } catch {
    return null
  }
  const classes = Array.isArray(c.classes) ? c.classes.map(String) : []
  const facts = [
    typeof c.workouts === 'number' && (typeof c.planned === 'number' ? `${c.workouts} of ${c.planned} workouts` : plural(c.workouts, 'workout')),
    classes.length > 0 && joinWords([...new Set(classes)]),
    typeof c.change === 'number' && (Math.abs(c.change) < 0.05 ? 'Weight steady' : `${c.change > 0 ? 'Up' : 'Down'} ${fmtKg(Math.abs(c.change), unit)} ${unit}`),
  ].filter(Boolean)
  const mood = MOODS.find((m) => m.id === c.mood)
  return (
    <div className="stack-s">
      <p><strong>{mood ? `${mood.label} week` : 'Check-in'}</strong>{facts.length > 0 && <span className="muted">. {facts.join(', ')}.</span>}</p>
      {c.went && <p className="words">{String(c.went)}</p>}
      {c.aim && <p className="words"><span className="muted">This week: </span>{String(c.aim)}</p>}
    </div>
  )
}

const messageText = (body: string): string => {
  try {
    return String(JSON.parse(body).text ?? '')
  } catch {
    return ''
  }
}

/** One line about a post, for the Today screen. */
export const summary = (p: Post): string => (p.kind === 'check-in' ? 'checked in' : `wrote: ${messageText(p.body)}`)

function PostCard({ post, feed, me }: { post: Post; feed: Feed; me: Member }) {
  const unit = useStore((s) => s.settings.unit)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [drop, setDrop] = useState<Comment | 'post' | null>(null)
  const who = (uid: string, name: string) => feed.members.find((m) => m.uid === uid) ?? { name, photo: '' }
  const author = who(post.by, post.name)
  const comments = feed.comments.filter((c) => c.post === post.id)
  const runs = feed.owner === me.uid
  return (
    <article className="card stack" aria-label={`${author.name}, ${post.kind === 'check-in' ? 'check-in' : 'message'}`}>
      <div className="row">
        <Avatar name={author.name} photo={author.photo} />
        <div className="grow"><h3>{author.name}</h3><p className="tiny muted">{post.kind === 'check-in' ? `Check-in for ${shortDate(post.week)}, ` : ''}{ago(post.at)}</p></div>
        {post.kind === 'check-in' && post.by === me.uid && post.week === weekStart(dayKey()) && <IconButton name="edit" label="Edit my check-in" onClick={() => go('/check-in')} />}
        {(post.by === me.uid || runs) && <IconButton name="trash" label="Delete post" onClick={() => setDrop('post')} />}
      </div>
      {post.kind === 'check-in' ? <Details body={post.body} unit={unit} /> : <p className="words">{messageText(post.body)}</p>}
      {comments.length > 0 && (
        <ul className="comments">{comments.map((c) => {
          const by = who(c.by, c.name)
          return (
            <li key={c.id}>
              <Avatar name={by.name} photo={by.photo} size={28} />
              <div className="grow"><p className="words"><strong>{by.name}</strong> {c.text}</p><p className="tiny muted">{ago(c.at)}</p></div>
              {(c.by === me.uid || post.by === me.uid || runs) && <IconButton name="x" label={`Delete comment by ${by.name}`} onClick={() => setDrop(c)} />}
            </li>
          )
        })}</ul>
      )}
      <form className="row" style={{ gap: 8 }} onSubmit={async (e) => {
        e.preventDefault()
        setSending(true)
        if (await reply(post.id, text.trim())) setText('')
        setSending(false)
      }}>
        <input className="input grow" aria-label={`Comment on ${author.name}'s post`} placeholder="Comment" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
        {text.trim() && <button className="btn main slim" disabled={sending}>Send</button>}
      </form>
      {drop && <Confirm title={drop === 'post' ? 'Delete this post?' : 'Delete this comment?'} text="It goes for everyone and can't be brought back." action="Delete" onClose={() => setDrop(null)} onYes={() => void (drop === 'post' ? removePost(post.id) : removeComment(drop.id))} />}
    </article>
  )
}

function People({ feed, me, onClose }: { feed: Feed; me: Member; onClose: () => void }) {
  const [name, setName] = useState(me.name)
  const [ask, setAsk] = useState<Member | 'leave' | null>(null)
  const { done } = weekStatus(feed)
  const runs = feed.owner === me.uid
  return (
    <Sheet title={plural(feed.members.length, 'person', 'people')} onClose={onClose}>
      <div className="stack" style={{ gap: 18 }}>
        <ul className="list" style={{ background: 'var(--raised)' }}>{feed.members.map((m) => (
          <li className="item" key={m.uid}>
            <Avatar name={m.name} photo={m.photo} />
            <span className="grow"><span style={{ fontWeight: 600 }}>{m.name}{m.uid === me.uid && ' (you)'}</span><br /><span className="small muted">{done.has(m.uid) ? 'Checked in this week' : 'Not checked in yet'}{m.uid === feed.owner && ', runs the group'}</span></span>
            {runs && m.uid !== me.uid && <button type="button" className="link" onClick={() => setAsk(m)}>Remove</button>}
          </li>
        ))}</ul>
        <form className="row" style={{ gap: 8, alignItems: 'end' }} onSubmit={async (e) => { e.preventDefault(); if (await rename(name.trim())) toast('Name changed.') }}>
          <div className="grow"><Field label="Your name in the group"><input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></Field></div>
          <button className="btn" disabled={!name.trim() || name.trim() === me.name}>Save</button>
        </form>
        <button type="button" className="btn wide" onClick={() => void share(feed)}>Invite someone</button>
        <button type="button" className="btn danger wide" style={{ background: 'none' }} onClick={() => setAsk('leave')}>Leave the group</button>
      </div>
      {ask === 'leave' && <Confirm title={`Leave ${feed.name}?`} text={`Your check-ins and comments are removed from the group.${runs && feed.members.length > 1 ? ' Whoever joined first takes over running it.' : ''}`} action="Leave" onClose={() => setAsk(null)} onYes={() => void leaveGroup().then((ok) => { if (ok) { toast('You left the group.'); go('/', true) } })} />}
      {ask && ask !== 'leave' && <Confirm title={`Remove ${ask.name}?`} text="They lose access, and their posts and comments go. Old invite links stop working too." action={`Remove ${ask.name}`} onClose={() => setAsk(null)} onYes={() => void removeMember(ask.uid).then((ok) => ok && toast(`${ask.name} removed.`))} />}
    </Sheet>
  )
}

function NoGroup({ signedIn }: { signedIn: boolean }) {
  const [name, setName] = useState('')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const invite = readInvite(link)
  return (
    <main className="screen">
      <Top title="Your group" back="/you" />
      <section className="card stack">
        <h2>Check in every Monday</h2>
        <p className="muted">Start a group with your friends. Each Monday everyone says how their week went, and you can all read and comment. Only people you invite can see it.</p>
        {!signedIn ? <GoogleButton /> : (
          <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await createGroup(name.trim()); setBusy(false) }}>
            <Field label="Group name"><input className="input" value={name} maxLength={40} placeholder="Gym crew" onChange={(e) => setName(e.target.value)} /></Field>
            <button className="btn main wide" disabled={!name.trim() || busy}>{busy ? 'Starting…' : 'Start a group'}</button>
          </form>
        )}
      </section>
      {signedIn && (
        <form className="card stack" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); if (invite) go(invite) }}>
          <h2>Got an invite?</h2>
          <p className="muted">Links open in Safari, not in the app on your home screen. Copy the link and paste it here instead.</p>
          <Field label="Invite link"><input className="input" value={link} autoComplete="off" autoCapitalize="none" onChange={(e) => setLink(e.target.value)} /></Field>
          <button className="btn wide" disabled={!invite}>Continue</button>
        </form>
      )}
    </main>
  )
}

export function JoinScreen({ route }: { route: Route }) {
  const { user, status, problem } = useAccount()
  const group = useStore((s) => s.group)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [id = '', code = ''] = (route.parts[1] ?? '').split('.')
  const name = route.parts[2] || 'the group'
  useEffect(() => {
    if (!user) keepInvite(`${route.path}`)
    if (group?.id === id) { forgetInvite(); go('/group', true) }
  }, [user, group, id, route.path])
  return (
    <main className="screen">
      <Top title={`Join ${name}`} back="/" />
      <section className="card stack">
        {group && group.id !== id ? <p className="muted">You're already in {group.name}. Leave it first if you want to join {name}.</p> : (
          <>
            <p className="muted">You've been invited to a Forge group. Everyone checks in on Mondays, and you can read and comment on each other's posts. They'll see your name and picture and what you post, but not your food, weight or workouts unless you share them.</p>
            {(note || problem) && <p className="error" role="alert">{note || problem}</p>}
            {!user ? (status === 'busy' ? <p className="muted" role="status">Signing you in…</p> : <GoogleButton />) : (
              <button type="button" className="btn main wide" disabled={busy || status === 'busy'} onClick={async () => {
                setBusy(true)
                const r = await joinGroup(id, code)
                setBusy(false)
                if (r === 'joined') { toast(`You're in ${getState().group!.name}.`); go('/group', true) }
                if (r === 'expired') setNote('This invite no longer works. Ask for a new link.')
              }}>{busy ? 'Joining…' : `Join ${name}`}</button>
            )}
          </>
        )}
        <button type="button" className="btn wide" onClick={() => { forgetInvite(); go('/', true) }}>Not now</button>
      </section>
    </main>
  )
}

export function CheckInScreen() {
  const s = getState()
  const week = lastWeek(s)
  const old = s.checkIns.find((c) => c.id === week.monday)
  const group = useStore((x) => x.group)
  const unit = useStore((x) => x.settings.unit)
  const healthWorkouts = useStore((x) => x.healthWorkouts)
  const attended = lastWeek({ ...s, healthWorkouts }).attended
  const [mood, setMood] = useState<CheckIn['mood'] | 0>(old?.mood ?? 0)
  const [text, setText] = useState(old?.went ?? '')
  const [aim, setAim] = useState(old?.aim ?? '')
  const [showWeight, setShowWeight] = useState(!!old && old.change !== null)
  const last = [...s.checkIns].reverse().find((c) => c.id < week.monday && c.aim)
  if (!group) return <NoGroup signedIn />

  const save = () => {
    const c: CheckIn = {
      id: week.monday, at: old?.at ?? Date.now(), mood: mood as CheckIn['mood'], went: text.trim(), aim: aim.trim(),
      workouts: week.workouts, planned: week.planned, classes: attended, change: showWeight ? week.change : null, postedTo: null,
    }
    void setState((x) => ({ checkIns: [...x.checkIns.filter((y) => y.id !== c.id), c].sort((a, b) => (a.id < b.id ? -1 : 1)) }))
    void sync()
    toast(navigator.onLine === false ? "Saved. It posts when you're back online." : old ? 'Check-in updated.' : 'Checked in.')
    go('/group', true)
  }
  return (
    <main className="screen">
      <Top title="Weekly check-in" back="/group" />
      <form className="stack" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); save() }}>
        <section className="card stack">
          <h2>Last week</h2>
          <p>{week.planned ? `${week.workouts} of ${week.planned} workouts done` : `${plural(week.workouts, 'workout')} done`}{attended.length > 0 && `, plus ${joinWords([...new Set(attended)])}`}.</p>
          {last && <p className="muted words">You aimed to: {last.aim}</p>}
          {week.classes.length > 0 && <ul className="list" style={{ background: 'var(--raised)' }}>{week.classes.map((x) => <SessionRow key={x.id} x={x} />)}</ul>}
        </section>
        <div className="field"><span>How did it go?</span><Seg label="How did it go?" value={mood} onChange={(m) => setMood(m as CheckIn['mood'])} options={MOODS} /></div>
        <Field label="What went well, and what didn't?"><textarea className="input" rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <Field label="Your aim for this week"><textarea className="input" rows={2} maxLength={1000} value={aim} onChange={(e) => setAim(e.target.value)} placeholder="Three workouts, and lights out by 11" /></Field>
        {week.change !== null && (
          <label className="card between"><span>Share my weight change<br /><span className="small muted">{Math.abs(week.change) < 0.05 ? 'Steady' : `${week.change > 0 ? 'Up' : 'Down'} ${fmtKg(Math.abs(week.change), unit)} ${unit}`}. Never your actual weight.</span></span><input type="checkbox" className="switch" checked={showWeight} onChange={(e) => setShowWeight(e.target.checked)} /></label>
        )}
        <div className="stack">
          <button className="btn main wide" disabled={!mood}>{old ? 'Save changes' : 'Check in'}</button>
          <p className="small muted" style={{ textAlign: 'center' }}>Everyone in {group.name} can read this and comment.</p>
          {!cloudConfig?.local && <a className="link" style={{ justifySelf: 'center' }} href={new URL('monday-check-in.ics', location.href.split('#')[0]).href.replace(/^https?/, 'webcal')}>Put a Monday reminder in my calendar</a>}
        </div>
      </form>
    </main>
  )
}
