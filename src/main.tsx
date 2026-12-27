import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import './figure.css'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { isNative } from './lib/native'
import { loadState } from './lib/store'

const root = createRoot(document.getElementById('root')!)

loadState().then(
  () => root.render(<App />),
  (e: unknown) => {
    console.error(e)
    // Never start empty over data that failed to load. Saving would overwrite it.
    root.render(
      <main className="screen">
        <h1>Your data didn't load</h1>
        <p className="muted" style={{ margin: '12px 0' }}>Nothing has been deleted. Close Forge and open it again. If you're in Private Browsing, switch to a normal tab.</p>
        <button type="button" className="btn main wide" onClick={() => location.reload()}>Try again</button>
      </main>,
    )
  },
)

if (!isNative) {
  registerSW({ immediate: true })
  // Asks the browser not to clear saved data when space runs low.
  void navigator.storage?.persist?.()
}
