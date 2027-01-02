type P = [number, number]

/** Side view, facing right. The shoulder follows from the hip and torso angle (0 upright, 90 face down). */
export interface Side {
  h: P
  t: number
  /** Near hand, and the far one when it does something different. */
  a: P
  a2?: P
  /** Near ankle and far ankle. */
  f: P
  f2?: P
  toe?: P
}

/** Front view, mirrored. Hands and feet are offsets from the centre line. */
export interface Front {
  h: number
  /** Torso length, shortened when leaning toward the viewer. */
  len: number
  a: P
  f: P
}

export type Prop = ['line', number, number, number, number] | ['ring', number, number, number]

export type Gear =
  | 'bar' | 'db' | 'kb' | 'handle' | 'backbar' | 'frontbar' | 'chestdb' | 'hipbar'
  | 'sled' | 'pad' | 'wheel' | 'footpad' | 'stick'

interface Base {
  gear?: Gear
  /** Where a cable runs from, ending at the hand (or at the foot with cableFoot). */
  cable?: P
  cableFoot?: boolean
  props?: Prop[]
  /** Which way the elbow bends. */
  eb?: 1 | -1
  secs?: number
}
export type Anim = Base & ({ view: 'side'; k: Side[] } | { view: 'front'; k: Front[] })

const bench: Prop[] = [['line', 46, 106, 112, 106], ['line', 58, 106, 58, 138], ['line', 102, 106, 102, 138]]
const inclineBench: Prop[] = [['line', 104, 117, 66, 84], ['line', 98, 118, 118, 118], ['line', 106, 118, 106, 138]]
const chair: Prop[] = [['line', 72, 116, 98, 116], ['line', 72, 112, 67, 64], ['line', 85, 116, 85, 138]]
const seat: Prop[] = [['line', 66, 116, 92, 116], ['line', 79, 116, 79, 138]]
const stand: Pick<Side, 'h' | 't' | 'f'> = { h: [98, 81], t: 3, f: [99, 134] }

const side = (k: Side[], extra: Base = {}): Anim => ({ view: 'side', k, ...extra })
const front = (k: Front[], extra: Base = {}): Anim => ({ view: 'front', k, ...extra })

const squat = (gear?: Gear, t = 38): Anim => {
  const hold = (h: P, a: number): P => {
    const s: P = [h[0] + 34 * Math.sin((a * Math.PI) / 180), h[1] - 34 * Math.cos((a * Math.PI) / 180)]
    if (gear === 'backbar') return [s[0] + 5, s[1] + 1]
    if (gear === 'frontbar') return [s[0] + 9, s[1] - 1]
    if (gear === 'chestdb') return [s[0] + 13, s[1] + 11]
    return [s[0] + 34, s[1] + 4]
  }
  return side([
    { h: [98, 81], t: 4, a: hold([98, 81], 4), f: [100, 134] },
    { h: [80, 112], t, a: hold([80, 112], t), f: [100, 134] },
  ], { gear, eb: gear === 'frontbar' ? 1 : 1 })
}

const stride = (lift: number, reach: number, arm: number, lean: number, gear?: Gear): Anim => {
  const up: P = [104, 134 - lift]
  const fwd: P = [100 + reach, 132]
  const under: P = [98, 134]
  const back: P = [100 - reach, 130]
  const sx = 98 + 34 * Math.sin((lean * Math.PI) / 180)
  const [a, b]: P[] = gear ? [[sx, 83], [sx, 83]] : [[sx + arm, 74], [sx - arm * 0.8, 78]]
  const mid: P = gear ? [sx, 83] : [sx + 4, 80]
  const at = (f: P, f2: P, x: P, x2: P, y = 82): Side => ({ h: [98, y], t: lean, f, f2, a: x, a2: x2 })
  return side([at(fwd, back, b, a, 84), at(under, up, mid, mid), at(back, fwd, a, b, 84), at(up, under, mid, mid)], { gear, secs: gear ? 1.6 : 1.1 })
}

