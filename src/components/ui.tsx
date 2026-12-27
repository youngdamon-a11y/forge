import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { parseNum, trim } from '../lib/util'
import { goBack } from '../lib/router'

const ICONS = {
  today: 'M4 11.5 12 4l8 7.5M6 10v9.5h12V10',
  train: 'M3 9.5v5M6.5 6.5v11M17.5 6.5v11M21 9.5v5M6.5 12h11',
  food: 'M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 21v-7M17 14c-2 0-2.5-2.5-2.5-5.5S15.5 3 17 3z',
  progress: 'M4 4v16h16M8 15l3.5-4.5 3 2.5L20 7',
  you: 'M12 12.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c.8-3.5 3.7-5 7.5-5s6.7 1.5 7.5 5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5 10 17.5 19.5 7',
  right: 'M9 5l7 7-7 7',
  left: 'M15 5l-7 7 7 7',
  x: 'M6 6l12 12M18 6 6 18',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13M15.5 15.5 20.5 20.5',
  barcode: 'M4 6v12M7.5 6v12M11 6v12M13.5 6v12M17 6v12M20 6v12',
  play: 'M7 4.5v15l12.5-7.5z',
  pause: 'M8 5v14M16 5v14',
  next: 'M5 5v14l10-7zM19 5v14',
  prev: 'M19 5v14L9 12zM5 5v14',
  trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
  dots: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  swap: 'M7 4 3.5 7.5 7 11M3.5 7.5H17M17 13l3.5 3.5L17 20M20.5 16.5H7',
  camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7',
  music: 'M9 18V6l11-2.5v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M20 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  heart: 'M12 20S4 15.5 4 9.5A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 8 2C20 15.5 12 20 12 20z',
  timer: 'M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15M12 10v3.5l2.5 1.5M9.5 3h5',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7L12 17',
  drop: 'M12 3.5s6 6.5 6 10.5a6 6 0 0 1-12 0c0-4 6-10.5 6-10.5z',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 5.5H4c0 3 1 4.5 3.3 4.800M17 5.5h3c0 3-1 4.5-3.3 4.800M12 14v3.5M8 20.5h8',
  note: 'M5 5h14v14H5zM8.5 9.5h7M8.5 13.5h4',
} as const

export type IconName = keyof typeof ICONS

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" style={name === 'dots' ? { strokeWidth: 3.4 } : undefined}>
    <path d={ICONS[name]} />
  </svg>
)

export const IconButton = ({ name, label, onClick, className = '' }: { name: IconName; label: string; onClick: () => void; className?: string }) => (
  <button type="button" className={`iconbtn ${className}`} aria-label={label} onClick={onClick}>
    <Icon name={name} />
  </button>
)

export function Top({ title, back, children }: { title: string; back?: string; children?: ReactNode }) {
  return (
    <header className="top">
      {back !== undefined && <IconButton name="left" label="Back" className="edge" onClick={() => goBack(back)} />}
      <h1 className="grow">{title}</h1>
      {children}
    </header>
  )
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <header>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  )
}

export function Sheet({ title, onClose, tall, children }: { title: string; onClose: () => void; tall?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={`sheet${tall ? ' tall' : ''}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <header>
        <h2>{title}</h2>
        <IconButton name="x" label="Close" onClick={onClose} />
      </header>
      <div className="body">{children}</div>
    </dialog>
  )
}

export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="stack">
        <p className="muted">{text}</p>
        <button type="button" className="btn danger wide" onClick={() => { onClose(); onYes() }}>{action}</button>
        <button type="button" className="btn wide" onClick={onClose}>Cancel</button>
      </div>
    </Sheet>
  )
}

interface ToastState {
  id: number
  text: string
  undo?: () => void
}
let toastNow: ToastState | null = null
let toastTimer = 0
const toastSubs = new Set<() => void>()
const setToast = (t: ToastState | null) => {
  toastNow = t
  toastSubs.forEach((f) => f())
}

export function toast(text: string, undo?: () => void) {
  clearTimeout(toastTimer)
  setToast({ id: Date.now(), text, undo })
  toastTimer = window.setTimeout(() => setToast(null), undo ? 6000 : 3200)
}

export function Toast() {
  const t = useSyncExternalStore((f) => (toastSubs.add(f), () => toastSubs.delete(f)), () => toastNow)
  return (
    <div role="status" aria-live="polite">
      {t && (
        <div className="toast" key={t.id}>
          <span>{t.text}</span>
          {t.undo && <button type="button" onClick={() => { t.undo!(); setToast(null) }}>Undo</button>}
        </div>
      )}
    </div>
  )
}

export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

interface NumProps {
  value: number | null
  onChange: (n: number | null) => void
  label?: string
  placeholder?: string
  unit?: string
  whole?: boolean
  dp?: number
  id?: string
}

/** Keeps exactly what was typed while editing ("82." stays "82."), and reports the number. */
export function NumInput({ value, onChange, label, placeholder, unit, whole, dp = 2, id }: NumProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = value === null ? '' : trim(value, dp)
  const input = (
    <input
      id={id}
      className="input"
      type="text"
      inputMode={whole ? 'numeric' : 'decimal'}
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      value={draft ?? shown}
      onFocus={(e) => {
        setDraft(shown)
        const el = e.currentTarget
        requestAnimationFrame(() => el.select())
      }}
      onChange={(e) => {
        const text = e.target.value.replace(whole ? /[^\d]/g : /[^\d.,]/g, '')
        setDraft(text)
        onChange(parseNum(text))
      }}
      onBlur={() => setDraft(null)}
    />
  )
  return unit ? <span className="unit">{input}<span>{unit}</span></span> : input
}

export function Meter({ value, max, className = '', label }: { value: number; max: number; className?: string; label: string }) {
  const share = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div className={`meter ${className}`} role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={Math.round(max)}>
      <i style={{ width: `${share}%` }} />
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="card muted stack">{children}</div>
