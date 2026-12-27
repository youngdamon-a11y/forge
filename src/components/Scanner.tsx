import { useEffect, useRef, useState } from 'react'
import { Field, Sheet } from './ui'

async function loadReader() {
  const [{ readBarcodes, prepareZXingModule }, { default: wasm }] = await Promise.all([
    import('zxing-wasm/reader'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ])
  // Served with the app, not from a CDN.
  await prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm : prefix + path) }, fireImmediately: true })
  return (image: ImageData) => readBarcodes(image, { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], maxNumberOfSymbols: 1 })
}

export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const report = useRef(onCode)
  report.current = onCode
  const [error, setError] = useState('')
  const [typed, setTyped] = useState('')

  useEffect(() => {
    let live = true
    let stream: MediaStream | undefined
    const start = async () => {
      if (!navigator.mediaDevices) throw new Error('This browser has no camera access.')
      const [read, s] = await Promise.all([
        loadReader(),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }).then((m) => {
          stream = m
          if (!live) m.getTracks().forEach((t) => t.stop())
          return m
        }),
      ])
      if (!live) return
      const v = video.current!
      v.srcObject = s
      await v.play()
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      while (live) {
        if (v.videoWidth) {
          canvas.width = v.videoWidth
          canvas.height = v.videoHeight
          ctx.drawImage(v, 0, 0)
          const [hit] = await read(ctx.getImageData(0, 0, canvas.width, canvas.height))
          if (hit?.isValid && live) {
            live = false
            navigator.vibrate?.(40)
            report.current(hit.text)
            return
          }
        }
        await new Promise((r) => setTimeout(r, 120))
      }
    }
    start().catch((e: unknown) => {
      if (!live) return
      const denied = e instanceof DOMException && e.name === 'NotAllowedError'
      setError(denied ? 'Camera access is off. Allow it in your phone settings, or type the number below.' : "The camera couldn't start. Type the number below instead.")
    })
    return () => {
      live = false
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <Sheet title="Scan a barcode" onClose={onClose}>
      <div className="stack">
        {error ? <p className="error" role="alert">{error}</p> : (
          <>
            <div className="scan"><video ref={video} playsInline muted /></div>
            <p className="small muted">Hold the barcode steady inside the box.</p>
          </>
        )}
        <form className="row" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); onCode(typed) }}>
          <div className="grow"><Field label="Or type the number"><input className="input" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))} /></Field></div>
          <button className="btn" disabled={typed.length < 6}>Look up</button>
        </form>
      </div>
    </Sheet>
  )
}
