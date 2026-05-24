import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Search, Dumbbell, Play, ChevronRight, Plus, History, Activity, TrendingUp, Trash2, Clock, Compass, SlidersHorizontal, ChevronDown, Check, Bookmark, Flame } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from '@/components/ui/command'
import apiClient from '@/api/client'
import { AddCustomExerciseModal } from '@/components/app/AddCustomExerciseModal'
import { LogWorkoutModal } from '@/components/app/LogWorkoutModal'
import { CreateTemplateModal } from '@/components/app/CreateTemplateModal'
import { getWorkouts } from '@/api/fitness'
import { useToast } from '@/hooks/use-toast'
import type { Exercise, WorkoutSession, WorkoutTemplate } from '@/api/types'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/workouts')({
  component: WorkoutsPage,
})

const MOCK_EXERCISES = [
  { id: '1', title: 'Partner Plank Band Row', level: 'Intermediate', tags: ['Core', 'Bands'], time: '10 min', calories: '72 kcal', category: 'Core' },
  { id: '2', title: 'Decline Band Press Sit-Up', level: 'Advanced', tags: ['Abdominals', 'Bands'], time: '12 min', calories: '85 kcal', category: 'Core' },
  { id: '3', title: 'Dumbbell Bench Press', level: 'Beginner', tags: ['Chest', 'Dumbbells'], time: '15 min', calories: '110 kcal', category: 'Chest' },
  { id: '4', title: 'Barbell Back Squat', level: 'Intermediate', tags: ['Legs', 'Barbell'], time: '20 min', calories: '150 kcal', category: 'Legs' },
  { id: '5', title: 'Lat Pulldown', level: 'Beginner', tags: ['Back', 'Machine'], time: '12 min', calories: '90 kcal', category: 'Back' },
  { id: '6', title: 'Overhead Shoulder Press', level: 'Intermediate', tags: ['Shoulders', 'Dumbbells'], time: '15 min', calories: '105 kcal', category: 'Shoulders' },
  { id: '7', title: 'Banded Crunch Isometric Hold', level: 'Intermediate', tags: ['Abdominals', 'Bands'], time: '8 min', calories: '55 kcal', category: 'Core' },
  { id: '8', title: 'High Intensity Sprint', level: 'Advanced', tags: ['Cardio', 'Bodyweight'], time: '20 min', calories: '250 kcal', category: 'Cardio' },
]

const CATEGORIES = ['All', 'Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio']

