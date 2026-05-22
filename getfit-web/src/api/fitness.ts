import apiClient from "./client"
import type { MealLog, WorkoutSession, FoodItem, Exercise } from "./types"

export async function getWeights() {
  const response = await apiClient.get("/weight/")
  return response.data
}

export async function getWorkouts(): Promise<WorkoutSession[]> {
  const response = await apiClient.get("/workouts/")
  return response.data
}

export async function getNutritionLogs(date?: string): Promise<MealLog[]> {
  const targetDate = date || new Date().toISOString().split('T')[0]
  const response = await apiClient.get(`/nutrition/logs?date=${targetDate}`)
  return response.data
}

export async function getFoods(search = ""): Promise<FoodItem[]> {
  const response = await apiClient.get(`/foods/?search=${search}`)
  return response.data
}

export async function getExercises(search = ""): Promise<Exercise[]> {
  const response = await apiClient.get(`/exercises/?search=${search}`)
  return response.data
}
