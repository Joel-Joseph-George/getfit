import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { useAuthStore } from '@/store/authStore'
import { 
  ArrowRight,
  Flame,
  Activity,
  Package,
  Utensils,
  Dumbbell,
  Clock,
  BarChart2,
  PersonStanding,
  ChevronRight
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  PieChart,
  Pie,
  Cell
} from 'recharts'
import apiClient from '@/api/client'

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

interface UserStats {
  current_weight_kg: number | null
  workout_count_this_week: number
  calories_today: number
  protein_today: number
  carbs_today: number
  fat_today: number
  streak_days: number
}

function useUserStats() {
  const [stats, setStats] = useState<UserStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiClient.get('/users/me/stats')
      .then(r => setStats(r.data))
      .catch(() => setStats(null))
      .finally(() => setLoading(false))
  }, [])

  return { stats, loading }
}

function Dashboard() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { stats } = useUserStats()

  const firstName = user?.name?.split(' ')[0] ?? 'there'
  const goalCalories = user?.goal_calories ?? 2000
  const goalProtein = user?.goal_protein_g ?? 0

  const caloriesToday = stats?.calories_today ?? 0
  const caloriePercent = goalCalories > 0 ? Math.min(100, Math.round((caloriesToday / goalCalories) * 100)) : 0
  const proteinToday = stats?.protein_today ?? 0
  const carbsToday = stats?.carbs_today ?? 0
  const fatToday = stats?.fat_today ?? 0
  const currentWeight = stats?.current_weight_kg
  const workoutsThisWeek = stats?.workout_count_this_week ?? 0
  const streakDays = stats?.streak_days ?? 0

  // Sparkline placeholders — replaced by real trend data in Phase 2c
  const sparklineDataWeight = currentWeight
    ? [{ value: currentWeight }]
    : [{ value: 0 }]
  const sparklineDataWorkouts = [{ value: workoutsThisWeek }]
  const sparklineDataCalories = [{ value: caloriesToday }]

  return (
    <DashboardLayout>
      <div className="space-y-8 animate-in fade-in duration-700">
        
        {/* HERO SECTION */}
        <section className="relative overflow-visible rounded-2xl bg-[#121212] border border-white/5 shadow-2xl flex flex-col md:flex-row min-h-[300px] mt-4">
          <div className="relative z-10 flex-1 p-8 md:p-12 flex flex-col justify-center bg-gradient-to-r from-[#121212] via-[#121212] to-transparent rounded-2xl">
            <p className="text-xl text-white font-medium mb-2">Welcome back,</p>
            <h1 className="text-5xl md:text-6xl font-extrabold tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-[#FF6B00] to-[#ffaa00] drop-shadow-[0_0_15px_rgba(255,107,0,0.4)] mb-4">
              {firstName}! 🔥
            </h1>
            <p className="text-zinc-400 text-lg font-medium max-w-lg mb-8">
              Discipline today, results tomorrow.<br/>
              {streakDays > 0
                ? `You're on a ${streakDays}-day streak, keep it up!`
                : 'Start logging today to build your streak!'}
            </p>
            <div>
              <button 
                onClick={() => navigate({ to: '/workouts' })}
                className="group flex items-center gap-4 rounded-full bg-gradient-to-r from-[#FF6B00] to-[#e66000] text-white font-bold pl-8 pr-2 py-2 text-lg shadow-[0_0_20px_rgba(255,107,0,0.4)] hover:shadow-[0_0_30px_rgba(255,107,0,0.6)] transition-all border-0"
              >
                Start Workout 
                <div className="bg-[#cc5500] rounded-full p-2 group-hover:bg-white group-hover:text-[#FF6B00] transition-colors">
                  <ArrowRight className="h-5 w-5" />
                </div>
              </button>
            </div>
          </div>
          {/* Background Image Placeholder on Right */}
          <div className="absolute -top-12 -right-4 h-[120%] w-auto z-20 pointer-events-none hidden md:block">
            <img 
              src="/character.png" 
              alt="Character" 
              className="h-full w-auto object-contain drop-shadow-[0_0_25px_rgba(255,107,0,0.3)]"
            />
          </div>
        </section>

        {/* METRIC CARDS ROW */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <SparklineCard 
            title="Current Weight" 
            value={currentWeight ? `${currentWeight} kg` : '— kg'}
            trend={currentWeight ? 'From your latest log' : 'No weight logged yet'}
            icon={Package}
            data={sparklineDataWeight}
            trendColor="text-green-500"
          />
          <SparklineCard 
            title="Workouts This Week" 
            value={`${workoutsThisWeek} session${workoutsThisWeek !== 1 ? 's' : ''}`}
            trend={workoutsThisWeek > 0 ? 'Great work!' : 'Log your first session'}
            icon={Activity}
            data={sparklineDataWorkouts}
            trendColor="text-green-500"
          />
          <SparklineCard 
            title="Calories Today" 
            value={`${caloriesToday} kcal`}
            trend={goalCalories > 0 ? `Goal: ${goalCalories} kcal` : 'Set a calorie goal'}
            icon={Flame}
            data={sparklineDataCalories}
            trendColor="text-[#FF6B00]"
          />
        </div>

        {/* PROGRESS SECTION */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Today's Progress */}
          <Card className="rounded-2xl border-white/5 bg-[#121212] shadow-xl overflow-hidden">
            <CardContent className="p-8 flex flex-col md:flex-row items-center gap-10">
              <div className="absolute top-6 left-6 flex items-center gap-2">
                <Flame className="h-5 w-5 text-[#FF6B00] drop-shadow-[0_0_8px_rgba(255,107,0,0.8)]" /> 
                <h2 className="text-lg font-bold text-white">Today's Progress</h2>
              </div>
              
              {/* Circular Gauge SVG */}
              <div className="relative h-48 w-48 flex-shrink-0 mt-8 md:mt-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: 'Progress', value: caloriePercent, color: '#FF6B00' },
                        { name: 'Remaining', value: Math.max(0, 100 - caloriePercent), color: '#27272a' }
                      ]}
                      startAngle={225}
                      endAngle={-45}
                      innerRadius={70}
                      outerRadius={90}
                      dataKey="value"
                      stroke="none"
                      cornerRadius={40}
                    >
                      <Cell fill="#FF6B00" className="drop-shadow-[0_0_12px_rgba(255,107,0,0.8)]" />
                      <Cell fill="#27272a" />
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
                  <span className="text-5xl font-extrabold text-white">{caloriePercent}%</span>
                  <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold mt-1">DAILY GOAL</span>
                </div>
              </div>
              
              <div className="flex-1 w-full space-y-8 mt-6 md:mt-8">
                <MiniBar
                  label="WORKOUTS"
                  value={`${workoutsThisWeek} SESSION${workoutsThisWeek !== 1 ? 'S' : ''} THIS WEEK`}
                  percentage={Math.min(100, workoutsThisWeek * 25)}
                />
                <MiniBar
                  label="CALORIES"
                  value={`${caloriesToday} / ${goalCalories} KCAL`}
                  percentage={caloriePercent}
                />
                <MiniBar
                  label="PROTEIN"
                  value={`${Math.round(proteinToday)}g / ${goalProtein > 0 ? `${Math.round(goalProtein)}g` : '—'}`}
                  percentage={goalProtein > 0 ? Math.min(100, Math.round((proteinToday / goalProtein) * 100)) : 0}
                />
              </div>
            </CardContent>
          </Card>

          {/* Right: Calories Intake Donut */}
          <Card className="rounded-2xl border-white/5 bg-[#121212] shadow-xl overflow-hidden relative">
            <div className="absolute top-6 left-6 flex items-center gap-2">
              <Utensils className="h-5 w-5 text-[#FF6B00] drop-shadow-[0_0_8px_rgba(255,107,0,0.8)]" /> 
              <h2 className="text-lg font-bold text-white">Calories Intake</h2>
            </div>
            <div className="absolute top-4 right-6">
              <button onClick={() => navigate({ to: '/nutrition' })} className="px-4 py-1.5 rounded-full bg-[#1a1a1a] text-zinc-300 text-xs font-bold hover:bg-white/10 transition-colors">
                Details &gt;
              </button>
            </div>
            
            <CardContent className="p-8 mt-10 flex flex-col sm:flex-row items-center gap-16">
              <div className="relative w-[120px] h-[120px] flex-shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: 'Calories', value: caloriesToday, color: '#FF6B00' },
                        { name: 'Remaining', value: Math.max(0, goalCalories - caloriesToday), color: '#1a1a1a' }
                      ]}
                      innerRadius={45}
                      outerRadius={60}
                      dataKey="value"
                      stroke="none"
                    >
                      <Cell fill="#FF6B00" className="drop-shadow-[0_0_12px_rgba(255,107,0,0.8)]" />
                      <Cell fill="#1a1a1a" />
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center mt-1">
                  <span className="text-xl font-extrabold text-white">{caloriesToday} <span className="text-xs text-zinc-500">kcal</span></span>
                </div>
              </div>

              <div className="flex-1 w-full flex flex-col justify-center gap-6">
                <LegendRow label="PROTEIN" value={`${Math.round(proteinToday)}g`} dotColor="#FF6B00" />
                <LegendRow label="CARBS" value={`${Math.round(carbsToday)}g`} dotColor="#FF6B00" />
                <LegendRow label="FATS" value={`${Math.round(fatToday)}g`} dotColor="#cc5500" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* BOTTOM SECTION */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Recommended Workout */}
          <Card className="rounded-2xl border-white/5 bg-[#121212] shadow-xl overflow-hidden group flex flex-col justify-between relative">
             <div className="absolute inset-0 bg-gradient-to-r from-[#FF6B00]/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
             <CardContent className="p-6 h-full flex flex-col relative z-10">
                <div className="flex items-center gap-2 mb-4">
                  <Dumbbell className="h-5 w-5 text-[#FF6B00]" />
                  <h3 className="text-sm font-bold text-zinc-400">Recommended Workout</h3>
                </div>
                <h2 className="text-3xl font-extrabold text-white mb-4">Push-Pull-Legs</h2>
                <div className="flex items-center gap-3 mb-8">
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1a1a1a] text-xs font-bold text-zinc-300 border border-white/5">
                    <Clock className="h-3.5 w-3.5 text-[#FF6B00]" /> 45 min
                  </span>
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1a1a1a] text-xs font-bold text-zinc-300 border border-white/5">
                    <BarChart2 className="h-3.5 w-3.5 text-[#FF6B00]" /> Hypertrophy
                  </span>
                </div>
                <button 
                  onClick={() => navigate({ to: '/workouts' })}
                  className="mt-auto w-max rounded-full bg-gradient-to-r from-[#FF6B00] to-[#e66000] hover:from-[#ff8c33] hover:to-[#ff6b00] text-white font-bold px-6 py-2 shadow-[0_0_15px_rgba(255,107,0,0.5)] transition-all flex items-center gap-2"
                >
                  Start Now <ChevronRight className="h-4 w-4" />
                </button>
             </CardContent>
          </Card>

          {/* Right: Focus Areas */}
          <Card className="rounded-2xl border-white/5 bg-[#121212] shadow-xl">
             <CardContent className="p-6 h-full flex flex-col">
                <div className="flex justify-between items-center mb-4">
                  <h2 className="text-lg font-bold text-white">Focus Areas</h2>
                  <button className="text-[#FF6B00] text-sm font-bold hover:underline">Edit</button>
                </div>
                <div className="grid grid-cols-1 gap-4 flex-1 items-center">
                  <FocusBar label="Chest" percentage={80} color="bg-[#FF6B00]" icon={PersonStanding} glow />
                  <FocusBar label="Arms" percentage={60} color="bg-[#FF6B00]" icon={Dumbbell} glow />
                  <FocusBar label="Legs" percentage={70} color="bg-[#FF6B00]" icon={PersonStanding} glow />
                  <FocusBar label="Cardio" percentage={50} color="bg-[#FF6B00]" icon={Flame} glow />
                </div>
             </CardContent>
          </Card>
        </div>

      </div>
    </DashboardLayout>
  )
}

