export interface ServingUnit {
  id: string
  unit_label: string
  grams_equivalent: number
}

export interface FoodItem {
  id: string
  name: string
  name_malayalam?: string
  category: string
  calories_per_100g: number
  protein_per_100g: number
  carbs_per_100g: number
  fat_per_100g: number
  fiber_per_100g: number
  is_kerala_item: boolean
  serving_units: ServingUnit[]
}

export interface MealLogItem {
  id: string
  food_id: string
  food_item: FoodItem
  serving_unit_id: string
  serving_unit: ServingUnit
  quantity: number
  calories_total: number
  protein_total: number
  carbs_total: number
  fat_total: number
}

export interface MealLog {
  id: string
  user_id: string
  logged_date: string
  meal_type: string
  items: MealLogItem[]
}

export interface Exercise {
  id: string
  title: string
  type: string
  body_part: string
  equipment: string
  level: string
}

export interface WorkoutSet {
  id?: string
  exercise_id: string
  exercise?: Exercise
  set_number: number
  weight_kg: number
  reps: number
}

export interface WorkoutSession {
  id: string
  user_id: string
  title: string
  notes?: string
  started_at: string
  ended_at?: string
  sets: WorkoutSet[]
}

export interface WeightEntry {
  id: string
  user_id: string
  weight_kg: number
  logged_date: string
  note?: string
}

export interface User {
  id: string
  email: string
  name: string
}

export interface WorkoutTemplate {
  id: string
  title: string
  exercises: {
    id: string
    title: string
    sets: Partial<WorkoutSet>[]
  }[]
  tags: string[]
}
