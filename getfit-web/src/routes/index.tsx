import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useState, useEffect, useCallback } from 'react'
import { useAuthStore } from '@/store/authStore'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { 
  Scale, 
  Activity, 
  Utensils, 
  ChevronRight, 
  Flame,
  Plus
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  PieChart,
  Pie,
  Cell
} from 'recharts'
import { LogWeightModal } from '@/components/app/LogWeightModal'
import { LogMealModal } from '@/components/app/LogMealModal'
import { LogWorkoutModal } from '@/components/app/LogWorkoutModal'
import { getWeights, getWorkouts, getNutritionLogs } from '@/api/fitness'
import { MealLog, WorkoutSession, WeightEntry } from '@/api/types'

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
  const { user } = useAuthStore()
  const navigate = useNavigate()
  
  const [weights, setWeights] = useState<WeightEntry[]>([])
  const [workouts, setWorkouts] = useState<WorkoutSession[]>([])
  const [nutrition, setNutrition] = useState<MealLog[]>([])
  const [loading, setLoading] = useState(true)

  const fetchDashboardData = useCallback(async () => {
    setLoading(true)
    try {
      const [w, wk, n] = await Promise.all([
        getWeights(),
        getWorkouts(),
        getNutritionLogs()
      ])
      setWeights(w)
      setWorkouts(wk)
      setNutrition(n)
    } catch (err) {
      console.error("Failed to fetch dashboard data", err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchDashboardData()
  }, [fetchDashboardData])

  // Process data for charts
  const weightChartData = weights.slice(-7).map(w => ({
    day: new Date(w.logged_date).toLocaleDateString('en-US', { weekday: 'short' }),
    weight: w.weight_kg
  }))

  const latestWeight = weights.length > 0 ? weights[weights.length - 1].weight_kg : 0
  const workoutCount = workouts.length
  
  // Simple calorie calculation for today
  const today = new Date().toISOString().split('T')[0]
  const todaysLogs = nutrition.filter(n => n.logged_date === today)
  const totalCalories = todaysLogs.reduce((acc, log) => {
    return acc + log.items.reduce((itemAcc: number, item) => {
      return itemAcc + (item.calories_total || 0)
    }, 0)
  }, 0)

  const macroData = [
    { name: 'Protein', value: todaysLogs.reduce((a, l) => a + l.items.reduce((ia, i) => ia + (i.protein_total || 0), 0), 0), color: '#ff6600' },
    { name: 'Carbs', value: todaysLogs.reduce((a, l) => a + l.items.reduce((ia, i) => ia + (i.carbs_total || 0), 0), 0), color: '#ffcc00' },
    { name: 'Fats', value: todaysLogs.reduce((a, l) => a + l.items.reduce((ia, i) => ia + (i.fat_total || 0), 0), 0), color: '#666666' },
  ]

  if (loading && weights.length === 0) {
     return <DashboardLayout><div className="flex items-center justify-center h-[60vh] text-primary animate-pulse font-black uppercase tracking-widest">Loading Dashboard...</div></DashboardLayout>
  }

  return (
    <DashboardLayout>
      <div className="space-y-10">
        {/* Welcome Header */}
        <section className="relative overflow-hidden rounded-3xl bg-card/40 p-8 md:p-10 border border-white/5 shadow-2xl">
          <div className="relative z-10 space-y-4 max-w-md">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight">
              Welcome back, <br />
              <span className="text-primary italic">{user?.name}!</span> 🔥
            </h2>
            <p className="text-muted-foreground text-lg">
              {workoutCount > 0 
                ? `You've crushed ${workoutCount} workouts so far! Keep it up.`
                : "Ready to start your first workout of the week?"}
            </p>
            <LogWorkoutModal onSuccess={fetchDashboardData} />
          </div>
          {/* Decorative glow */}
          <div className="absolute top-1/2 -right-20 -translate-y-1/2 h-64 w-64 bg-primary/20 blur-[100px] rounded-full" />
        </section>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <StatCard 
            title="Weight" 
            value={latestWeight || '--'} 
            unit="kg" 
            trend={weights.length > 1 ? "Tracking progress" : "Start logging weight"} 
            icon={Scale}
            data={weightChartData.length > 1 ? weightChartData : null}
          >
            <LogWeightModal onSuccess={fetchDashboardData} trigger={
              <button className="h-8 w-8 rounded-lg bg-white/5 flex items-center justify-center hover:bg-primary/20 transition-colors group">
                <Scale className="h-4 w-4 text-primary group-hover:scale-110 transition-transform" />
              </button>
            } />
          </StatCard>
          <StatCard 
            title="Workouts" 
            value={workoutCount} 
            unit="sessions" 
            trend="This month" 
            icon={Activity}
          />
          <StatCard 
            title="Calories" 
            value={Math.round(totalCalories)} 
            unit="kcal" 
            trend="Today" 
            icon={Utensils}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          {/* Progress Section */}
          <Card className="rounded-3xl border-white/5 bg-card/20 backdrop-blur-xl shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xl font-bold">Today's Progress</CardTitle>
              <Button variant="ghost" size="sm" className="text-primary hover:text-primary/80" onClick={() => navigate({ to: '/weight' })}>
                View All <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </CardHeader>
            <CardContent className="flex flex-col md:flex-row items-center gap-10 py-6">
              <div className="relative h-48 w-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[{ value: Math.min((totalCalories / 2400) * 100, 100) }, { value: Math.max(100 - (totalCalories / 2400) * 100, 0) }]}
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                      stroke="none"
                    >
                      <Cell fill="#ff6600" />
                      <Cell fill="rgba(255,255,255,0.05)" />
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-bold">{Math.round(Math.min((totalCalories / 2400) * 100, 100))}%</span>
                  <span className="text-[10px] text-muted-foreground uppercase tracking-widest">Goal</span>
                </div>
              </div>
              
              <div className="flex-1 w-full space-y-6">
                <ProgressBar label="Workouts" value={workoutCount} max={5} unit="sessions" color="bg-primary" />
                <ProgressBar label="Calories" value={Math.round(totalCalories)} max={2400} unit="kcal" color="bg-orange-500" />
                <ProgressBar label="Steps" value={6842} max={10000} unit="steps" color="bg-yellow-500" />
              </div>
            </CardContent>
          </Card>

          {/* Macros Chart */}
          <Card className="rounded-3xl border-white/5 bg-card/20 backdrop-blur-xl shadow-xl">
            <CardHeader>
              <CardTitle className="text-xl font-bold">Calories Intake</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col md:flex-row items-center gap-10">
              <div className="relative h-48 w-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={macroData}
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={8}
                      dataKey="value"
                      stroke="none"
                    >
                      {macroData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold">{Math.round(totalCalories)}</span>
                  <span className="text-xs text-muted-foreground italic">of 2,400 kcal</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 flex-1">
                {macroData.map(macro => (
                  <div key={macro.name} className="p-4 rounded-2xl bg-white/5 border border-white/5">
                    <div className="flex items-center gap-2 mb-1">
                      <div className="h-2 w-2 rounded-full" style={{ backgroundColor: macro.color }} />
                      <span className="text-xs text-muted-foreground uppercase font-bold">{macro.name}</span>
                    </div>
                    <div className="text-xl font-bold">{Math.round(macro.value)}g</div>
                  </div>
                ))}
                <LogMealModal onSuccess={fetchDashboardData} trigger={
                  <button className="p-4 rounded-2xl bg-primary/10 border border-primary/20 flex flex-col items-center justify-center group hover:bg-primary/20 transition-all">
                    <Plus className="h-6 w-6 text-primary mb-1 group-hover:scale-125 transition-transform" />
                    <span className="text-[10px] font-bold text-primary uppercase">Add Log</span>
                  </button>
                } />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  )
}

interface StatCardProps {
  title: string
  value: string | number
  unit: string
  trend: string
  icon: React.ElementType
  data?: unknown[] | null
  children?: React.ReactNode
}

function StatCard({ title, value, unit, trend, icon: Icon, data, children }: StatCardProps) {
  return (
    <Card className="rounded-3xl border-white/5 bg-card/20 backdrop-blur-xl shadow-lg hover:bg-card/30 transition-all">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-widest">{title}</CardTitle>
        {children || (
          <div className="h-8 w-8 rounded-lg bg-white/5 flex items-center justify-center">
            <Icon className="h-4 w-4 text-primary" />
          </div>
        )}
      </CardHeader>
      <CardContent>
        <div className="flex items-baseline gap-1">
          <span className="text-3xl font-bold tracking-tight">{value}</span>
          <span className="text-sm text-muted-foreground font-medium">{unit}</span>
        </div>
        
        {data ? (
          <div className="h-10 w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <AreaChart data={data as any[]}>
                <defs>
                  <linearGradient id="colorWeight" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ff6600" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#ff6600" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="weight" stroke="#ff6600" fillOpacity={1} fill="url(#colorWeight)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-2 w-full mt-8 bg-white/5 rounded-full overflow-hidden">
            <div className="h-full bg-primary/20 w-1/2" />
          </div>
        )}
        
        <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1 font-medium">
          <Flame className="h-3 w-3 text-primary" /> {trend}
        </p>
      </CardContent>
    </Card>
  )
}

interface ProgressBarProps {
  label: string
  value: number
  max: number
  unit: string
  color: string
}

function ProgressBar({ label, value, max, unit, color }: ProgressBarProps) {
  const percentage = Math.min((value / max) * 100, 100)
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-xs font-bold uppercase tracking-wider">
        <span className="text-muted-foreground">{label}</span>
        <span>{value} <span className="text-muted-foreground">/ {max} {unit}</span></span>
      </div>
      <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
        <div 
          className={`h-full ${color} transition-all duration-1000 ease-out orange-glow`} 
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  )
}