// Subcomponents

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function SparklineCard({ title, value, trend, icon: Icon, data, trendColor }: any) {
  const chartId = title.replace(/\s+/g, '-')
  return (
    <Card className="rounded-2xl border-white/5 bg-[#121212] shadow-lg overflow-hidden relative group">
      <CardContent className="p-6">
        <div className="flex flex-row items-center gap-4 mb-6">
          <div className="h-14 w-14 rounded-xl bg-[#FF6B00]/10 flex items-center justify-center shadow-[inset_0_0_15px_rgba(255,107,0,0.2)] border border-[#FF6B00]/20 flex-shrink-0">
            <Icon className="h-7 w-7 text-[#FF6B00] drop-shadow-[0_0_8px_rgba(255,107,0,0.8)]" />
          </div>
          <div className="flex flex-col">
            <h3 className="text-sm font-semibold text-zinc-400 mb-1">{title}</h3>
            <span className="text-3xl font-extrabold text-white tracking-tight">{value}</span>
          </div>
        </div>
        
        <div className="h-16 w-full mt-4 -mx-2">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <defs>
                <linearGradient id={`color-${chartId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#FF6B00" stopOpacity={0.4}/>
                  <stop offset="95%" stopColor="#FF6B00" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <Area 
                type="monotone" 
                dataKey="value" 
                stroke="#FF6B00" 
                fill={`url(#color-${chartId})`}
                strokeWidth={2} 
                className="drop-shadow-[0_4px_8px_rgba(255,107,0,0.5)]"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        
        <p className={`text-xs mt-4 font-bold ${trendColor}`}>
          {trend}
        </p>
      </CardContent>
    </Card>
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function MiniBar({ label, value, percentage }: any) {
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-xs font-black uppercase tracking-widest">
        <span className="text-zinc-500">{label}</span>
        <span className="text-white">{value}</span>
      </div>
      <div className="h-1.5 w-full bg-[#1a1a1a] rounded-full overflow-hidden">
        <div 
          className="h-full bg-[#FF6B00] rounded-full shadow-[0_0_10px_rgba(255,107,0,0.8)]" 
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function LegendRow({ label, value, dotColor }: any) {
  return (
    <div className="flex items-center justify-between w-full">
      <div className="flex items-center gap-3">
        <div className="h-3 w-3 rounded-full shadow-[0_0_8px_rgba(255,107,0,0.6)]" style={{ backgroundColor: dotColor }} />
        <span className="text-sm font-bold text-zinc-400 tracking-wider">{label}</span>
      </div>
      <span className="text-lg font-extrabold text-white ml-auto">{value}</span>
    </div>
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function FocusBar({ label, percentage, color, icon: Icon, glow }: any) {
  return (
    <div className="space-y-1.5 p-3 rounded-xl bg-white/5 border border-white/5">
      <div className="flex justify-between text-xs font-bold uppercase tracking-wider">
        <span className="text-zinc-400 flex items-center gap-2">
          {Icon && <Icon className="h-4 w-4" />} {label}
        </span>
        <span className="text-white">{percentage}%</span>
      </div>
      <div className="h-2 w-full bg-[#1a1a1a] rounded-full overflow-hidden">
        <div 
          className={`h-full ${color} rounded-full ${glow ? 'shadow-[0_0_8px_rgba(255,107,0,0.8)]' : ''}`} 
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  )
}