const lunge = (gear?: Gear): Anim => side([
  { h: [98, 86], t: 3, a: gear === 'backbar' ? [105, 53] : [100, 88], f: [122, 134], f2: [72, 130] },
  { h: [96, 108], t: 3, a: gear === 'backbar' ? [103, 75] : [98, 110], f: [122, 134], f2: [66, 130] },
], { gear })

const benchPress = (gear: Gear): Anim => side([
  { h: [100, 98], t: -90, a: [70, 62], f: [128, 134] },
  { h: [100, 98], t: -90, a: [73, 86], f: [128, 134] },
], { gear, props: bench })

const inclinePress = (gear: Gear): Anim => side([
  { h: [100, 109], t: -50, a: [80, 51], f: [130, 134] },
  { h: [100, 109], t: -50, a: [86, 76], f: [130, 134] },
], { gear, props: inclineBench })

const curl = (extra: Base): Anim => side([
  { ...stand, a: [103, 83] },
  { ...stand, a: [118, 55] },
], extra)

const pedal = (deg: number): P => [102 + 11 * Math.cos((deg * Math.PI) / 180), 118 + 11 * Math.sin((deg * Math.PI) / 180)]

export const ANIMS: Record<string, Anim> = {
  'squat-back': squat('backbar'),
  'squat-front': squat('frontbar', 24),
  'squat-goblet': squat('chestdb', 26),
  'squat-body': squat(undefined, 34),
  hacksquat: side([
    { h: [92, 84], t: -20, a: [88, 58], f: [114, 131] },
    { h: [99, 106], t: -20, a: [95, 80], f: [114, 131] },
  ], { gear: 'pad' }),
  legpress: side([
    { h: [80, 116], t: -50, a: [78, 106], f: [123, 86] },
    { h: [80, 116], t: -50, a: [78, 106], f: [107, 99] },
  ], { gear: 'sled', props: [['line', 46, 100, 78, 127], ['line', 78, 127, 94, 124]] }),
  deadlift: side([
    { h: [82, 105], t: 55, a: [105, 121], f: [98, 134] },
    { h: [97, 81], t: 0, a: [102, 83], f: [98, 134] },
  ], { gear: 'bar' }),
  rdl: side([
    { h: [97, 81], t: 0, a: [102, 83], f: [98, 134] },
    { h: [80, 88], t: 75, a: [106, 113], f: [98, 134] },
  ], { gear: 'bar' }),
  'rdl-db': side([
    { h: [97, 81], t: 0, a: [102, 83], f: [98, 134] },
    { h: [80, 88], t: 75, a: [106, 113], f: [98, 134] },
  ], { gear: 'db' }),
  goodmorning: side([
    { h: [97, 81], t: 0, a: [102, 48], f: [98, 134] },
    { h: [80, 87], t: 70, a: [116, 80], f: [98, 134] },
  ], { gear: 'backbar' }),
  swing: side([
    { h: [82, 92], t: 66, a: [86, 104], f: [98, 134] },
    { h: [98, 81], t: -3, a: [131, 56], f: [98, 134] },
  ], { gear: 'kb', secs: 1.8 }),
  pullthrough: side([
    { h: [80, 90], t: 70, a: [88, 106], f: [98, 134] },
    { h: [98, 81], t: 0, a: [103, 83], f: [98, 134] },
  ], { cable: [8, 128] }),
  hipthrust: side([
    { h: [86, 124], t: -55, a: [85, 114], f: [128, 134] },
    { h: [92, 104], t: -90, a: [91, 94], f: [128, 134] },
  ], { gear: 'hipbar', props: [['line', 30, 112, 60, 112], ['line', 36, 112, 36, 138], ['line', 54, 112, 54, 138]] }),
  bridge: side([
    { h: [98, 130], t: -90, a: [96, 134], f: [126, 134] },
    { h: [95, 113], t: -118, a: [96, 134], f: [126, 134] },
  ]),
  kickback: side([
    { h: [96, 82], t: 25, a: [138, 66], f: [106, 130], f2: [96, 134] },
    { h: [96, 82], t: 30, a: [138, 66], f: [56, 116], f2: [96, 134] },
  ], { cable: [178, 134], cableFoot: true, props: [['line', 140, 40, 140, 138]] }),
  lunge: lunge('db'),
  'lunge-bb': lunge('backbar'),
  bulgarian: side([
    { h: [94, 84], t: 6, a: [98, 87], f: [112, 134], f2: [58, 104] },
    { h: [90, 106], t: 12, a: [97, 109], f: [112, 134], f2: [58, 104] },
  ], { gear: 'db', props: [['line', 40, 111, 64, 111], ['line', 46, 111, 46, 138], ['line', 60, 111, 60, 138]] }),
  stepup: side([
    { h: [94, 83], t: 10, a: [99, 86], f: [118, 107], f2: [92, 134] },
    { h: [114, 56], t: 2, a: [115, 59], f: [118, 107], f2: [106, 105] },
  ], { gear: 'db', props: [['line', 102, 114, 134, 114], ['line', 102, 114, 102, 138], ['line', 134, 114, 134, 138]] }),
  legext: side([
    { h: [80, 107], t: -8, a: [80, 108], f: [108, 132] },
    { h: [80, 107], t: -8, a: [80, 108], f: [133, 104] },
  ], { gear: 'footpad', props: chair }),
  'legcurl-seated': side([
    { h: [80, 107], t: -8, a: [80, 108], f: [133, 104] },
    { h: [80, 107], t: -8, a: [80, 108], f: [97, 129] },
  ], { gear: 'footpad', props: chair }),
  'legcurl-lying': side([
    { h: [92, 98], t: 90, a: [138, 122], f: [40, 100] },
    { h: [92, 98], t: 90, a: [138, 122], f: [66, 73] },
  ], { gear: 'footpad', props: [['line', 60, 106, 140, 106], ['line', 72, 106, 72, 138], ['line', 126, 106, 126, 138]] }),
  sissy: side([
    { h: [98, 81], t: 0, a: [122, 66], f: [99, 134] },
    { h: [98, 97], t: -34, a: [104, 86], f: [100, 130], toe: [108, 138] },
  ]),
  wallsit: side([
    { h: [84, 108], t: 0, a: [92, 106], f: [111, 134] },
    { h: [84, 109], t: 0, a: [92, 107], f: [111, 134] },
  ], { props: [['line', 74, 40, 74, 138]], secs: 4 }),
  nordic: side([
    { h: [87, 105], t: 0, a: [98, 82], f: [60, 132] },
    { h: [109, 117], t: 56, a: [150, 112], f: [60, 132] },
  ], { props: [['line', 50, 124, 60, 124], ['line', 50, 124, 50, 138]] }),
  calf: side([
    { h: [98, 84], t: 2, a: [101, 87], f: [98, 137], toe: [108, 134] },
    { h: [100, 72], t: 2, a: [103, 75], f: [101, 125], toe: [108, 134] },
  ], { props: [['line', 106, 139, 130, 139]] }),
  'calf-seated': side([
    { h: [80, 107], t: 0, a: [100, 98], f: [106, 137], toe: [117, 134] },
    { h: [80, 107], t: 0, a: [101, 92], f: [109, 125], toe: [117, 134] },
  ], { props: [...seat, ['line', 115, 139, 136, 139]] }),
  bench: benchPress('bar'),
  'bench-db': benchPress('db'),
  incline: inclinePress('bar'),
  'incline-db': inclinePress('db'),
  chestpress: side([
    { h: [84, 108], t: -5, a: [95, 80], f: [116, 134] },
    { h: [84, 108], t: -5, a: [116, 76], f: [116, 134] },
  ], { gear: 'handle', props: chair }),
  pushup: side([
    { h: [89, 110], t: 66, a: [122, 133], f: [40, 132] },
    { h: [93, 125], t: 83, a: [122, 133], f: [40, 132] },
  ]),
  'pushup-dec': side([
    { h: [94, 99], t: 86, a: [128, 133], f: [40, 104] },
    { h: [93, 113], t: 100, a: [128, 133], f: [40, 104] },
  ], { props: [['line', 20, 112, 50, 112], ['line', 26, 112, 26, 138], ['line', 44, 112, 44, 138]] }),
  pike: side([
    { h: [90, 88], t: 118, a: [136, 133], f: [62, 132] },
    { h: [94, 92], t: 142, a: [136, 133], f: [62, 132] },
  ]),
  dip: side([
    { h: [95, 83], t: 8, a: [100, 85], f: [76, 124] },
    { h: [89, 104], t: 24, a: [100, 85], f: [66, 138] },
  ], { props: [['line', 86, 89, 122, 89], ['line', 118, 89, 118, 138]] }),
  benchdip: side([
    { h: [87, 102], t: -3, a: [74, 103], f: [130, 134] },
    { h: [89, 121], t: -3, a: [74, 103], f: [130, 134] },
  ], { props: [['line', 42, 109, 76, 109], ['line', 48, 109, 48, 138], ['line', 70, 109, 70, 138]] }),
  fly: front([
    { h: 81, len: 34, a: [45, 48], f: [11, 134] },
    { h: 81, len: 34, a: [5, 60], f: [11, 134] },
  ], { gear: 'handle', cable: [86, 34], eb: 1 }),
  ohp: front([
    { h: 81, len: 34, a: [21, 45], f: [11, 134] },
    { h: 81, len: 34, a: [19, 13], f: [11, 134] },
  ], { gear: 'bar', eb: 1 }),
  'ohp-db': front([
    { h: 81, len: 34, a: [27, 42], f: [11, 134] },
    { h: 81, len: 34, a: [15, 13], f: [11, 134] },
  ], { gear: 'db', eb: 1 }),
  'ohp-m': front([
    { h: 100, len: 34, a: [25, 62], f: [17, 134] },
    { h: 100, len: 34, a: [17, 32], f: [17, 134] },
  ], { gear: 'handle', eb: 1, props: [['line', 84, 108, 116, 108], ['line', 100, 108, 100, 138]] }),
  lateral: front([
    { h: 81, len: 34, a: [18, 82], f: [9, 134] },
    { h: 81, len: 34, a: [47, 46], f: [9, 134] },
  ], { gear: 'db', eb: -1 }),
  frontraise: side([
    { ...stand, a: [104, 83] },
    { ...stand, a: [136, 48] },
  ], { gear: 'db' }),
  upright: front([
    { h: 81, len: 34, a: [9, 82], f: [9, 134] },
    { h: 81, len: 34, a: [11, 56], f: [9, 134] },
  ], { gear: 'stick', cable: [0, 138], eb: -1 }),
  facepull: side([
    { ...stand, t: -2, a: [132, 42] },
    { ...stand, t: -5, a: [111, 36] },
  ], { gear: 'handle', cable: [178, 38] }),
  reardelt: front([
    { h: 90, len: 12, a: [13, 112], f: [11, 134] },
    { h: 90, len: 12, a: [46, 74], f: [11, 134] },
  ], { gear: 'db', eb: -1 }),
  row: side([
    { h: [84, 90], t: 62, a: [113, 110], f: [98, 134] },
    { h: [84, 90], t: 62, a: [102, 91], f: [98, 134] },
  ], { gear: 'bar' }),
  'row-db': side([
    { h: [88, 86], t: 74, a: [119, 112], a2: [140, 106], f: [92, 134], f2: [70, 107] },
    { h: [88, 86], t: 74, a: [102, 88], a2: [140, 106], f: [92, 134], f2: [70, 107] },
  ], { gear: 'db', props: [['line', 62, 114, 152, 114], ['line', 72, 114, 72, 138], ['line', 144, 114, 144, 138]] }),
  'row-seated': side([
    { h: [80, 112], t: 14, a: [122, 88], f: [128, 118] },
    { h: [80, 112], t: -5, a: [92, 92], f: [128, 118] },
  ], { gear: 'handle', cable: [180, 92], props: [['line', 62, 121, 100, 121], ['line', 80, 121, 80, 138], ['line', 138, 104, 138, 138]] }),
  'row-m': side([
    { h: [80, 110], t: 6, a: [126, 78], f: [112, 134] },
    { h: [80, 110], t: 2, a: [89, 87], f: [112, 134] },
  ], { gear: 'handle', props: [['line', 62, 119, 94, 119], ['line', 78, 119, 78, 138], ['line', 97, 66, 97, 92], ['line', 97, 90, 104, 138]] }),
  'row-cs': side([
    { h: [78, 108], t: 50, a: [106, 121], f: [50, 134] },
    { h: [78, 108], t: 50, a: [90, 96], f: [50, 134] },
  ], { gear: 'db', props: [['line', 78, 121, 116, 90], ['line', 96, 106, 104, 138]] }),
  invrow: side([
    { h: [123, 111], t: -67, a: [96, 62], f: [173, 132] },
    { h: [131, 99], t: -52, a: [96, 62], f: [173, 132] },
  ], { gear: 'stick', eb: -1, props: [['line', 88, 34, 88, 138]] }),
  pulldown: front([
    { h: 108, len: 34, a: [34, 44], f: [14, 134] },
    { h: 108, len: 34, a: [28, 70], f: [14, 134] },
  ], { gear: 'stick', cable: [0, 4], eb: 1, props: [['line', 84, 117, 116, 117], ['line', 100, 117, 100, 138]] }),
  pullup: front([
    { h: 84, len: 34, a: [30, 20], f: [5, 134] },
    { h: 63, len: 34, a: [30, 20], f: [5, 113] },
  ], { eb: 1, props: [['line', 48, 18, 152, 18]] }),
  straightarm: side([
    { ...stand, t: 12, a: [134, 36] },
    { ...stand, t: 12, a: [110, 84] },
  ], { gear: 'handle', cable: [170, 6] }),
  shrug: front([
    { h: 81, len: 32, a: [19, 83], f: [9, 134] },
    { h: 81, len: 40, a: [19, 76], f: [9, 134] },
  ], { gear: 'db', eb: -1 }),
  backext: side([
    { h: [98, 92], t: 132, a: [122, 120], f: [60, 130] },
    { h: [98, 92], t: 46, a: [128, 82], f: [60, 130] },
  ], { props: [['line', 92, 108, 110, 96], ['line', 100, 102, 100, 138], ['line', 48, 128, 62, 140]] }),
  curl: curl({ gear: 'db' }),
  'curl-cable': curl({ gear: 'handle', cable: [158, 136] }),
  'curl-towel': curl({ cable: [86, 134] }),
  'curl-inc': side([
    { h: [104, 109], t: -35, a: [82, 117], f: [132, 134] },
    { h: [104, 109], t: -35, a: [103, 90], f: [132, 134] },
  ], { gear: 'db', props: [['line', 100, 117, 72, 76], ['line', 100, 118, 120, 118], ['line', 108, 118, 108, 138]] }),
  preacher: side([
    { h: [74, 107], t: 14, a: [109, 98], f: [98, 134] },
    { h: [74, 107], t: 14, a: [102, 68], f: [98, 134] },
  ], { gear: 'db', props: [...seat, ['line', 90, 97, 112, 112], ['line', 102, 106, 102, 138]] }),
  pushdown: side([
    { ...stand, t: 5, a: [118, 62] },
    { ...stand, t: 5, a: [107, 84] },
  ], { gear: 'handle', cable: [130, 4] }),
  ohext: side([
    { ...stand, a: [85, 41] },
    { ...stand, a: [99, 11] },
  ], { gear: 'db' }),
  skull: side([
    { h: [100, 98], t: -90, a: [66, 62], f: [128, 134] },
    { h: [100, 98], t: -90, a: [41, 79], f: [128, 134] },
  ], { gear: 'bar', props: bench }),
  wrist: side([
    { h: [79, 107], t: 24, a: [122, 104], f: [106, 134] },
    { h: [79, 107], t: 24, a: [121, 94], f: [106, 134] },
  ], { gear: 'db', props: seat }),
  plank: side([
    { h: [89, 121], t: 79, a: [140, 133], f: [36, 132] },
    { h: [89, 120], t: 80, a: [140, 133], f: [36, 132] },
  ], { secs: 4 }),
  crunch: side([
    { h: [106, 129], t: -90, a: [62, 119], f: [138, 134] },
    { h: [106, 129], t: -58, a: [70, 98], f: [138, 134] },
  ]),
  'crunch-cable': side([
    { h: [92, 105], t: 14, a: [111, 62], f: [66, 132] },
    { h: [90, 106], t: 74, a: [134, 104], f: [66, 132] },
  ], { cable: [142, 4] }),
  legraise: side([
    { h: [100, 84], t: 0, a: [101, 14], f: [101, 137] },
    { h: [98, 84], t: -6, a: [101, 14], f: [148, 78] },
  ], { props: [['line', 76, 12, 126, 12]] }),
  abwheel: side([
    { h: [84, 104], t: 60, a: [117, 124], f: [57, 132] },
    { h: [101, 114], t: 82, a: [166, 124], f: [57, 132] },
  ], { gear: 'wheel' }),
  deadbug: side([
    { h: [104, 126], t: -90, a: [72, 90], a2: [72, 90], f: [131, 99], f2: [131, 99] },
    { h: [104, 126], t: -90, a: [72, 90], a2: [37, 114], f: [153, 118], f2: [131, 99] },
  ]),
  pallof: side([
    { ...stand, a: [113, 62] },
    { ...stand, a: [136, 55] },
  ], { gear: 'handle' }),
  climber: side([
    { h: [88, 106], t: 68, a: [122, 133], f: [40, 132], f2: [92, 128] },
    { h: [88, 106], t: 68, a: [122, 133], f: [92, 128], f2: [40, 132] },
  ], { secs: 1.2 }),
  run: stride(24, 24, 22, 10),
  walk: stride(8, 16, 14, 3),
  carry: stride(8, 14, 0, 0, 'db'),
  bike: side([0, 90, 180, 270].map((d) => ({ h: [84, 82] as P, t: 42, a: [134, 80] as P, f: pedal(d), f2: pedal(d + 180) })), {
    secs: 1.4,
    props: [['ring', 60, 121, 16], ['ring', 146, 121, 16], ['line', 80, 94, 102, 118], ['line', 60, 121, 84, 98], ['line', 84, 98, 132, 92], ['line', 134, 84, 146, 121]],
  }),
  rower: side([
    { h: [108, 117], t: 25, a: [157, 98], f: [136, 118] },
    { h: [84, 117], t: -20, a: [92, 96], f: [136, 118] },
  ], { gear: 'handle', cable: [184, 100], props: [['line', 40, 128, 178, 128], ['line', 142, 106, 142, 128]] }),
  swim: side([
    { h: [92, 92], t: 88, a: [161, 88], a2: [96, 100], f: [40, 90], f2: [40, 98] },
    { h: [92, 92], t: 88, a: [128, 124], a2: [122, 62], f: [40, 98], f2: [40, 90] },
    { h: [92, 92], t: 88, a: [96, 100], a2: [161, 88], f: [40, 90], f2: [40, 98] },
    { h: [92, 92], t: 88, a: [122, 62], a2: [128, 124], f: [40, 98], f2: [40, 90] },
  ], { secs: 2.4, props: [['line', 12, 106, 30, 106], ['line', 170, 106, 188, 106]] }),
  jump: side([
    { h: [98, 84], t: 2, a: [116, 72], f: [99, 134] },
    { h: [98, 74], t: 2, a: [116, 62], f: [98, 125], toe: [104, 131] },
  ], { gear: 'handle', secs: 0.9 }),
  abduct: front([
    { h: 84, len: 34, a: [17, 80], f: [6, 136] },
    { h: 84, len: 34, a: [17, 80], f: [40, 124] },
  ], { eb: -1, props: [['line', 82, 94, 118, 94], ['line', 100, 94, 100, 138]] }),
}
