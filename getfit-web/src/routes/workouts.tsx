import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useCallback } from 'react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Search, Dumbbell, Play, ChevronRight, Plus, History, Activity, TrendingUp, Trash2 } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import apiClient from '@/api/client'
import { AddCustomExerciseModal } from '@/components/app/AddCustomExerciseModal'
import { LogWorkoutModal } from '@/components/app/LogWorkoutModal'
import { getWorkouts } from '@/api/fitness'
import { useToast } from '@/hooks/use-toast'
import type { Exercise, WorkoutSession } from '@/api/types'

export const Route = createFileRoute('/workouts')({
  component: WorkoutsPage,
})

function WorkoutsPage() {
  const [search, setSearch] = useState('')
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(false)
  const [history, setHistory] = useState<WorkoutSession[]>([])
  const [activeTab, setActiveTab] = useState('library') // 'library' or 'history'
  const { toast } = useToast()

  const fetchExercises = useCallback(async () => {
    setLoading(true)
    try {
      const resp = await apiClient.get(`/exercises/?search=${search}&limit=12`)
      setExercises(resp.data)
    } catch (err) {
      console.error("Failed to fetch exercises", err)
    } finally {
      setLoading(false)
    }
  }, [search])

  const fetchHistory = useCallback(async () => {
    try {
      const data = await getWorkouts()
      setHistory(data)
    } catch (err) {
      console.error("Failed to fetch history", err)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchHistory()
  }, [fetchHistory])

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchExercises()
    }, 500)
    return () => clearTimeout(timer)
  }, [fetchExercises])

  const handleDeleteWorkout = async (sessionId: string) => {
    try {
      await apiClient.delete(`/workouts/${sessionId}`)
      toast({ title: "Workout Deleted", description: "Session removed from history." })
      fetchHistory()
    } catch (err) {
      toast({ title: "Error", description: "Failed to delete workout session.", variant: "destructive" })
      console.error(err)
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-12">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-8">
          <div className="space-y-1">
            <h1 className="text-5xl font-black tracking-tighter text-white uppercase">Workouts</h1>
            <p className="text-muted-foreground text-lg italic font-medium">Build your legacy, set by set.</p>
          </div>
          <div className="flex items-center gap-4 w-full md:w-auto">
            <Button 
              onClick={() => setActiveTab('history')}
              className={`flex-1 md:flex-none h-14 px-8 rounded-2xl font-black text-sm tracking-widest transition-all ${activeTab === 'history' ? 'bg-primary text-white orange-glow' : 'bg-white/5 text-muted-foreground border border-white/5'}`}
            >
              <History className="mr-2 h-5 w-5" /> RECENT
            </Button>
            <Button 
              onClick={() => setActiveTab('library')}
              className={`flex-1 md:flex-none h-14 px-8 rounded-2xl font-black text-sm tracking-widest transition-all ${activeTab === 'library' ? 'bg-primary text-white orange-glow' : 'bg-white/5 text-muted-foreground border border-white/5'}`}
            >
              <Dumbbell className="mr-2 h-5 w-5" /> EXPLORE
            </Button>
          </div>
        </header>

        {activeTab === 'library' ? (
          <div className="space-y-12 animate-in fade-in slide-in-from-bottom-4">
            <div className="flex flex-col lg:flex-row gap-6 items-center">
              <div className="relative flex-1 w-full group">
                <Search className="absolute left-6 top-1/2 -translate-y-1/2 h-6 w-6 text-muted-foreground group-focus-within:text-primary transition-colors" />
                <input
                  type="text"
                  placeholder="Search 2,900+ exercises (e.g. Bench Press, Squat...)"
                  className="w-full bg-white/5 border border-white/10 rounded-[30px] py-6 pl-16 pr-8 focus:ring-4 focus:ring-primary/20 outline-none transition-all text-xl font-bold text-white shadow-2xl"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="flex gap-4 w-full lg:w-auto">
                <AddCustomExerciseModal onSuccess={fetchExercises} trigger={
                  <Button variant="outline" className="h-16 px-8 rounded-[25px] border-white/10 bg-white/5 hover:bg-white/10 font-black text-white gap-2 flex-1">
                    <Plus className="h-5 w-5" /> CUSTOM
                  </Button>
                } />
                <LogWorkoutModal onSuccess={fetchHistory} trigger={
                  <Button className="h-16 px-10 rounded-[25px] orange-glow font-black text-lg gap-3 flex-1 text-white">
                    <Play className="h-6 w-6 fill-current" /> START SESSION
                  </Button>
                } />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
              {loading && <p className="col-span-full text-center py-10 text-primary animate-pulse font-black uppercase tracking-widest">Searching Library...</p>}
              {exercises.map((ex) => (
                <ExerciseCard key={ex.id} exercise={ex} />
              ))}
              {!loading && search.length > 2 && exercises.length === 0 && (
                <div className="col-span-full text-center py-20 bg-white/5 rounded-[40px] border border-dashed border-white/10">
                  <p className="text-muted-foreground text-lg mb-6">Exercise not found in the library.</p>
                  <AddCustomExerciseModal onSuccess={fetchExercises} trigger={
                    <Button className="rounded-2xl h-14 px-8 orange-glow font-black text-lg">ADD "{search.toUpperCase()}"</Button>
                  } />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
            {history.length === 0 ? (
              <div className="text-center py-32 bg-card/20 rounded-[40px] border border-white/5">
                <Activity className="h-16 w-16 text-muted-foreground mx-auto mb-6 opacity-20" />
                <h3 className="text-2xl font-black text-white uppercase tracking-tight">No Sessions Found</h3>
                <p className="text-muted-foreground mt-2 mb-8">You haven't logged any workouts yet. Time to hit the gym!</p>
                <LogWorkoutModal onSuccess={fetchHistory} trigger={
                  <Button className="h-16 px-10 rounded-2xl orange-glow font-black text-lg">START FIRST WORKOUT</Button>
                } />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6">
                {history.map((workout) => (
                  <HistoryCard key={workout.id} workout={workout} onDelete={handleDeleteWorkout} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}

function ExerciseCard({ exercise }: { exercise: Exercise }) {
  return (
    <Card className="group rounded-[35px] border-white/5 bg-card/20 hover:bg-card/40 transition-all duration-300 overflow-hidden shadow-xl cursor-pointer">
      <CardContent className="p-8">
        <div className="flex justify-between items-start mb-6">
          <div className="h-14 w-14 rounded-2xl bg-white/5 flex items-center justify-center border border-white/5 group-hover:bg-primary/20 group-hover:border-primary/30 transition-all">
            <Dumbbell className="h-7 w-7 text-primary" />
          </div>
          <span className="text-[10px] font-black uppercase tracking-widest bg-primary/10 text-primary px-3 py-1 rounded-full border border-primary/20">
            {exercise.level}
          </span>
        </div>
        
        <div className="mb-8 h-16">
          <h3 className="text-xl font-black text-white tracking-tight leading-tight group-hover:text-primary transition-colors uppercase line-clamp-2">
            {exercise.title}
          </h3>
        </div>

        <div className="flex flex-wrap gap-2 mb-8">
          <span className="text-[10px] px-3 py-1 rounded-lg bg-white/5 text-muted-foreground uppercase font-black tracking-widest">{exercise.body_part}</span>
          <span className="text-[10px] px-3 py-1 rounded-lg bg-white/5 text-muted-foreground uppercase font-black tracking-widest">{exercise.equipment}</span>
        </div>

        <div className="pt-6 border-t border-white/5 flex items-center justify-between group-hover:text-primary transition-colors">
          <span className="text-xs font-black uppercase tracking-widest">Details</span>
          <ChevronRight className="h-5 w-5" />
        </div>
      </CardContent>
    </Card>
  )
}

interface HistoryCardProps {
  workout: WorkoutSession
  onDelete: (id: string) => void
}

function HistoryCard({ workout, onDelete }: HistoryCardProps) {
  const date = new Date(workout.started_at).toLocaleDateString('en-US', { 
    weekday: 'long', 
    month: 'short', 
    day: 'numeric' 
  })
  
  const totalVolume = workout.sets.reduce((acc, set) => acc + (set.weight_kg * set.reps), 0)

  return (
    <Card className="rounded-[30px] border-white/5 bg-card/20 hover:bg-card/30 transition-all overflow-hidden p-8 group">
      <div className="flex flex-col lg:flex-row justify-between gap-8">
        <div className="space-y-4 flex-1">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
              <TrendingUp className="h-6 w-6 text-primary" />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-black text-white uppercase tracking-tight">{workout.title || 'Untitled Session'}</h3>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  onClick={() => onDelete(workout.id)}
                  className="h-8 w-8 text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-all"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-muted-foreground text-sm font-bold uppercase tracking-widest">{date}</p>
            </div>
          </div>
          
          <div className="flex flex-wrap gap-6 mt-6">
            <div className="flex flex-col">
              <span className="text-[10px] text-muted-foreground font-black uppercase tracking-widest">Volume</span>
              <span className="text-xl font-black text-white">{totalVolume} <span className="text-xs font-medium text-muted-foreground">kg</span></span>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] text-muted-foreground font-black uppercase tracking-widest">Exercises</span>
              <span className="text-xl font-black text-white">{new Set(workout.sets.map(s => s.exercise_id)).size}</span>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] text-muted-foreground font-black uppercase tracking-widest">Sets</span>
              <span className="text-xl font-black text-white">{workout.sets.length}</span>
            </div>
          </div>
        </div>

        <div className="lg:w-1/3 space-y-3">
          <div className="text-[10px] text-muted-foreground font-black uppercase tracking-widest mb-2">Highlights</div>
          {workout.sets.slice(0, 3).map((set, idx) => (
            <div key={idx} className="flex justify-between items-center text-sm p-3 rounded-xl bg-white/5 border border-white/5">
              <span className="font-bold text-white truncate max-w-[150px]">{set.exercise?.title || 'Exercise'}</span>
              <span className="text-primary font-black">{set.weight_kg}kg x {set.reps}</span>
            </div>
          ))}
          {workout.sets.length > 3 && (
            <div className="text-center text-[10px] text-muted-foreground font-bold italic">
              + {workout.sets.length - 3} more sets
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
