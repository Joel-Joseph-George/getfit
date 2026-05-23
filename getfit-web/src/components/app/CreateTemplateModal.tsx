import { useState, useEffect, useCallback } from 'react'
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger,
  DialogFooter
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Search, Dumbbell, Plus, Trash2, Loader2, X, Save } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import apiClient from '@/api/client'
import type { Exercise, WorkoutSet, WorkoutTemplate } from '@/api/types'

interface CreateTemplateModalProps {
  onSuccess?: () => void
  trigger?: React.ReactNode
}

interface ExerciseInTemplate {
  id: string
  title: string
  sets: Partial<WorkoutSet>[]
}

export function CreateTemplateModal({ onSuccess, trigger }: CreateTemplateModalProps) {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<Exercise[]>([])
  const [exercises, setExercises] = useState<ExerciseInTemplate[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [templateTitle, setTemplateTitle] = useState('New Template')
  const { toast } = useToast()

  const fetchExercises = useCallback(async () => {
    try {
      const resp = await apiClient.get(`/exercises/?search=${search}&limit=5`)
      setResults(resp.data)
    } catch (err) {
      console.error("Failed to fetch exercises", err)
    }
  }, [search])

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.length > 2) fetchExercises()
    }, 300)
    return () => clearTimeout(timer)
  }, [search, fetchExercises])

  const addExercise = (exercise: Exercise) => {
    const newEx: ExerciseInTemplate = {
      id: exercise.id,
      title: exercise.title,
      sets: [{ weight_kg: 0, reps: 0, set_number: 1 }]
    }
    setExercises([...exercises, newEx])
    setSearch('')
    setResults([])
  }

  const addSetToExercise = (exIdx: number) => {
    const newExercises = [...exercises]
    const ex = newExercises[exIdx]
    const lastSet = ex.sets.length > 0 ? ex.sets[ex.sets.length - 1] : { weight_kg: 0, reps: 0 }
    ex.sets.push({
      weight_kg: lastSet.weight_kg,
      reps: lastSet.reps,
      set_number: ex.sets.length + 1
    })
    setExercises(newExercises)
  }

  const removeSetFromExercise = (exIdx: number, setIdx: number) => {
    const newExercises = [...exercises]
    newExercises[exIdx].sets.splice(setIdx, 1)
    if (newExercises[exIdx].sets.length === 0) {
      newExercises.splice(exIdx, 1)
    } else {
      newExercises[exIdx].sets.forEach((s, i) => s.set_number = i + 1)
    }
    setExercises(newExercises)
  }

  const updateSet = (exIdx: number, setIdx: number, field: keyof WorkoutSet, value: number) => {
    const newExercises = [...exercises]
    newExercises[exIdx].sets[setIdx] = { ...newExercises[exIdx].sets[setIdx], [field]: value }
    setExercises(newExercises)
  }

  const handleSave = () => {
    if (exercises.length === 0) return
    
    setLoading(true)
    try {
      const storedTemplates = localStorage.getItem('workout_templates')
      const templates: WorkoutTemplate[] = storedTemplates ? JSON.parse(storedTemplates) : []
      
      const newTemplate: WorkoutTemplate = {
        id: crypto.randomUUID(),
        title: templateTitle,
        exercises: exercises,
        tags: ['Custom']
      }

      templates.push(newTemplate)
      localStorage.setItem('workout_templates', JSON.stringify(templates))
      
      toast({
        title: "Template Saved!",
        description: `Successfully saved "${templateTitle}".`,
      })
      
      setOpen(false)
      setExercises([])
      setTemplateTitle('New Template')
      onSuccess?.()
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to save template.",
        variant: "destructive"
      })
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="rounded-full gap-2 px-8 bg-zinc-800 hover:bg-zinc-700 text-white h-14 text-lg font-bold">
            <Plus className="h-6 w-6" /> Create Template
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="glass-card border-white/10 sm:max-w-3xl rounded-[40px] max-h-[90vh] flex flex-col p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="p-8 pb-4 border-b border-white/5">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-3xl font-black flex items-center gap-3 text-white uppercase tracking-tighter">
              <div className="h-10 w-10 bg-[#FF6B00] rounded-xl flex items-center justify-center">
                <Save className="text-white h-5 w-5" />
              </div>
              Create Template
            </DialogTitle>
            <Button variant="ghost" size="icon" onClick={() => setOpen(false)} className="rounded-full hover:bg-white/5 text-zinc-400 hover:text-white">
              <X className="h-6 w-6" />
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-8 pt-4 space-y-8">
          <div className="space-y-2">
            <Label className="text-muted-foreground uppercase text-[10px] font-black tracking-widest ml-1">Template Title</Label>
            <Input
              value={templateTitle}
              onChange={(e) => setTemplateTitle(e.target.value)}
              className="bg-white/5 border-white/10 h-14 rounded-2xl text-xl font-black text-white focus:ring-primary"
            />
          </div>

          <div className="space-y-6">
            {exercises.map((ex, exIdx) => (
              <div key={ex.id} className="p-6 rounded-[32px] bg-white/5 border border-white/5 space-y-6 animate-in fade-in slide-in-from-bottom-4">
                <div className="flex justify-between items-center border-b border-white/5 pb-4">
                  <h4 className="text-xl font-black text-white uppercase tracking-tight">{ex.title}</h4>
                  <Button variant="ghost" size="icon" className="h-10 w-10 text-destructive hover:bg-destructive/10 rounded-full" onClick={() => {
                    const newEx = [...exercises]
                    newEx.splice(exIdx, 1)
                    setExercises(newEx)
                  }}>
                    <Trash2 className="h-5 w-5" />
                  </Button>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-4 gap-4 px-2 text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                    <span>SET</span>
                    <span className="text-center">KG (Default)</span>
                    <span className="text-center">REPS</span>
                    <span className="text-right">DEL</span>
                  </div>
                  {ex.sets.map((set, setIdx) => (
                    <div key={setIdx} className="grid grid-cols-4 gap-4 items-center animate-in fade-in slide-in-from-left-2">
                      <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-black">{set.set_number}</div>
                      <Input
                        type="number"
                        placeholder="0"
                        className="h-12 bg-black/20 border-white/5 text-center font-black text-white rounded-xl"
                        value={set.weight_kg || ''}
                        onChange={(e) => updateSet(exIdx, setIdx, 'weight_kg', parseFloat(e.target.value))}
                      />
                      <Input
                        type="number"
                        placeholder="0"
                        className="h-12 bg-black/20 border-white/5 text-center font-black text-white rounded-xl"
                        value={set.reps || ''}
                        onChange={(e) => updateSet(exIdx, setIdx, 'reps', parseInt(e.target.value))}
                      />
                      <div className="flex justify-end">
                        <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-destructive transition-colors" onClick={() => removeSetFromExercise(exIdx, setIdx)}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <Button 
                  variant="ghost" 
                  onClick={() => addSetToExercise(exIdx)}
                  className="w-full h-12 rounded-2xl border border-white/5 bg-white/5 hover:bg-white/10 text-xs font-black uppercase tracking-widest text-zinc-300"
                >
                  <Plus className="mr-2 h-4 w-4" /> Add Set
                </Button>
              </div>
            ))}

            <div className="relative pt-4">
              <div className="flex items-center gap-4 mb-4">
                <div className="h-px bg-white/5 flex-1" />
                <span className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Add Exercise</span>
                <div className="h-px bg-white/5 flex-1" />
              </div>
              <div className="relative">
                <Search className="absolute left-6 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                <Input
                  placeholder="Search exercise to add to template..."
                  className="bg-white/5 border-white/10 h-16 pl-14 rounded-[25px] text-lg font-bold text-white focus:ring-primary"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {results.length > 0 && (
                  <div className="absolute bottom-full left-0 right-0 mb-4 z-50 glass-card border border-white/10 rounded-[32px] p-4 shadow-2xl animate-in slide-in-from-bottom-2 bg-[#121212]">
                    <div className="text-[10px] font-black text-primary uppercase tracking-widest mb-2 px-4">Search Results</div>
                    {results.map(ex => (
                      <button
                        key={ex.id}
                        onClick={() => addExercise(ex)}
                        className="w-full flex items-center justify-between p-4 rounded-2xl hover:bg-white/10 transition-all text-left group"
                      >
                        <div className="flex items-center gap-4 text-white">
                          <div className="h-10 w-10 rounded-xl bg-white/5 flex items-center justify-center group-hover:bg-primary/20 group-hover:text-primary">
                            <Dumbbell className="h-5 w-5" />
                          </div>
                          <div>
                            <span className="font-black text-lg uppercase tracking-tight">{ex.title}</span>
                            <div className="text-[10px] font-bold text-zinc-500 uppercase">{ex.body_part} • {ex.equipment}</div>
                          </div>
                        </div>
                        <Plus className="h-6 w-6 text-zinc-500 group-hover:text-primary" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="p-8 border-t border-white/5 bg-black/20">
          <Button 
            className="w-full h-20 rounded-[30px] text-2xl font-black bg-gradient-to-r from-[#FF6B00] to-[#ff8c33] hover:from-[#e66000] hover:to-[#ff7b1a] text-white shadow-[0_0_20px_rgba(255,107,0,0.4)] tracking-tight transition-all"
            disabled={loading || exercises.length === 0}
            onClick={handleSave}
          >
            {loading ? <Loader2 className="animate-spin h-8 w-8" /> : "SAVE TEMPLATE"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
