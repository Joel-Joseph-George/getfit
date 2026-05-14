import { useState } from 'react'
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
import { Plus, Loader2, Dumbbell } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import axios from 'axios'

interface AddCustomExerciseModalProps {
  onSuccess?: () => void
  trigger?: React.ReactNode
}

export function AddCustomExerciseModal({ onSuccess, trigger }: AddCustomExerciseModalProps) {
  const [title, setTitle] = useState('')
  const [type, setType] = useState('Strength')
  const [bodyPart, setBodyPart] = useState('')
  const [equipment, setEquipment] = useState('')
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const { toast } = useToast()

  const handleSave = async () => {
    if (!title) return
    
    setLoading(true)
    try {
      await axios.post('http://localhost:3000/api/v1/exercises/custom', {
        title,
        type,
        body_part: bodyPart,
        equipment: equipment,
        level: 'Intermediate'
      }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      })
      
      toast({
        title: "Exercise Added!",
        description: `"${title}" is now available in your library.`,
      })
      
      setOpen(false)
      reset()
      onSuccess?.()
    } catch {
      toast({
        title: "Error",
        description: "Failed to add custom exercise.",
        variant: "destructive"
      })
    } finally {
      setLoading(false)
    }
  }

  const reset = () => {
    setTitle('')
    setType('Strength')
    setBodyPart('')
    setEquipment('')
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" className="rounded-xl border-white/10 bg-white/5 hover:bg-white/10 gap-2">
            <Plus className="h-4 w-4" /> Add Custom Exercise
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="glass-card border-white/10 sm:max-w-md rounded-3xl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold flex items-center gap-2 text-white">
            <Dumbbell className="text-primary h-6 w-6" /> Create Custom Exercise
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-6 py-6 text-white">
          <div className="space-y-2">
            <Label className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Exercise Title</Label>
            <Input
              placeholder="e.g. My Favorite Stretch"
              className="bg-white/5 border-white/10 h-12 rounded-xl"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Type</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger className="bg-white/5 border-white/10 h-12 rounded-xl">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent className="glass-card border-white/10">
                  <SelectItem value="Strength">Strength</SelectItem>
                  <SelectItem value="Cardio">Cardio</SelectItem>
                  <SelectItem value="Stretching">Stretching</SelectItem>
                  <SelectItem value="Powerlifting">Powerlifting</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Body Part</Label>
              <Input
                placeholder="e.g. Chest"
                className="bg-white/5 border-white/10 h-12 rounded-xl"
                value={bodyPart}
                onChange={(e) => setBodyPart(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Equipment</Label>
            <Input
              placeholder="e.g. None, Barbell, Dumbbell..."
              className="bg-white/5 border-white/10 h-12 rounded-xl"
              value={equipment}
              onChange={(e) => setEquipment(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button 
            className="w-full h-14 rounded-2xl text-lg font-bold orange-glow"
            disabled={loading || !title}
            onClick={handleSave}
          >
            {loading ? <Loader2 className="animate-spin h-5 w-5" /> : "Save to Library"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
