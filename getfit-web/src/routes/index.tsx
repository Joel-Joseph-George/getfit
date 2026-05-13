import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useAuthStore } from '@/store/authStore'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { LogOut, User, Activity, Utensils, Scale } from 'lucide-react'

export const Route = createFileRoute('/')({
  beforeLoad: () => {
    const token = localStorage.getItem('token')
    if (!token) {
      throw redirect({
        to: '/login',
      })
    }
  },
  component: Dashboard,
})

function Dashboard() {
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate({ to: '/login' })
  }

  return (
    <div className="min-h-screen bg-muted/50 flex flex-col">
      {/* Header */}
      <header className="border-b bg-white px-4 py-3 flex justify-between items-center sticky top-0 z-10">
        <h1 className="text-xl font-bold text-primary tracking-tight">GetFit</h1>
        <div className="flex items-center gap-4">
          <span className="text-sm font-medium text-muted-foreground hidden sm:inline">
            Hi, {user?.name}
          </span>
          <Button variant="ghost" size="icon" onClick={handleLogout}>
            <LogOut className="h-5 w-5" />
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-6 max-w-7xl mx-auto w-full space-y-6">
        <section className="space-y-2">
          <h2 className="text-2xl font-bold tracking-tight">Welcome back!</h2>
          <p className="text-muted-foreground">Here's an overview of your fitness journey.</p>
        </section>

        {/* Quick Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Weight</CardTitle>
              <Scale className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">-- kg</div>
              <p className="text-xs text-muted-foreground">Last updated: Never</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Workouts</CardTitle>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">0 sessions</div>
              <p className="text-xs text-muted-foreground">This week</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Nutrition</CardTitle>
              <Utensils className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">0 kcal</div>
              <p className="text-xs text-muted-foreground">Today's total</p>
            </CardContent>
          </Card>
        </div>

        {/* Placeholder for real features */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="col-span-1">
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>Your latest workout and food logs.</CardDescription>
            </CardHeader>
            <CardContent className="h-[200px] flex items-center justify-center border-t">
              <p className="text-muted-foreground italic">No recent activity found.</p>
            </CardContent>
          </Card>
          
          <Card className="col-span-1">
            <CardHeader>
              <CardTitle>User Profile</CardTitle>
              <CardDescription>Manage your account settings.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                  <User className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <div className="font-semibold">{user?.name}</div>
                  <div className="text-sm text-muted-foreground">{user?.email}</div>
                </div>
              </div>
              <Button variant="outline" className="w-full">Edit Profile</Button>
            </CardContent>
          </Card>
        </div>
      </main>

      {/* Navigation Footer (PWA Style) */}
      <nav className="sm:hidden border-t bg-white px-4 py-2 flex justify-around items-center sticky bottom-0">
        <Button variant="ghost" size="icon" className="flex flex-col h-12 w-12 gap-1">
          <Activity className="h-5 w-5" />
          <span className="text-[10px]">Workouts</span>
        </Button>
        <Button variant="ghost" size="icon" className="flex flex-col h-12 w-12 gap-1 text-primary">
          <Activity className="h-6 w-6" />
          <span className="text-[10px]">Home</span>
        </Button>
        <Button variant="ghost" size="icon" className="flex flex-col h-12 w-12 gap-1">
          <Utensils className="h-5 w-5" />
          <span className="text-[10px]">Food</span>
        </Button>
      </nav>
    </div>
  )
}
