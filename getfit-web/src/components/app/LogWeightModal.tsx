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
import { Scale, Loader2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import apiClient from '@/api/client'

interface LogWeightModalProps {
  onSuccess?: () => void
  trigger?: React.ReactNode
}

export function LogWeightModal({ onSuccess, trigger }: LogWeightModalProps) {
  const [weight, setWeight] = useState('')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const { toast } = useToast()

  const handleLog = async () => {
    if (!weight) return
    
    setLoading(true)
    try {
      await apiClient.post('/weight/', {
        weight_kg: parseFloat(weight),
        logged_date: date,
        note: note || undefined,
      })
      
      toast({
        title: "Weight Logged!",
        description: `Successfully logged ${weight}kg for ${date}.`,
      })
      
      setOpen(false)
      setWeight('')
      setNote('')
      setDate(new Date().toISOString().split('T')[0])
      onSuccess?.()
    } catch {
      toast({
        title: "Error",
        description: "Failed to log weight. Please try again.",
        variant: "destructive"
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="rounded-full gap-2 px-6 orange-glow">
            <Scale className="h-4 w-4" /> Log Weight
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="glass-card border-white/10 sm:max-w-md rounded-3xl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold flex items-center gap-2">
            <Scale className="text-primary h-6 w-6" /> Log Daily Weight
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-6 py-6">
          <div className="space-y-2">
            <Label htmlFor="weight" className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Weight (kg)</Label>
            <Input
              id="weight"
              type="number"
              step="0.1"
              placeholder="0.0"
              className="bg-white/5 border-white/10 h-14 text-2xl font-bold rounded-2xl focus-visible:ring-primary"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="log-date" className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Date</Label>
            <Input
              id="log-date"
              type="date"
              className="bg-white/5 border-white/10 h-12 rounded-2xl focus-visible:ring-primary"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="log-note" className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Note (optional)</Label>
            <Input
              id="log-note"
              type="text"
              placeholder="e.g. After morning run"
              className="bg-white/5 border-white/10 h-12 rounded-2xl focus-visible:ring-primary"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button 
            className="w-full h-14 rounded-2xl text-lg font-bold orange-glow"
            disabled={loading || !weight}
            onClick={handleLog}
          >
            {loading ? <Loader2 className="animate-spin h-5 w-5" /> : "Save Entry"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
