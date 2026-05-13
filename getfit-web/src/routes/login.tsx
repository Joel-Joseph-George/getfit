import { createFileRoute } from '@tanstack/react-router'
import { LoginForm } from '@/components/app/login-form'

export const Route = createFileRoute('/login')({
  component: () => (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 p-4">
      <div className="absolute inset-0 bg-grid-white/[0.05] bg-[size:20px_20px]" />
      <LoginForm />
    </div>
  ),
})
