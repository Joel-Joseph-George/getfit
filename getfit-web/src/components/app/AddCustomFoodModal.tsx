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
import { Plus, Loader2, Utensils } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import axios from 'axios'

interface AddCustomFoodModalProps {
  onSuccess?: () => void
  trigger?: React.ReactNode
}

export function AddCustomFoodModal({ onSuccess, trigger }: AddCustomFoodModalProps) {
  const [name, setName] = useState('')
  const [calories, setCalories] = useState('')
  const [category, setCategory] = useState('Custom')
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const { toast } = useToast()

  const handleSave = async () => {
    if (!name || !calories) return
    
    setLoading(true)
    try {
      await axios.post('http://localhost:3000/api/v1/foods/custom', {
        name,
        calories_per_100g: parseFloat(calories),
        category: category,
        is_kerala_item: false
      }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      })
      
      toast({
        title: "Food Added!",
        description: `"${name}" is now available in your library.`,
      })
      
      setOpen(false)
      reset()
      onSuccess?.()
    } catch {
      toast({
        title: "Error",
        description: "Failed to add custom food.",
        variant: "destructive"
      })
    } finally {
      setLoading(false)
    }
  }

  const reset = () => {
    setName('')
    setCalories('')
    setCategory('Custom')
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" className="rounded-xl border-white/10 bg-white/5 hover:bg-white/10 gap-2">
            <Plus className="h-4 w-4" /> Add Custom Food
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="glass-card border-white/10 sm:max-w-md rounded-3xl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold flex items-center gap-2 text-white">
            <Utensils className="text-primary h-6 w-6" /> Create Custom Food
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-6 py-6 text-white">
          <div className="space-y-2">
            <Label className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Food Name</Label>
            <Input
              placeholder="e.g. My Special Protein Shake"
              className="bg-white/5 border-white/10 h-12 rounded-xl"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Calories per 100g</Label>
            <Input
              type="number"
              placeholder="0"
              className="bg-white/5 border-white/10 h-12 rounded-xl"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Category</Label>
            <Input
              placeholder="e.g. Snacks, Drinks..."
              className="bg-white/5 border-white/10 h-12 rounded-xl"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button 
            className="w-full h-14 rounded-2xl text-lg font-bold orange-glow"
            disabled={loading || !name || !calories}
            onClick={handleSave}
          >
            {loading ? <Loader2 className="animate-spin h-5 w-5" /> : "Save to Library"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
