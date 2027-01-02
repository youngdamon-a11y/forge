import { useSyncExternalStore } from 'react'
import { toast } from '../../components/ui'
import { getState, setState } from '../store'
import { dayKey, weekStart } from '../util'
import { afterSync, cloud, getAccount, sync } from './account'
import { stopReminder } from './reminder'
import type { Feed, Member } from './firebase'

export type { Comment, Feed, Member, Post } from './firebase'

interface Held { feed: Feed | null; busy: boolean; problem: string; at: number }
let now: Held = { feed: null, busy: false, problem: '', at: 0 }
const watchers = new Set<() => void>()
const update = (p: Partial<Held>) => {
  now = { ...now, ...p }
  watchers.forEach((w) => w())
}
export const useFeed = (): Held => useSyncExternalStore((f) => (watchers.add(f), () => watchers.delete(f)), () => now)

const gone = async () => {
  update({ feed: null, problem: '', busy: false, at: 0 })
  await setState({ group: null })
  void stopReminder(true)
  toast("You're no longer in that group.")
}

/** Fetches the forum, at most once a minute unless told otherwise. */
export async function loadGroup(force = false) {
  const { group } = getState()
  if (!group || !getAccount().user || now.busy || (!force && Date.now() - now.at < 60_000)) return
  update({ busy: true })
  try {
    const fb = await cloud()
    await fb.signedInAs()
    update({ feed: await fb.loadFeed(group.id), busy: false, problem: '', at: Date.now() })
  } catch (e) {
    const fb = await cloud().catch(() => null)
    if (fb?.isDenied(e)) return gone()
    update({ busy: false, problem: fb?.explain(e).text ?? "Can't load the forum. Check your connection." })
  }
}

const uid = () => getAccount().user!.uid
const gid = () => getState().group!.id
export const myself = (): Member => now.feed!.members.find((m) => m.uid === uid())!

/** Does something in the group, then shows the result. True when it worked. */
async function act(work: (fb: Awaited<ReturnType<typeof cloud>>) => Promise<unknown>): Promise<boolean> {
  try {
    await work(await cloud())
  } catch (e) {
    toast(await cloud().then((fb) => fb.explain(e).text, () => "Can't reach the group. Check your connection."))
    return false
  }
  await loadGroup(true)
  return true
}

export const say = (text: string) => act((fb) => fb.sendMessage(gid(), myself(), text))
export const reply = (post: string, text: string) => act((fb) => fb.addComment(gid(), myself(), post, text))
export const removePost = (id: string) => act((fb) => fb.removePost(gid(), id))
export const removeComment = (id: string) => act((fb) => fb.removeComment(gid(), id))
export const removeMember = (who: string) => act((fb) => fb.removeMember(gid(), who))
export const rename = (name: string) => act((fb) => fb.rename(gid(), uid(), name))

async function enter(id: string, name: string) {
  forgetInvite()
  update({ feed: null, at: 0 })
  await setState({ group: { id, name, joined: dayKey() } })
  void sync()
  await loadGroup(true)
}

export async function createGroup(name: string): Promise<boolean> {
  let id = ''
  const ok = await act(async (fb) => { id = await fb.createGroup(name, getAccount().user!) })
  if (ok) await enter(id, name)
  return ok
}

export async function joinGroup(id: string, code: string): Promise<'joined' | 'expired' | 'failed'> {
  let name: string | null = null
  if (!(await act(async (fb) => { name = await fb.joinGroup(id, code, getAccount().user!) }))) return 'failed'
  if (!name) return 'expired'
  await enter(id, name)
  return 'joined'
}

export async function leaveGroup(): Promise<boolean> {
  const ok = await act((fb) => fb.leaveGroup(gid(), uid()).then(() => setState({ group: null })))
  if (ok) {
    update({ feed: null, at: 0 })
    void stopReminder(true)
  }
  return ok
}

// A check-in is saved on the phone first and posted as soon as there's a connection.
afterSync(async () => {
  const { group, checkIns } = getState()
  const user = getAccount().user
  if (!group || !user) return
  const waiting = checkIns.filter((c) => c.postedTo === null && c.id >= weekStart(group.joined))
  if (!waiting.length) return
  const fb = await cloud()
  for (const c of waiting) {
    try {
      await fb.postCheckIn(group.id, user.uid, c)
      await fb.markDone(user.uid, c.id)
    } catch (e) {
      if (fb.isDenied(e)) return gone()
      throw e
    }
    // Leave it waiting if it was edited in the meantime.
    await setState((s) => ({ checkIns: s.checkIns.map((x) => (x === c ? { ...x, postedTo: group.id } : x)) }))
  }
  await loadGroup(true)
})

// Invites. The link carries the way in, so only send it to people you want in the group.

const INVITE = 'forge-invite'
export const inviteLink = (f: Feed) => `${new URL('./', location.href.split('#')[0]).href}#/join/${gid()}.${f.code}/${encodeURIComponent(f.name)}`
export function readInvite(text: string): string | null {
  const m = text.match(/#\/join\/([a-z0-9]{20,40}\.[a-z0-9]{20,40})(?:\/([^\s/?]*))?/i)
  return m ? `/join/${m[1]}/${m[2] ?? ''}` : null
}
/** Remembered while someone goes off to Google and back. */
export const keepInvite = (path: string) => localStorage.setItem(INVITE, path)
export const keptInvite = () => localStorage.getItem(INVITE)
export const forgetInvite = () => localStorage.removeItem(INVITE)