function WorkoutsPage() {
  const [search, setSearch] = useState('')
  const [openCombobox, setOpenCombobox] = useState(false)
  const [history, setHistory] = useState<WorkoutSession[]>([])
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([])
  const [activeTab, setActiveTab] = useState('library') // 'library', 'history', or 'templates'
  const [activeCategory, setActiveCategory] = useState('All')
  const { toast } = useToast()

  const fetchHistory = useCallback(async () => {
    try {
      const data = await getWorkouts()
      setHistory(data)
    } catch (err) {
      console.error("Failed to fetch history", err)
    }
  }, [])

  useEffect(() => {
    fetchHistory()
  }, [fetchHistory])

  useEffect(() => {
    const storedTemplates = localStorage.getItem('workout_templates')
    if (storedTemplates) {
      setTemplates(JSON.parse(storedTemplates))
    }
  }, [activeTab])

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

  const filteredExercises = useMemo(() => {
    let filtered = MOCK_EXERCISES
    if (activeCategory !== 'All') {
      filtered = filtered.filter(ex => ex.category === activeCategory)
    }
    if (search) {
      filtered = filtered.filter(ex => ex.title.toLowerCase().includes(search.toLowerCase()))
    }
    return filtered
  }, [search, activeCategory])

  return (
    <DashboardLayout>
      <div className="space-y-12">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-8">
          <div className="flex items-center gap-4">
            <Dumbbell className="h-12 w-12 text-[#FF6B00]" strokeWidth={2.5} />
            <div className="space-y-1">
              <h1 className="text-5xl font-black tracking-tighter text-white uppercase">WORKOUTS</h1>
              <p className="text-muted-foreground text-lg italic font-medium">Build your <span className="text-[#FF6B00]">legacy</span>, set by set.</p>
            </div>
          </div>
          <div className="flex items-center gap-3 w-full md:w-auto p-1 bg-[#121212] rounded-full border border-white/5">
            <Button 
              onClick={() => setActiveTab('history')}
              className={cn(
                "flex-1 md:flex-none h-12 px-6 rounded-full font-bold text-sm transition-all",
                activeTab === 'history' ? "bg-zinc-800 text-white shadow-md" : "bg-transparent text-zinc-500 hover:text-white"
              )}
            >
              <Clock className="mr-2 h-4 w-4" /> Recent
            </Button>
            <Button 
              onClick={() => setActiveTab('library')}
              className={cn(
                "flex-1 md:flex-none h-12 px-6 rounded-full font-bold text-sm transition-all border",
                activeTab === 'library' ? "bg-[#1a1a1a] text-white border-[#FF6B00] shadow-[0_0_10px_rgba(255,107,0,0.2)]" : "bg-transparent text-zinc-500 border-transparent hover:text-white"
              )}
            >
              <Compass className={cn("mr-2 h-4 w-4", activeTab === 'library' && "text-[#FF6B00]")} /> Explore
            </Button>
            <Button 
              onClick={() => setActiveTab('templates')}
              className={cn(
                "flex-1 md:flex-none h-12 px-6 rounded-full font-bold text-sm transition-all border",
                activeTab === 'templates' ? "bg-[#1a1a1a] text-white border-[#FF6B00] shadow-[0_0_10px_rgba(255,107,0,0.2)]" : "bg-transparent text-zinc-500 border-transparent hover:text-white"
              )}
            >
              <Bookmark className={cn("mr-2 h-4 w-4", activeTab === 'templates' && "text-[#FF6B00]")} /> Templates
            </Button>
          </div>
        </header>

        {activeTab === 'library' ? (
          <div className="space-y-10 animate-in fade-in slide-in-from-bottom-4">
            {/* Search & Action Row */}
            <div className="flex flex-col lg:flex-row gap-4 items-center">
              <div className="flex-1 w-full relative">
                <Popover open={openCombobox} onOpenChange={setOpenCombobox}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={openCombobox}
                      className="w-full justify-between bg-[#121212] hover:bg-[#1a1a1a] border-white/5 hover:border-white/10 h-16 rounded-full px-6 text-lg font-medium text-zinc-400"
                    >
                      {search ? search : "Search 2,900+ exercises..."}
                      <Search className="ml-2 h-5 w-5 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[800px] p-0 bg-[#121212] border-white/10 rounded-2xl overflow-hidden" align="start">
                    <Command className="bg-transparent">
                      <CommandInput placeholder="Search exercises..." className="text-lg h-14 text-white" />
                      <CommandList className="max-h-[300px]">
                        <CommandEmpty>No exercise found.</CommandEmpty>
                        <CommandGroup>
                          {MOCK_EXERCISES.map((exercise) => (
                            <CommandItem
                              key={exercise.id}
                              value={exercise.title}
                              onSelect={(currentValue) => {
                                setSearch(currentValue === search ? "" : currentValue)
                                setOpenCombobox(false)
                              }}
                              className="text-zinc-300 aria-selected:bg-[#FF6B00]/20 aria-selected:text-white cursor-pointer px-4 py-3"
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4 text-[#FF6B00]",
                                  search.toLowerCase() === exercise.title.toLowerCase() ? "opacity-100" : "opacity-0"
                                )}
                              />
                              {exercise.title}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>
              <div className="flex gap-4 w-full lg:w-auto">
                <Button className="h-16 px-6 rounded-full bg-[#121212] hover:bg-[#1a1a1a] border border-white/5 text-white font-bold gap-2 flex-1 md:flex-none">
                  <SlidersHorizontal className="h-5 w-5 text-zinc-400" /> Filters
                </Button>
                <LogWorkoutModal onSuccess={fetchHistory} trigger={
                  <Button className="h-16 px-10 rounded-full bg-gradient-to-r from-[#FF6B00] to-[#ff8c33] hover:from-[#e66000] hover:to-[#ff7b1a] font-black text-lg gap-3 flex-1 md:flex-none text-white shadow-[0_0_20px_rgba(255,107,0,0.4)] transition-all">
                    <Play className="h-6 w-6 fill-current" /> Start Session
                  </Button>
                } />
              </div>
            </div>

            {/* Category Pills Row */}
            <div className="flex gap-3 overflow-x-auto pb-4 scrollbar-hide">
              {CATEGORIES.map((category) => (
                <button
                  key={category}
                  onClick={() => setActiveCategory(category)}
                  className={cn(
                    "whitespace-nowrap px-6 py-3 rounded-full text-sm font-bold transition-all border",
                    activeCategory === category 
                      ? "bg-[#121212] border-[#FF6B00] text-[#FF6B00] shadow-[0_0_10px_rgba(255,107,0,0.1)]" 
                      : "bg-white/5 border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/10"
                  )}
                >
                  {category}
                </button>
              ))}
            </div>

            {/* Exercise Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {filteredExercises.map((ex) => (
                <div key={ex.id} className="bg-[#121212] rounded-xl border border-white/5 p-6 flex flex-col group hover:border-[#FF6B00]/50 hover:shadow-[0_0_15px_rgba(255,107,0,0.15)] transition-all cursor-pointer">
                  <div className="flex justify-between items-start mb-6">
                    <div className="h-12 w-12 rounded-lg bg-[#FF6B00]/10 flex items-center justify-center">
                      <Dumbbell className="h-6 w-6 text-[#FF6B00]" />
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-bold tracking-wider uppercase bg-zinc-900 text-[#FF6B00] px-3 py-1.5 rounded-full border border-white/5">
                        {ex.level}
                      </span>
                      <Bookmark className="h-5 w-5 text-zinc-600 group-hover:text-zinc-400 transition-colors" />
                    </div>
                  </div>
                  
                  <div className="mb-4 flex-1">
                    <h3 className="text-xl font-semibold text-white leading-snug">
                      {ex.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap gap-2 mb-6">
                    {ex.tags.map(tag => (
                      <span key={tag} className="text-xs px-3 py-1 rounded-full bg-[#1a1a1a] border border-white/5 text-zinc-400 font-medium">
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="pt-5 border-t border-zinc-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-zinc-500" />
                      <span className="text-sm font-bold text-[#FF6B00]">{ex.time}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Flame className="h-4 w-4 text-zinc-500" />
                      <span className="text-sm font-bold text-[#FF6B00]">{ex.calories}</span>
                    </div>
                  </div>
                </div>
              ))}
              
              {filteredExercises.length === 0 && (
                <div className="col-span-full text-center py-20 bg-[#121212] rounded-xl border border-dashed border-white/10">
                  <p className="text-muted-foreground text-lg mb-6">No exercises match your criteria.</p>
                  <Button 
                    variant="outline"
                    onClick={() => {
                      setSearch('')
                      setActiveCategory('All')
                    }}
                    className="rounded-full h-12 px-8 font-bold border-white/10 hover:bg-white/5"
                  >
                    Clear Filters
                  </Button>
                </div>
              )}
            </div>

            {/* Bottom Section */}
            <div className="flex justify-center pt-8">
              <Button className="bg-[#121212] hover:bg-[#1a1a1a] text-white border border-white/5 h-12 px-8 rounded-full font-bold gap-2">
                Load more workouts <ChevronDown className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : activeTab === 'history' ? (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
            {history.length === 0 ? (
              <div className="text-center py-32 bg-[#121212] rounded-xl border border-white/5">
                <Activity className="h-16 w-16 text-muted-foreground mx-auto mb-6 opacity-20" />
                <h3 className="text-2xl font-black text-white uppercase tracking-tight">No Sessions Found</h3>
                <p className="text-muted-foreground mt-2 mb-8">You haven't logged any workouts yet. Time to hit the gym!</p>
                <LogWorkoutModal onSuccess={fetchHistory} trigger={
                  <Button className="h-16 px-10 rounded-full bg-gradient-to-r from-[#FF6B00] to-[#ff8c33] hover:from-[#e66000] hover:to-[#ff7b1a] font-black text-lg gap-3 text-white shadow-[0_0_20px_rgba(255,107,0,0.4)]">
                    <Play className="h-6 w-6 fill-current" /> Start First Workout
                  </Button>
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
        ) : (
          <div className="space-y-10 animate-in fade-in slide-in-from-bottom-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div>
                <h2 className="text-3xl font-black text-white uppercase tracking-tight">Your Templates</h2>
                <p className="text-zinc-400 font-medium">Start your favorite routines instantly.</p>
              </div>
              <CreateTemplateModal onSuccess={() => {
                const storedTemplates = localStorage.getItem('workout_templates')
                if (storedTemplates) setTemplates(JSON.parse(storedTemplates))
              }} />
            </div>

            {templates.length === 0 ? (
              <div className="text-center py-32 bg-[#121212] rounded-xl border border-white/5">
                <Bookmark className="h-16 w-16 text-muted-foreground mx-auto mb-6 opacity-20" />
                <h3 className="text-2xl font-black text-white uppercase tracking-tight">No Templates Yet</h3>
                <p className="text-muted-foreground mt-2 mb-8">Create your first custom workout template to save time later.</p>
                <CreateTemplateModal onSuccess={() => {
                  const storedTemplates = localStorage.getItem('workout_templates')
                  if (storedTemplates) setTemplates(JSON.parse(storedTemplates))
                }} trigger={
                  <Button className="h-16 px-10 rounded-full bg-zinc-800 hover:bg-zinc-700 font-black text-lg gap-3 text-white">
                    <Plus className="h-6 w-6" /> Create First Template
                  </Button>
                }/>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {templates.map(template => (
                  <div key={template.id} className="bg-[#121212] rounded-xl border border-white/5 p-6 flex flex-col group hover:border-[#FF6B00]/50 hover:shadow-[0_0_15px_rgba(255,107,0,0.15)] transition-all">
                    <div className="flex justify-between items-start mb-4">
                      <div className="h-12 w-12 rounded-lg bg-[#FF6B00]/10 flex items-center justify-center">
                        <Bookmark className="h-6 w-6 text-[#FF6B00]" />
                      </div>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-zinc-500 hover:text-destructive opacity-0 group-hover:opacity-100 transition-all" onClick={() => {
                        const newTemplates = templates.filter(t => t.id !== template.id)
                        localStorage.setItem('workout_templates', JSON.stringify(newTemplates))
                        setTemplates(newTemplates)
                      }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    
                    <div className="mb-6 flex-1">
                      <h3 className="text-xl font-black text-white uppercase leading-snug tracking-tight mb-2">
                        {template.title}
                      </h3>
                      <p className="text-sm font-bold text-zinc-500 uppercase tracking-widest">{template.exercises.length} Exercises</p>
                    </div>

                    <div className="pt-5 border-t border-zinc-800">
                      <LogWorkoutModal 
                        onSuccess={fetchHistory} 
                        initialTemplate={template}
                        trigger={
                          <Button className="w-full h-12 rounded-full bg-white/5 hover:bg-white/10 text-white font-bold gap-2">
                            <Play className="h-4 w-4 fill-current" /> Start Template
                          </Button>
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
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
    <Card className="rounded-xl border-white/5 bg-[#121212] hover:border-[#FF6B00]/30 transition-all overflow-hidden p-8 group">
      <div className="flex flex-col lg:flex-row justify-between gap-8">
        <div className="space-y-4 flex-1">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-[#FF6B00]/10 flex items-center justify-center">
              <TrendingUp className="h-6 w-6 text-[#FF6B00]" />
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
              <span className="text-[#FF6B00] font-black">{set.weight_kg}kg x {set.reps}</span>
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
