import { create } from "zustand"
import { persist } from "zustand/middleware"

export interface User {
  id: string
  name: string
  email: string
  height_cm: number | null
  goal_weight_kg: number | null
  goal_type: "weight_loss" | "muscle_gain" | "maintenance" | null
  goal_calories: number | null
  goal_protein_g: number | null
  date_of_birth: string | null
  is_active: boolean
}

interface AuthState {
  user: User | null
  token: string | null
  profileComplete: boolean
  login: (user: User, token: string) => void
  setUser: (user: User) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      get profileComplete() {
        const u = get().user
        return !!(u?.height_cm && u?.goal_type)
      },
      login: (user, token) => {
        localStorage.setItem("token", token)
        set({ user, token })
      },
      setUser: (user) => {
        set({ user })
      },
      logout: () => {
        localStorage.removeItem("token")
        set({ user: null, token: null })
      },
    }),
    {
      name: "auth-storage",
    }
  )
)
