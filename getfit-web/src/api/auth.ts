import apiClient from "./client"

export async function login(email: string, password: string) {
  const formData = new FormData()
  formData.append("username", email)
  formData.append("password", password)

  const response = await apiClient.post("/auth/token", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  })
  return response.data
}

export async function register(name: string, email: string, password: string) {
  const response = await apiClient.post("/auth/register", {
    name,
    email,
    password,
  })
  return response.data
}

export async function getMe() {
  const response = await apiClient.get("/users/me")
  return response.data
}
