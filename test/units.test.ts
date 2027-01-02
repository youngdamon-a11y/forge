import { describe, expect, it } from 'vitest'
import { FOODS } from '../src/data/foods'
import { toFood } from '../src/lib/off'
import type { Food } from '../src/lib/types'
import { amount, convert, GRAMS, servingUnit, step, unitOf, unitsFor } from '../src/lib/units'

const food = (name: string) => FOODS.find((f) => f.name.startsWith(name))!
const names = (f: Food, mine = [] as Food['servings']) => unitsFor(f, mine).map((u) => u.name)
const scanned = (name: string, over: Partial<Food> = {}): Food => ({ id: 'off:1', name, per100: { kcal: 131, p: 12, c: 0, f: 9, fibre: 0 }, servings: [{ label: '100 g', g: 100 }], source: 'off', ...over })
const egg = { name: 'medium egg', g: 50 }
const ml = { name: 'ml', g: 1 }

describe('food units', () => {
  it('turns a serving into something you can count', () => {
    expect(servingUnit({ label: '1 slice', g: 36 })).toEqual({ name: 'slice', g: 36 })
    expect(servingUnit({ label: '6 nuggets', g: 96 })).toEqual({ name: 'nugget', g: 16 })
    expect(servingUnit({ label: '2 biscuits', g: 25 })).toEqual({ name: 'biscuit', g: 12.5 })
    expect(servingUnit({ label: 'Half tin', g: 200 })).toEqual({ name: 'half tin', g: 200 })
    expect(servingUnit({ label: '100 g', g: 100 })).toBeNull()
    expect(servingUnit({ label: 'per average slice', g: 47 })).toEqual({ name: 'average slice', g: 47 })
    expect(servingUnit({ label: 'Per 2 biscuits', g: 30 })).toEqual({ name: 'biscuit', g: 15 })
    expect(servingUnit({ label: 'per 100 g', g: 100 })).toBeNull()
  })
  it('offers eggs for eggs, ml for drinks and oil, and grams for everything', () => {
    expect(names(food('Egg, whole'))).toEqual(['medium egg', 'large egg', 'g'])
    expect(names(food('Milk, semi'))).toEqual(['glass', 'splash', 'ml', 'g'])
    expect(unitsFor(food('Olive oil')).find((u) => u.name === 'ml')!.g).toBe(0.92)
    for (const f of FOODS) expect(names(f), f.name).toContain('g')
  })
  it('only offers ml for things you pour', () => {
    const pours = FOODS.filter((f) => names(f).includes('ml')).map((f) => f.name)
    expect(pours).toMatchInlineSnapshot(`
      [
        "Milk, semi skimmed",
        "Milk, whole",
        "Milk, skimmed",
        "Oat milk",
        "Almond milk, unsweetened",
        "Soy milk",
        "Olive oil",
        "Coconut oil",
        "Tomato soup",
        "Chicken soup",
        "Coffee, black",
        "Latte, semi skimmed",
        "Cappuccino, semi skimmed",
        "Tea with milk",
        "Orange juice",
        "Cola",
        "Diet cola",
        "Energy drink",
        "Sports drink",
        "Beer",
        "Wine, red",
        "Wine, white",
        "Spirit, 40%",
      ]
    `)
  })
  it('knows a scanned box of eggs, but not chocolate ones', () => {
    expect(names(scanned('6 Very Large Free Range Eggs'))).toEqual(['large egg', 'medium egg', 'g'])
    expect(names(scanned('Free range eggs medium x12'))[0]).toBe('medium egg')
    for (const n of ['Mini Eggs', 'Creme Egg', 'Egg noodles', 'Egg mayonnaise sandwich', 'Liquid egg whites']) expect(names(scanned(n)), n).toEqual(['g'])
  })
  it('takes ml from a scanned label', () => {
    const cola = toFood({ code: '1', product_name: 'Fizz', nutriments: { 'energy-kcal_100g': 42 }, serving_size: '1 can (330 ml)', serving_quantity: 330, serving_quantity_unit: 'ml' })!
    expect(unitsFor(cola)).toEqual([{ name: 'can', g: 330 }, ml, GRAMS])
    expect(names(toFood({ code: '2', product_name: 'Oats', nutriments: { 'energy-kcal_100g': 370 }, serving_quantity: 40, serving_quantity_unit: 'g' })!)).toEqual(['serving', 'g'])
  })
  it('adds units of your own', () => expect(names(food('Egg, whole'), [{ label: '1 duck egg', g: 70 }])).toEqual(['medium egg', 'large egg', 'duck egg', 'g']))
  it('writes amounts the way people say them', () => {
    expect([amount(100, egg), amount(50, egg), amount(25, egg), amount(75, { name: 'slice', g: 50 }), amount(250, ml), amount(80, GRAMS)])
      .toEqual(['2 medium eggs', '1 medium egg', '0.5 medium egg', '1.5 slices', '250 ml', '80 g'])
    expect([amount(400, { name: 'glass', g: 200 }), amount(236, { name: 'medium', g: 118 }), amount(20, { name: 'cup of berries', g: 10 }), amount(100, { name: 'half', g: 50 })])
      .toEqual(['2 glasses', '2 medium', '2 cups of berries', '2 halves'])
  })
  it('shows older entries in units when they divide evenly', () => {
    expect(unitOf({ grams: 100 }, food('Egg, whole')).name).toBe('medium egg')
    expect(unitOf({ grams: 130 }, food('Egg, whole'))).toBe(GRAMS)
    expect(unitOf({ grams: 330, unit: ml }, food('Egg, whole'))).toBe(ml)
    expect(unitOf({ grams: 330 }, food('Milk, semi')).name).toBe('ml')
    expect(unitOf({ grams: 100 })).toBe(GRAMS)
  })
  it('keeps the count between sizes and the weight between measures', () => {
    const large = { name: 'large egg', g: 58 }
    expect([convert(2, egg, large), convert(2, large, GRAMS), convert(116, GRAMS, egg), convert(10, GRAMS, egg)]).toEqual([2, 116, 2, 1])
  })
  it('steps by one, by 10 g and by 50 ml', () => {
    expect([step(1, egg, true), step(1.5, egg, true), step(0.5, egg, true), step(2, egg, false), step(1, egg, false), step(0.5, egg, false)]).toEqual([2, 2, 1, 1, 0.5, 0.5])
    expect([step(100, GRAMS, true), step(104, GRAMS, false), step(10, GRAMS, false), step(200, ml, true)]).toEqual([110, 100, 10, 250])
  })
})
