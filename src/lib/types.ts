export type Unit = 'kg' | 'lb'
export type Goal = 'build' | 'lose' | 'strength' | 'fit'
export type Level = 'new' | 'some' | 'experienced'
export type Kit = 'gym' | 'rack' | 'dumbbells' | 'bodyweight'

export type Muscle =
  | 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'forearms'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'core' | 'cardio'

export type Equipment =
  | 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'kettlebell' | 'band' | 'other'

/** What a set records: weight and reps, bodyweight reps (weight is extra load), time, or distance and time. */
export type Kind = 'weight' | 'body' | 'time' | 'cardio'

export type Pattern =
  | 'squat' | 'hinge' | 'lunge' | 'hpush' | 'incline' | 'vpush' | 'hpull' | 'vpull'
  | 'chestiso' | 'sidedelt' | 'reardelt' | 'biceps' | 'triceps' | 'quads' | 'hams'
  | 'glutes' | 'calves' | 'core' | 'traps' | 'forearms' | 'cardio' | 'other'

export interface Exercise {
  id: string
  name: string
  equipment: Equipment
  muscle: Muscle
  secondary: Muscle[]
  pattern: Pattern
  anim: string
  /** Lower is suggested first within its pattern. */
  rank: number
  kind: Kind
  level: 1 | 2 | 3
  steps: string[]
  mistake: string
  custom?: boolean
}

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure'

export interface SetEntry {
  id: string
  type: SetType
  kg: number | null
  reps: number | null
  secs: number | null
  metres: number | null
  rpe: number | null
  done: boolean
}

export interface WorkoutExercise {
  id: string
  exerciseId: string
  notes: string
  restSec: number
  repLo: number
  repHi: number
  /** True when this exercise runs straight into the next one with no rest. */
  superset?: boolean
  /** Part of a Quick Blast, so it's lighter with short rests. Its weights are compared with other blasts only. */
  blast?: boolean
  sets: SetEntry[]
}

export interface Workout {
  id: string
  name: string
  routineId?: string
  start: number
  end: number | null
  exercises: WorkoutExercise[]
  notes: string
}

export interface RoutineExercise {
  id: string
  exerciseId: string
  sets: number
  repLo: number
  repHi: number
  restSec: number
  superset?: boolean
  blast?: boolean
}

export interface Routine {
  id: string
  name: string
  exercises: RoutineExercise[]
  /** Set on routines that belong to the generated plan; they rotate in this order. */
  planOrder?: number
}

export interface Macros {
  kcal: number
  p: number
  c: number
  f: number
  fibre: number
}

export interface Serving {
  label: string
  g: number
}

/** A way to count a food, such as a slice. Grams and millilitres are units too. */
export interface FoodUnit {
  name: string
  g: number
}

export interface Food {
  id: string
  name: string
  brand?: string
  per100: Macros
  servings: Serving[]
  /** What a millilitre weighs in grams, for drinks. */
  ml?: number
  barcode?: string
  source: 'builtin' | 'off' | 'custom'
}

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snacks'

export interface FoodEntry extends Macros {
  id: string
  date: string
  meal: Meal
  name: string
  brand?: string
  foodId?: string
  /** Missing for quick-add entries, which carry macros only. */
  grams?: number
  /** What it was counted in. Older entries don't have one. */
  unit?: FoodUnit
  at: number
}

export interface SavedMeal {
  id: string
  name: string
  items: Omit<FoodEntry, 'id' | 'date' | 'meal' | 'at'>[]
}

export interface WeighIn {
  id: string
  date: string
  at: number
  kg: number
  source: 'manual' | 'health'
}

export interface Measurement {
  id: string
  date: string
  waist?: number
  chest?: number
  hips?: number
  arm?: number
  thigh?: number
}

export interface HealthDay {
  date: string
  steps?: number
  activeKcal?: number
  /** When active energy was read, if that was partway through the day. */
  energyAt?: number
  restingHr?: number
  hrv?: number
  sleepH?: number
}

export interface HealthWorkout {
  id: string
  start: number
  end: number
  type: string
  kcal?: number
  metres?: number
}

export interface Profile {
  name: string
  sex: 'male' | 'female'
  birthYear: number
  heightCm: number
  goal: Goal
  level: Level
  daysPerWeek: number
  sessionMin: number
  kit: Kit
  activity: 1 | 2 | 3 | 4
  goalKg: number | null
}

export interface Targets extends Macros {
  /** Custom targets stay put; automatic ones follow the profile and weight. */
  custom: boolean
}

/** A weekly check-in. Its id is the Monday it belongs to. */
export interface CheckIn {
  id: string
  at: number
  mood: 1 | 2 | 3 | 4
  went: string
  aim: string
  /** Workouts done the week before, and how many the plan asked for. */
  workouts: number
  planned: number | null
  classes: string[]
  /** Weight change over the week before in kg, only when the person chose to share it. */
  change: number | null
  /** The group it was posted to. Empty until the post has gone through. */
  postedTo: string | null
}

export interface GymClass {
  id: string
  name: string
  /** The first one, when it repeats every week. */
  start: number
  mins: number
  weekly: boolean
  source: 'manual' | 'calendar'
}

export interface MusicLink {
  id: string
  name: string
  url: string
}

export interface Settings {
  unit: Unit
  theme: 'system' | 'dark' | 'light'
  restSec: number
  autoRest: boolean
  sound: boolean
  barKg: number
  waterMl: number
  healthConnected: boolean
  healthSyncedAt: number | null
  lastBackupAt: number | null
  /** The day the backup reminder was put off. It comes back the next day. */
  backupSkipped: string | null
  /** Units added by hand, by food. */
  units?: Record<string, Serving[]>
}

export interface State {
  profile: Profile | null
  settings: Settings
  targets: Targets | null
  active: Workout | null
  rest: { endsAt: number; total: number } | null
  workouts: Workout[]
  routines: Routine[]
  customExercises: Exercise[]
  foods: Food[]
  foodLog: FoodEntry[]
  savedMeals: SavedMeal[]
  water: Record<string, number>
  weighIns: WeighIn[]
  measurements: Measurement[]
  healthDays: HealthDay[]
  healthWorkouts: HealthWorkout[]
  music: MusicLink[]
  checkIns: CheckIn[]
  classes: GymClass[]
  group: { id: string; name: string; joined: string } | null
}
