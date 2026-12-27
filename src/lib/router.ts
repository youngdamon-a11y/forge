import { useSyncExternalStore } from 'react'

const read = () => window.location.hash.slice(1) || '/'
const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn)
  return () => window.removeEventListener('hashchange', fn)
}

export interface Route {
  path: string
  parts: string[]
  query: URLSearchParams
}

let depth = 0

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, read)
  const [path, query = ''] = hash.split('?')
  return { path, parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(query) }
}

export function go(to: string, replace = false) {
  if (read() === to) return
  if (replace) window.location.replace('#' + to)
  else {
    depth++
    window.location.hash = to
  }
}

/** Goes back inside the app, or to `home` when this screen was the first one opened. */
export function goBack(home = '/') {
  if (depth > 0) {
    depth--
    window.history.back()
  } else go(home, true)
}
