// Draws the app icon and every size the phone needs. Run with: npm run icons
import { existsSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const mark = (scale) => `
  <g transform="translate(512 512) scale(${scale})" fill="none" stroke-linecap="round">
    <path d="M-330 0H330" stroke="#f3f2ee" stroke-width="44"/>
    <path d="M-214 -210V210" stroke="#eb4b4c" stroke-width="92"/>
    <path d="M214 -210V210" stroke="#eb4b4c" stroke-width="92"/>
    <path d="M-96 -140V140" stroke="#338ced" stroke-width="80"/>
    <path d="M96 -140V140" stroke="#338ced" stroke-width="80"/>
  </g>`
const svg = (scale, radius = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="${radius}" fill="#15171b"/>${mark(scale)}</svg>`

const png = (text, size, file) => sharp(Buffer.from(text)).resize(size, size).flatten({ background: '#15171b' }).png().toFile(file)

writeFileSync('public/icon.svg', svg(1.1, 230))
await png(svg(1.1), 180, 'public/apple-touch-icon.png')
await png(svg(1.1), 192, 'public/icon-192.png')
await png(svg(1.1), 512, 'public/icon-512.png')
await png(svg(0.85), 512, 'public/icon-maskable.png')
const ios = 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'
if (existsSync(ios)) {
  await png(svg(1.1), 1024, ios)
  const splash = (n) => `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732${n}.png`
  for (const n of ['', '-1', '-2']) await png(svg(0.22), 2732, splash(n))
}
