import type { Food, FoodEntry, FoodUnit, Serving } from './types'
import { trim } from './util'

/** Everything is kept in grams underneath. A unit is a name for a number of grams. */
export const GRAMS: FoodUnit = { name: 'g', g: 1 }

export const isMeasure = (u: FoodUnit) => u.name === 'g' || u.name === 'ml'

const singular = (name: string) => name
  .replace(/ies$/, 'y').replace(/(ss|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1')

const plural = (name: string): string => {
  const [head, ...rest] = name.split(/( of |, )/)
  const many = /\b(medium|whole|large|small|half)$/.test(head) ? head.replace(/half$/, 'halves')
    : /[^aeiou]y$/.test(head) ? head.replace(/y$/, 'ies')
    : /(s|x|ch|sh)$/.test(head) ? `${head}es` : `${head}s`
  return many + rest.join('')
}

/** "1 slice" is a slice, "6 nuggets" is six of a nugget, "Half tin" is a half tin. "100 g" is not a unit of its own. */
export function servingUnit(s: Serving): FoodUnit | null {
  // Packets say things like "per average slice".
  const label = s.label.trim().replace(/^(per|an?|one|each)\s+(?=\S)/i, '')
  if (/^[\d.,]+\s*(g|ml)$/i.test(label)) return null
  const m = label.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/)
  const n = m ? Number(m[1].replace(',', '.')) : 1
  const name = m ? m[2] : label[0].toLowerCase() + label.slice(1)
  return n > 0 && s.g > 0 ? { name: n > 1 ? singular(name) : name, g: s.g / n } : null
}

const DRINK = /\b(milk|juice|squash|cordial|smoothie|water|cola|coke|pepsi|lemonade|drink|beer|lager|ale|cider|wine|prosecco|spirit|vodka|gin|rum|whisky|coffee|latte|cappuccino|americano|flat white|tea|soup|broth|shake|kombucha|tonic|kefir)\b/i
const NOT_DRINK = /chocolate(?! (milk|drink|shake))|powder|\bin (spring )?water|made with|\b(bar|biscuits?|cakes?|bread|loaf|granules|beans|ice cream|sausages?)\b/i

/** What a millilitre weighs, for foods you'd pour. Packets give drinks per 100 ml, so there it counts as a gram. */
export function mlWeight(food: Pick<Food, 'name' | 'ml'>): number | null {
  if (food.ml) return food.ml
  if (/\boil$/i.test(food.name.trim())) return 0.92
  return DRINK.test(food.name) && !NOT_DRINK.test(food.name) ? 1 : null
}

const EGGS = /\beggs\b|\begg$/i
const NOT_EGGS = /chocolate|cadbury|cr[eè]me|cream|easter|mini|candy|caramel|scotch|white|yolk|quail|duck|noodle|pasta|mayo|sandwich|salad|rice|custard|bites?|benedict|muffin|curry/i

/** A scanned box of eggs rarely says what one weighs. These are UK sizes, without the shell. */
function eggs(food: Food): FoodUnit[] {
  if (food.source === 'builtin' || !EGGS.test(food.name.trim()) || NOT_EGGS.test(food.name)) return []
  const sizes = [{ name: 'medium egg', g: 50 }, { name: 'large egg', g: 58 }]
  return /large/i.test(food.name) ? sizes.reverse() : sizes
}

/** The ways to count a food, its usual one first. `mine` are units added by hand. */
export function unitsFor(food: Food, mine: Serving[] = []): FoodUnit[] {
  const ml = mlWeight(food)
  const all = [
    ...[...food.servings, ...mine].map(servingUnit).filter((u): u is FoodUnit => !!u),
    ...eggs(food), ...(ml ? [{ name: 'ml', g: ml }] : []), GRAMS,
  ]
  return all.filter((u, i) => all.findIndex((x) => x.name === u.name) === i)
}

/** "2 medium eggs", "1.5 slices", "250 ml", "80 g". */
export function amount(grams: number, unit: FoodUnit): string {
  const n = grams / unit.g
  if (isMeasure(unit)) return `${trim(n, 0)} ${unit.name}`
  const shown = trim(n, 2)
  return `${shown} ${Number(shown) > 1 ? plural(unit.name) : unit.name}`
}

/** The unit an entry was logged in. Entries from before units were kept get one when it divides evenly. */
export function unitOf(entry: Pick<FoodEntry, 'grams' | 'unit'>, food?: Food): FoodUnit {
  if (entry.unit) return entry.unit
  if (!food || !entry.grams) return GRAMS
  const [usual] = unitsFor(food)
  const halves = (entry.grams / usual.g) * 2
  if (!isMeasure(usual) && halves > 0.9 && halves < 21 && Math.abs(halves - Math.round(halves)) < 0.02) return usual
  return unitsFor(food).find((u) => u.name === 'ml') ?? GRAMS
}

/** The amount to show after changing unit: two medium eggs become two large ones, and 100 g becomes two eggs. */
export function convert(count: number, from: FoodUnit, to: FoodUnit): number {
  if (isMeasure(to)) return Math.round((count * from.g) / to.g)
  return isMeasure(from) ? Math.max(1, Math.round((count * from.g) / to.g)) : count
}

/** One tap of plus or minus. */
export function step(count: number, unit: FoodUnit, up: boolean): number {
  const by = unit.name === 'ml' ? 50 : unit.name === 'g' ? 10 : 1
  if (up) return (Math.floor(count / by + 0.001) + 1) * by
  return Math.max(by === 1 ? 0.5 : by, (Math.ceil(count / by - 0.001) - 1) * by)
}
