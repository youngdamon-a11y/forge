import { CapacitorHttp } from '@capacitor/core'
import { isNative } from './native'
import type { Food } from './types'

// Open Food Facts: a free, open product database. Only the barcode or search words are sent.
const PRODUCTS = 'https://world.openfoodfacts.org'
/** Their search service. The older search page on the main site now needs an account. */
const SEARCH = 'https://search.openfoodfacts.org'
const FIELDS = 'code,product_name,brands,nutriments,serving_size,serving_quantity,serving_quantity_unit,product_quantity_unit'

interface Product {
  code?: string
  product_name?: string
  /** One comma-separated line from the product page, or a list like ["xx:Chobani"] from search. */
  brands?: string | string[]
  serving_size?: string
  serving_quantity?: number | string
  serving_quantity_unit?: string
  product_quantity_unit?: string
  nutriments?: Record<string, number | string>
}

const brandOf = (b: Product['brands']): string | undefined => {
  const first = (Array.isArray(b) ? b[0] : b?.split(',')[0])?.replace(/^[a-z]{2}:/, '').trim()
  return first ? first[0].toUpperCase() + first.slice(1) : undefined
}

/** "1 container (150 g)" becomes "1 container". The app shows the grams itself. */
const servingName = (size = ''): string => {
  const name = size.replace(/\(?\s*[\d.,]+\s*(g|gr|grams?|ml|cl|oz)\b\.?\s*\)?/gi, ' ').replace(/\s+/g, ' ').trim()
  return /[a-z]{2}/i.test(name) && name.length <= 24 ? name : '1 serving'
}

export function toFood(p: Product): Food | null {
  const n = (key: string) => Number(p.nutriments?.[`${key}_100g`])
  let kcal = n('energy-kcal')
  if (!Number.isFinite(kcal)) kcal = n('energy') / 4.184
  if (!Number.isFinite(kcal) || !p.product_name?.trim()) return null
  const or0 = (x: number) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : 0)
  const g = Number(p.serving_quantity)
  const servings = g > 0 ? [{ label: servingName(p.serving_size), g }] : []
  return {
    id: `off:${p.code}`,
    name: p.product_name.trim(),
    brand: brandOf(p.brands),
    per100: { kcal: Math.round(kcal), p: or0(n('proteins')), c: or0(n('carbohydrates')), f: or0(n('fat')), fibre: or0(n('fiber')) },
    servings: [...servings, { label: '100 g', g: 100 }],
    ...((p.serving_quantity_unit ?? p.product_quantity_unit) === 'ml' && { ml: 1 }),
    barcode: p.code,
    source: 'off',
  }
}

/** The search service only answers websites, so the iPhone app asks through iOS instead of the web view. */
async function request(url: string): Promise<{ status: number; data: unknown }> {
  if (isNative) {
    const res = await CapacitorHttp.get({ url, responseType: 'json', connectTimeout: 12000, readTimeout: 12000 })
    return { status: res.status, data: res.data }
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) })
  return { status: res.status, data: res.ok ? await res.json() : null }
}

async function get(url: string): Promise<unknown> {
  let res: { status: number; data: unknown }
  try {
    res = await request(url)
  } catch (e) {
    throw new Error(
      e instanceof DOMException && e.name === 'TimeoutError'
        ? 'The food database is slow right now. Try again in a moment.'
        : "Can't reach the food database. Check your connection.",
    )
  }
  if (res.status === 404) return {}
  if (res.status === 429) throw new Error('Too many searches in a row. Wait a minute, then try again.')
  if (res.status !== 200 || !res.data || typeof res.data !== 'object') throw new Error('The food database has a problem right now. Try again later.')
  return res.data
}

export async function lookupBarcode(code: string): Promise<Food | null> {
  const data = (await get(`${PRODUCTS}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`)) as { product?: Product }
  return data.product ? toFood({ ...data.product, code }) : null
}

export async function searchProducts(words: string): Promise<Food[]> {
  // Symbols are search commands there, so "7up (zero)" would otherwise fail.
  const plain = words.replace(/[^\p{L}\p{N}%'.]+/gu, ' ').trim()
  if (!plain) return []
  const langs = [...new Set(['en', navigator.language.slice(0, 2).toLowerCase()])].join()
  const q = new URLSearchParams({ q: plain, page_size: '30', langs, boost_phrase: 'true', fields: FIELDS })
  const data = (await get(`${SEARCH}/search?${q}`)) as { hits?: Product[] }
  return (data.hits ?? []).map(toFood).filter((f): f is Food => f !== null)
}
