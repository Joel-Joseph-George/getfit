import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useCallback } from 'react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Search, Plus, Utensils, Info, Clock, PieChart, Trash2 } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import apiClient from '@/api/client'
import { AddCustomFoodModal } from '@/components/app/AddCustomFoodModal'
import { LogMealModal } from '@/components/app/LogMealModal'
import { getNutritionLogs } from '@/api/fitness'
import { useToast } from '@/hooks/use-toast'
import type { FoodItem, MealLog } from '@/api/types'

export const Route = createFileRoute('/nutrition')({
  component: NutritionPage,
})

const DEFAULT_MEAL_SLOTS = [
  { id: 'Breakfast', icon: '🌅', time: '07:00 AM' },
  { id: 'Morning Snack', icon: '☕', time: '11:00 AM' },
  { id: 'Lunch', icon: '🍲', time: '01:30 PM' },
  { id: 'Evening Snack', icon: '🍵', time: '04:30 PM' },
  { id: 'Dinner', icon: '🌙', time: '08:30 PM' },
]

function NutritionPage() {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<FoodItem[]>([])
  const [loading, setLoading] = useState(false)
  const [logs, setLogs] = useState<MealLog[]>([])
  const [activeTab, setActiveTab] = useState('daily') // 'daily' or 'library'
  const today = new Date().toISOString().split('T')[0]
  const { toast } = useToast()

  const fetchLogs = useCallback(async () => {
    try {
      const data = await getNutritionLogs(today)
      setLogs(data)
    } catch (err) {
      console.error("Failed to fetch logs", err)
    }
  }, [today])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchLogs()
  }, [fetchLogs])

  useEffect(() => {
    const fetchFoods = async () => {
      setLoading(true)
      try {
        const resp = await apiClient.get(`/foods/?search=${search}`)
        setResults(resp.data)
      } catch (err) {
        console.error("Failed to fetch foods", err)
      } finally {
        setLoading(false)
      }
    }

    const timer = setTimeout(() => {
      if (search.length > 2) fetchFoods()
      else setResults([])
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  const handleDeleteLog = async (logId: string) => {
    try {
      await apiClient.delete(`/nutrition/logs/${logId}`)
      toast({ title: "Log Removed", description: "Entry deleted successfully." })
      fetchLogs()
    } catch (err) {
      toast({ title: "Error", description: "Failed to delete log.", variant: "destructive" })
      console.error(err)
    }
  }

  const getLogsForSlot = (slotId: string) => {
    return logs.filter(log => log.meal_type === slotId)
  }

  const calculateSlotCalories = (slotId: string) => {
    const slotLogs = getLogsForSlot(slotId)
    return Math.round(slotLogs.reduce((acc, log) => {
      return acc + log.items.reduce((itemAcc: number, item) => {
        return itemAcc + (item.calories_total || 0)
      }, 0)
    }, 0))
  }

  const totalCalories = Math.round(logs.reduce((acc, log) => {
    return acc + log.items.reduce((itemAcc: number, item) => {
      return itemAcc + (item.calories_total || 0)
    }, 0)
  }, 0))

  return (
    <DashboardLayout>
      <div className="space-y-10">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div className="space-y-1">
            <h1 className="text-4xl font-black tracking-tight text-white uppercase">Nutrition</h1>
            <p className="text-muted-foreground italic font-medium">Fueled by tradition, tracked with precision.</p>
          </div>
          <div className="flex gap-4 w-full md:w-auto">
            <Button 
              onClick={() => setActiveTab('daily')}
              className={`flex-1 md:flex-none rounded-2xl h-12 px-8 font-bold ${activeTab === 'daily' ? 'bg-primary text-white orange-glow' : 'bg-white/5 border border-white/5 text-muted-foreground'}`}
            >
              Daily Log
            </Button>
            <Button 
              onClick={() => setActiveTab('library')}
              className={`flex-1 md:flex-none rounded-2xl h-12 px-8 font-bold ${activeTab === 'library' ? 'bg-primary text-white orange-glow' : 'bg-white/5 border border-white/5 text-muted-foreground'}`}
            >
              Library
            </Button>
          </div>
        </header>

        {activeTab === 'daily' ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
            <div className="lg:col-span-2 space-y-6">
              {DEFAULT_MEAL_SLOTS.map((slot) => (
                <MealSlotCard 
                  key={slot.id}
                  slot={slot}
                  logs={getLogsForSlot(slot.id)}
                  calories={calculateSlotCalories(slot.id)}
                  onRefresh={fetchLogs}
                  onDelete={handleDeleteLog}
                />
              ))}
            </div>

            <div className="space-y-8">
              <Card className="rounded-[40px] border-white/5 bg-card/20 backdrop-blur-3xl p-8 shadow-2xl relative overflow-hidden">
                <div className="relative z-10 space-y-8">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-black text-white uppercase tracking-tight">Today's Summary</h3>
                    <PieChart className="text-primary h-6 w-6" />
                  </div>
                  
                  <div className="flex flex-col items-center py-6">
                    <div className="relative h-48 w-48 flex items-center justify-center">
                      <svg className="h-full w-full -rotate-90">
                        <circle cx="96" cy="96" r="88" className="stroke-white/5 fill-none stroke-[12]" />
                        <circle 
                          cx="96" cy="96" r="88" 
                          className="stroke-primary fill-none stroke-[12] transition-all duration-1000 ease-out" 
                          strokeDasharray={552}
                          strokeDashoffset={552 - (552 * Math.min(totalCalories / 2400, 1))}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute flex flex-col items-center">
                        <span className="text-4xl font-black text-white">{totalCalories}</span>
                        <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest">of 2400 kcal</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <MacroProgress label="Protein" value={logs.reduce((a, l) => a + l.items.reduce((ia, i) => ia + (i.protein_total || 0), 0), 0)} target={150} color="bg-primary" />
                    <MacroProgress label="Carbs" value={logs.reduce((a, l) => a + l.items.reduce((ia, i) => ia + (i.carbs_total || 0), 0), 0)} target={300} color="bg-orange-500" />
                    <MacroProgress label="Fats" value={logs.reduce((a, l) => a + l.items.reduce((ia, i) => ia + (i.fat_total || 0), 0), 0)} target={65} color="bg-yellow-500" />
                  </div>
                </div>
                <div className="absolute top-0 right-0 h-32 w-32 bg-primary/10 blur-[80px]" />
              </Card>

              <AddCustomFoodModal onSuccess={fetchLogs} trigger={
                <Button className="w-full h-16 rounded-[28px] bg-white/5 border border-white/10 hover:bg-white/10 transition-all font-black text-white text-lg tracking-tight">
                  <Plus className="mr-2 h-5 w-5 text-primary" /> ADD CUSTOM FOOD
                </Button>
              } />
            </div>
          </div>
        ) : (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
            <div className="relative group max-w-2xl mx-auto">
              <Search className="absolute left-6 top-1/2 -translate-y-1/2 h-6 w-6 text-muted-foreground group-focus-within:text-primary transition-colors" />
              <input
                type="text"
                placeholder="Search 600+ food items..."
                className="w-full bg-white/5 border border-white/10 rounded-[30px] py-6 pl-16 pr-8 focus:ring-4 focus:ring-primary/20 outline-none transition-all text-xl font-bold text-white shadow-2xl"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {loading && <p className="col-span-full text-center py-10 text-primary animate-pulse font-black uppercase tracking-widest">Searching Database...</p>}
              {results.map((food) => (
                <LibraryFoodCard key={food.id} food={food} onRefresh={fetchLogs} />
              ))}
              {!loading && search.length > 2 && results.length === 0 && (
                <div className="col-span-full text-center py-20 bg-white/5 rounded-[40px] border border-dashed border-white/10">
                  <p className="text-muted-foreground text-lg mb-6">No matching foods found in our database.</p>
                  <AddCustomFoodModal onSuccess={fetchLogs} trigger={
                    <Button className="rounded-2xl h-14 px-8 orange-glow font-black text-lg">CREATE "{search.toUpperCase()}"</Button>
                  } />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}

interface MealSlotCardProps {
  slot: { id: string; icon: string; time: string }
  logs: MealLog[]
  calories: number
  onRefresh: () => void
  onDelete: (id: string) => void
}

function MealSlotCard({ slot, logs, calories, onRefresh, onDelete }: MealSlotCardProps) {
  return (
    <Card className="group rounded-[35px] border-white/5 bg-card/20 hover:bg-card/30 transition-all duration-300 overflow-hidden">
      <div className="p-8">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-2xl bg-white/5 flex items-center justify-center text-3xl shadow-xl border border-white/5">
              {slot.icon}
            </div>
            <div>
              <h3 className="text-2xl font-black text-white tracking-tight uppercase">{slot.id}</h3>
              <div className="flex items-center gap-2 text-muted-foreground font-bold text-xs uppercase tracking-widest">
                <Clock className="h-3 w-3" /> {slot.time}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-black text-white">{calories}</div>
            <div className="text-[10px] text-muted-foreground uppercase font-black tracking-widest">Kcal consumed</div>
          </div>
        </div>

        <div className="space-y-4">
          {logs.map((log) => (
            <div key={log.id} className="space-y-2 group/log">
              <div className="flex items-center justify-between">
                <div className="text-[10px] font-black text-muted-foreground uppercase tracking-widest ml-1">Logged Entry</div>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  onClick={() => onDelete(log.id)}
                  className="h-6 w-6 text-muted-foreground hover:text-destructive opacity-0 group-hover/log:opacity-100 transition-all"
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
              {log.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/5 animate-in fade-in slide-in-from-left-4">
                  <div className="flex items-center gap-3">
                    <div className="h-2 w-2 rounded-full bg-primary" />
                    <div>
                      <span className="font-bold text-white">{item.food_item?.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground italic">{Math.round(item.quantity * (item.serving_unit?.grams_equivalent || 1))}g</span>
                    </div>
                  </div>
                  <span className="font-black text-primary">+{Math.round(item.calories_total || 0)}</span>
                </div>
              ))}
            </div>
          ))}

          <LogMealModal 
            initialMealType={slot.id} 
            onSuccess={onRefresh}
            trigger={
              <button className="w-full p-4 rounded-2xl border-2 border-dashed border-white/5 text-muted-foreground hover:border-primary/50 hover:text-primary transition-all flex items-center justify-center gap-2 font-bold group">
                <Plus className="h-5 w-5 group-hover:scale-125 transition-transform" /> ADD TO {slot.id.toUpperCase()}
              </button>
            }
          />
        </div>
      </div>
    </Card>
  )
}

function LibraryFoodCard({ food, onRefresh }: { food: FoodItem, onRefresh: () => void }) {
  return (
    <Card className="rounded-[30px] border-white/5 bg-card/20 hover:bg-card/40 transition-all group overflow-hidden shadow-xl">
      <CardContent className="p-8">
        <div className="flex justify-between items-start mb-6">
          <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
            <Utensils className="h-7 w-7 text-primary" />
          </div>
          <div className="text-right">
            <div className="text-3xl font-black text-white leading-none">{food.calories_per_100g}</div>
            <div className="text-[10px] text-muted-foreground uppercase font-black tracking-widest mt-1">kcal / 100g</div>
          </div>
        </div>
        
        <div className="mb-8">
          <h3 className="text-xl font-black text-white tracking-tight mb-1 group-hover:text-primary transition-colors uppercase">
            {food.name}
          </h3>
          <p className="text-sm text-muted-foreground italic font-medium">{food.name_malayalam || food.category}</p>
        </div>

        <div className="flex items-center gap-4">
          <LogMealModal 
            preSelectedFood={food} 
            onSuccess={onRefresh}
            trigger={
              <Button className="flex-1 h-12 rounded-2xl bg-white/5 border border-white/10 hover:bg-primary hover:text-white hover:border-transparent transition-all font-black text-xs tracking-widest uppercase">
                ADD TO LOG
              </Button>
            }
          />
          <Button variant="ghost" size="icon" className="h-12 w-12 rounded-2xl bg-white/5 border border-white/5">
            <Info className="h-5 w-5 text-muted-foreground" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function MacroProgress({ label, value, target, color }: { label: string, value: number, target: number, color: string }) {
  const percentage = Math.min((value / target) * 100, 100)
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-white">{Math.round(value)}g <span className="text-muted-foreground text-[8px]">/ {target}g</span></span>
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
