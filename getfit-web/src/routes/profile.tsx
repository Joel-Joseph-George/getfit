import { createFileRoute } from '@tanstack/react-router'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { useAuthStore } from '@/store/authStore'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { User, Mail, Settings, Shield, Bell } from 'lucide-react'

export const Route = createFileRoute('/profile')({
  component: ProfilePage,
})

function ProfilePage() {
  const { user } = useAuthStore()

  const goalWeight = user?.goal_weight_kg != null ? `${user.goal_weight_kg} kg` : '—'
  const goalCalories = user?.goal_calories != null ? `${user.goal_calories.toLocaleString()} kcal` : '—'
  const goalType = user?.goal_type
    ? { weight_loss: 'Weight Loss', muscle_gain: 'Muscle Gain', maintenance: 'Maintenance' }[user.goal_type]
    : '—'

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto space-y-10">
        <header className="flex flex-col items-center text-center space-y-4">
          <Avatar className="h-32 w-32 border-4 border-primary/20 shadow-2xl">
            <AvatarFallback className="text-4xl bg-primary/10 text-primary">{user?.name?.[0]?.toUpperCase()}</AvatarFallback>
          </Avatar>
          <div>
            <h1 className="text-4xl font-black tracking-tight">{user?.name ?? '—'}</h1>
            <p className="text-muted-foreground flex items-center justify-center gap-2">
              <Mail className="h-4 w-4" /> {user?.email ?? '—'}
            </p>
          </div>
          <Button variant="outline" className="rounded-full px-8">Edit Profile</Button>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <ProfileMenuCard icon={Settings} title="Preferences" description="App theme and language" />
          <ProfileMenuCard icon={Shield} title="Security" description="Password and privacy" />
          <ProfileMenuCard icon={Bell} title="Notifications" description="Daily reminders and alerts" />
          <ProfileMenuCard icon={User} title="Personal Data" description="Weight, height, and goals" />
        </div>

        <Card className="rounded-3xl border-white/5 bg-card/20 p-6">
          <CardHeader>
            <CardTitle className="text-xl font-bold">Your Goals</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Goal Type</span>
              <span className="font-bold text-lg">{goalType}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Target Weight</span>
              <span className="font-bold text-lg">{goalWeight}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Daily Calories</span>
              <span className="font-bold text-lg">{goalCalories}</span>
            </div>
            {user?.height_cm && (
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Height</span>
                <span className="font-bold text-lg">{user.height_cm} cm</span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  )
}

interface ProfileMenuCardProps {
  icon: React.ElementType
  title: string
  description: string
}

function ProfileMenuCard({ icon: Icon, title, description }: ProfileMenuCardProps) {
  return (
    <Card className="rounded-2xl border-white/5 bg-card/10 hover:bg-white/5 transition-all cursor-pointer group p-6 flex items-center gap-6">
      <div className="h-12 w-12 rounded-xl bg-white/5 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
        <Icon className="h-6 w-6 text-primary" />
      </div>
      <div>
        <h3 className="font-bold text-lg">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </Card>
  )
}
