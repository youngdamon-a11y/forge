import { Component, type ReactNode } from 'react'

/** If one screen breaks, the rest of the app stays usable. Give it a key per screen, so moving on clears it. */
export class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  componentDidCatch(error: unknown) {
    console.error('Screen failed', error)
  }

  render() {
    if (!this.state.broken) return this.props.children
    return (
      <main className="screen">
        <h1>This screen didn't open</h1>
        <p className="muted" style={{ margin: '12px 0' }}>Your data is safe. Try again, or carry on in another tab.</p>
        <button type="button" className="btn main wide" onClick={() => location.reload()}>Try again</button>
      </main>
    )
  }
}
