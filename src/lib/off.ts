import type { Food } from './types'

// Open Food Facts: a free, open product database. Only the barcode or search words are sent.
const HOST = 'https://world.openfoodfacts.org'
const FIELDS = 'code,product_name,brands,nutriments,serving_size,serving_quantity'

interface Product {
  code?: string
  product_name?: string
  brands?: string
  serving_size?: string
  serving_quantity?: number | string
  nutriments?: Record<string, number | string>
}

export function toFood(p: Product): Food | null {
  const n = (key: string) => Number(p.nutriments?.[`${key}_100g`])
  let kcal = n('energy-kcal')
  if (!Number.isFinite(kcal)) kcal = n('energy') / 4.184
  if (!Number.isFinite(kcal) || !p.product_name?.trim()) return null
  const or0 = (x: number) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : 0)
  const g = Number(p.serving_quantity)
  const servings = g > 0 ? [{ label: `1 serving${p.serving_size ? ` (${p.serving_size})` : ''}`, g }] : []
  return {
    id: `off:${p.code}`,
    name: p.product_name.trim(),
    brand: p.brands?.split(',')[0].trim() || undefined,
    per100: { kcal: Math.round(kcal), p: or0(n('proteins')), c: or0(n('carbohydrates')), f: or0(n('fat')), fibre: or0(n('fiber')) },
    servings: [...servings, { label: '100 g', g: 100 }],
    barcode: p.code,
    source: 'off',
  }
}

async function get(path: string): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(HOST + path, { signal: AbortSignal.timeout(12000) })
  } catch (e) {
    throw new Error(
      e instanceof DOMException && e.name === 'TimeoutError'
        ? 'The food database is slow right now. Try again in a moment.'
        : "Can't reach the food database. Check your connection.",
    )
  }
  if (res.status === 404) return {}
  if (res.status === 429) throw new Error('Too many searches in a row. Wait a minute, then try again.')
  if (!res.ok) throw new Error('The food database has a problem right now. Try again later.')
  return res.json()
}

export async function lookupBarcode(code: string): Promise<Food | null> {
  const data = (await get(`/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`)) as { product?: Product }
  return data.product ? toFood({ ...data.product, code }) : null
}

export async function searchProducts(words: string): Promise<Food[]> {
  const q = new URLSearchParams({ search_terms: words, search_simple: '1', action: 'process', json: '1', page_size: '30', sort_by: 'unique_scans_n', fields: FIELDS })
  const data = (await get(`/cgi/search.pl?${q}`)) as { products?: Product[] }
  return (data.products ?? []).map(toFood).filter((f): f is Food => f !== null)
}
