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
import { Search, Plus, Utensils, Loader2, ChevronRight, Scale, X } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import apiClient from '@/api/client'
import type { FoodItem } from '@/api/types'

interface LogMealModalProps {
  onSuccess?: () => void
  trigger?: React.ReactNode
  initialMealType?: string
  preSelectedFood?: FoodItem | null
}

export function LogMealModal({ onSuccess, trigger, initialMealType = 'Breakfast', preSelectedFood }: LogMealModalProps) {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<FoodItem[]>([])
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(preSelectedFood || null)
  const [quantity, setQuantity] = useState('1')
  const [selectedUnit, setSelectedUnit] = useState('')
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [mealType, setMealType] = useState(initialMealType)
  const [useGrams, setUseGrams] = useState(false)
  const { toast } = useToast()

  const reset = useCallback(() => {
    if (!preSelectedFood) {
      setSearch('')
      setResults([])
      setSelectedFood(null)
    }
    setQuantity('1')
    setUseGrams(false)
    setSelectedUnit(selectedFood?.serving_units?.[0]?.id || '')
  }, [preSelectedFood, selectedFood])

  useEffect(() => {
    if (preSelectedFood) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedFood(preSelectedFood)
      if (preSelectedFood.serving_units?.length > 0) {
        setSelectedUnit(preSelectedFood.serving_units[0].id)
      }
      setOpen(true)
    }
  }, [preSelectedFood])

  const fetchFoods = useCallback(async () => {
    try {
      const resp = await apiClient.get(`/foods/?search=${search}&limit=5`)
      setResults(resp.data)
    } catch (err) {
      console.error("Failed to fetch foods", err)
    }
  }, [search])

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.length > 2) fetchFoods()
    }, 300)
    return () => clearTimeout(timer)
  }, [search, fetchFoods])

  const handleLog = async () => {
    if (!selectedFood) return
    
    let unitId = selectedUnit
    let q = parseFloat(quantity)

    if (useGrams) {
      const gramUnit = selectedFood.serving_units?.find((u) => u.unit_label.toLowerCase().includes('gram') || u.unit_label.toLowerCase() === 'g')
      
      if (gramUnit) {
        unitId = gramUnit.id
        q = q / gramUnit.grams_equivalent
      } else {
        toast({
          title: "Scale Mode Error",
          description: "This item doesn't support gram-level tracking yet. Please use standard units.",
          variant: "destructive"
        })
        return
      }
    }

    if (!unitId) return

    setLoading(true)
    try {
      const today = new Date().toISOString().split('T')[0]
      await apiClient.post('/nutrition/logs', {
        logged_date: today,
        meal_type: mealType,
        items: [{
          food_id: selectedFood.id,
          serving_unit_id: unitId,
          quantity: q
        }]
      })
      
      toast({
        title: "Meal Logged!",
        description: `Added ${selectedFood.name} to your ${mealType}.`,
      })
      
      setOpen(false)
      reset()
      onSuccess?.()
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to log meal. Please check the quantity.",
        variant: "destructive"
      })
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(val) => { setOpen(val); if(!val) reset(); }}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="rounded-full gap-2 orange-glow">
            <Plus className="h-4 w-4" /> Log Meal
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="glass-card border-white/10 sm:max-w-lg rounded-[40px] overflow-hidden shadow-2xl p-0">
        <DialogHeader className="p-8 pb-4">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-3xl font-black flex items-center gap-3 text-white uppercase tracking-tighter">
              <div className="h-10 w-10 bg-primary rounded-xl flex items-center justify-center">
                <Utensils className="text-white h-6 w-6" />
              </div>
              {preSelectedFood ? "Quick Log" : "New Intake"}
            </DialogTitle>
            <Button variant="ghost" size="icon" onClick={() => setOpen(false)} className="rounded-full">
              <X className="h-6 w-6 text-white/50" />
            </Button>
          </div>
        </DialogHeader>

        <div className="p-8 pt-4 space-y-8">
          <div className="flex gap-2">
            {['Breakfast', 'Lunch', 'Dinner', 'Snack'].map(type => (
              <button
                key={type}
                onClick={() => setMealType(type)}
                className={`flex-1 h-12 rounded-2xl font-bold text-xs uppercase tracking-widest transition-all ${mealType === type ? 'bg-primary text-white orange-glow' : 'bg-white/5 text-muted-foreground border border-white/5'}`}
              >
                {type}
              </button>
            ))}
          </div>

          {!selectedFood ? (
            <div className="space-y-4">
              <div className="relative">
                <Search className="absolute left-6 top-1/2 -translate-y-1/2 h-6 w-6 text-muted-foreground" />
                <Input
                  placeholder="Search food (Puttu, Chapathi...)"
                  className="bg-white/5 border-white/10 h-16 pl-16 rounded-[25px] text-xl font-bold text-white focus:ring-primary"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="space-y-2 max-h-[350px] overflow-y-auto pr-2 custom-scrollbar">
                {results.map(food => (
                  <button
                    key={food.id}
                    onClick={() => {
                      setSelectedFood(food)
                      if (food.serving_units?.length > 0) setSelectedUnit(food.serving_units[0].id)
                    }}
                    className="w-full flex items-center justify-between p-5 rounded-3xl bg-white/5 border border-white/5 hover:border-primary/50 transition-all text-left group"
                  >
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 rounded-2xl bg-white/5 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                        <Utensils className="h-6 w-6" />
                      </div>
                      <div>
                        <div className="font-black text-white text-xl tracking-tight uppercase">{food.name}</div>
                        <div className="text-[10px] text-muted-foreground font-black uppercase tracking-widest">{food.category}</div>
                      </div>
                    </div>
                    <ChevronRight className="h-6 w-6 text-muted-foreground group-hover:text-primary transition-colors" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="p-6 rounded-[32px] bg-primary/10 border border-primary/20 flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-primary uppercase font-black tracking-widest mb-1">SELECTED ITEM</div>
                  <div className="font-black text-2xl text-white tracking-tight uppercase leading-none mb-1">{selectedFood.name}</div>
                  <div className="text-[10px] text-muted-foreground font-bold italic">{selectedFood.calories_per_100g} KCAL / 100G</div>
                </div>
                {!preSelectedFood && (
                  <Button variant="ghost" size="sm" onClick={() => setSelectedFood(null)} className="text-[10px] font-black text-primary hover:bg-primary/5">CHANGE</Button>
                )}
              </div>

              <div className="space-y-6">
                <div className="flex items-center justify-between px-2">
                  <Label className="text-muted-foreground uppercase text-[10px] font-black tracking-widest">Tracking Mode</Label>
                  <div className="flex bg-white/5 p-1 rounded-xl">
                    <button 
                      onClick={() => setUseGrams(false)}
                      className={`px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${!useGrams ? 'bg-primary text-white shadow-lg' : 'text-muted-foreground'}`}
                    >
                      Units
                    </button>
                    <button 
                      onClick={() => setUseGrams(true)}
                      className={`px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${useGrams ? 'bg-primary text-white shadow-lg' : 'text-muted-foreground'}`}
                    >
                      Scale (g)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-2 col-span-2">
                    <Label className="text-muted-foreground uppercase text-[10px] font-black tracking-widest ml-1">{useGrams ? 'Weight (grams)' : 'Quantity'}</Label>
                    <div className="flex items-center gap-2">
                      <Button 
                        type="button"
                        variant="ghost" 
                        className="h-16 w-16 rounded-[20px] bg-white/5 border border-white/10 text-white font-black text-2xl hover:bg-white/10 shrink-0"
                        onClick={() => setQuantity(prev => String(Math.max(useGrams ? 1 : 0.25, (parseFloat(prev) || 0) - (useGrams ? 10 : 1))))}
                      >
                        -
                      </Button>
                      <div className="relative flex-1">
                        {useGrams && <Scale className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-primary opacity-50" />}
                        <Input
                          type="number"
                          step={useGrams ? "1" : "0.25"}
                          value={quantity}
                          onChange={(e) => setQuantity(e.target.value)}
                          className={`bg-white/5 border-white/10 h-16 rounded-[20px] text-3xl font-black text-white text-center focus:ring-primary ${useGrams ? 'pl-10' : ''}`}
                        />
                      </div>
                      <Button 
                        type="button"
                        variant="ghost" 
                        className="h-16 w-16 rounded-[20px] bg-white/5 border border-white/10 text-white font-black text-2xl hover:bg-white/10 shrink-0"
                        onClick={() => setQuantity(prev => String((parseFloat(prev) || 0) + (useGrams ? 10 : 1)))}
                      >
                        +
                      </Button>
                    </div>
                  </div>
                  {!useGrams && (
                    <div className="space-y-2 col-span-2">
                      <Label className="text-muted-foreground uppercase text-[10px] font-black tracking-widest ml-1">Serving Unit</Label>
                      <Select value={selectedUnit} onValueChange={setSelectedUnit}>
                        <SelectTrigger className="bg-white/5 border-white/10 h-16 rounded-[20px] text-lg font-black text-white">
                          <SelectValue placeholder="Unit" />
                        </SelectTrigger>
                        <SelectContent className="glass-card border-white/10 rounded-2xl">
                          {selectedFood.serving_units?.map((unit) => (
                            <SelectItem key={unit.id} value={unit.id} className="font-bold">{unit.unit_label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {useGrams && (
                    <div className="flex items-center justify-center p-4 bg-white/5 rounded-3xl border border-dashed border-white/10">
                       <span className="text-muted-foreground text-center text-[10px] font-bold italic uppercase tracking-tighter">Precision logging mode enabled via kitchen scale</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="p-8 pt-0 mt-4">
          <Button 
            className="w-full h-20 rounded-[30px] text-2xl font-black orange-glow tracking-tighter uppercase"
            disabled={loading || !selectedFood || (!useGrams && !selectedUnit)}
            onClick={handleLog}
          >
            {loading ? <Loader2 className="animate-spin h-8 w-8" /> : "Confirm Intake"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
