import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useCallback } from 'react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Search, Plus, Utensils, Info, Clock, PieChart, Trash2, Pencil, Sunrise, Coffee, Soup, Moon } from 'lucide-react'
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
  { id: 'Breakfast', icon: Sunrise, time: '07:00 AM', color: 'text-orange-400', bg: 'bg-orange-400/10' },
  { id: 'Morning Snack', icon: Coffee, time: '11:00 AM', color: 'text-yellow-400', bg: 'bg-yellow-400/10' },
  { id: 'Lunch', icon: Soup, time: '01:30 PM', color: 'text-green-400', bg: 'bg-green-400/10' },
  { id: 'Evening Snack', icon: Coffee, time: '04:30 PM', color: 'text-blue-400', bg: 'bg-blue-400/10' },
  { id: 'Dinner', icon: Moon, time: '08:30 PM', color: 'text-indigo-400', bg: 'bg-indigo-400/10' },
]

function NutritionPage() {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<FoodItem[]>([])
  const [loading, setLoading] = useState(false)
  const [logs, setLogs] = useState<MealLog[]>([])
  const [activeTab, setActiveTab] = useState('daily') // 'daily' or 'library'
  const [dailyCalorieGoal, setDailyCalorieGoal] = useState(2400)
  const [isEditingGoal, setIsEditingGoal] = useState(false)
  const [tempGoal, setTempGoal] = useState(2400)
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

  const handleGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setDailyCalorieGoal(tempGoal)
    setIsEditingGoal(false)
  }

  return (
    <DashboardLayout>
      <div className="space-y-10 min-h-screen pb-20">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div className="space-y-1">
            <h1 className="text-4xl font-black tracking-tight text-white uppercase">NUTRITION</h1>
            <p className="text-[#a1a1aa] italic font-medium">Fueled by tradition, tracked with precision.</p>
          </div>
          <div className="flex bg-[#18181b] p-1 rounded-full gap-1 w-full md:w-auto border border-white/5">
            <Button 
              onClick={() => setActiveTab('daily')}
              className={`flex-1 md:flex-none rounded-full h-10 px-6 font-bold transition-all ${activeTab === 'daily' ? 'bg-[#FF6B00] text-white hover:bg-[#e66000]' : 'bg-transparent text-[#a1a1aa] hover:text-white hover:bg-white/5'}`}
            >
              Daily Log
            </Button>
            <Button 
              onClick={() => setActiveTab('library')}
              className={`flex-1 md:flex-none rounded-full h-10 px-6 font-bold transition-all ${activeTab === 'library' ? 'bg-[#FF6B00] text-white hover:bg-[#e66000]' : 'bg-transparent text-[#a1a1aa] hover:text-white hover:bg-white/5'}`}
            >
              Library
            </Button>
          </div>
        </header>

        {activeTab === 'daily' ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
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

            <div className="space-y-6">
              <Card className="rounded-2xl border-white/5 bg-[#121212] p-6 shadow-xl">
                <div className="space-y-8">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-black text-white uppercase tracking-tight">Today's Summary</h3>
                    <PieChart className="text-[#FF6B00] h-5 w-5" />
                  </div>
                  
                  <div className="flex flex-col items-center py-4">
                    <div className="relative h-48 w-48 flex items-center justify-center">
                      <svg className="h-full w-full -rotate-90">
                        <circle cx="96" cy="96" r="88" className="stroke-zinc-800 fill-none stroke-[12]" />
                        <circle 
                          cx="96" cy="96" r="88" 
                          className="stroke-[#FF6B00] fill-none stroke-[12] transition-all duration-1000 ease-out" 
                          strokeDasharray={552}
                          strokeDashoffset={552 - (552 * Math.min(totalCalories / dailyCalorieGoal, 1))}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute flex flex-col items-center justify-center w-full h-full">
                        <span className="text-4xl font-black text-white">{totalCalories}</span>
                        {isEditingGoal ? (
                          <form onSubmit={handleGoalSubmit} className="flex items-center gap-1 mt-1">
                            <span className="text-[10px] text-muted-foreground uppercase font-black">OF</span>
                            <input 
                              type="number" 
                              value={tempGoal} 
                              onChange={(e) => setTempGoal(Number(e.target.value))}
                              className="w-16 bg-zinc-900 border border-zinc-700 rounded text-white text-xs px-1 py-0.5 text-center outline-none focus:border-[#FF6B00]"
                              autoFocus
                              onBlur={handleGoalSubmit}
                            />
                            <span className="text-[10px] text-muted-foreground uppercase font-black">KCAL</span>
                          </form>
                        ) : (
                          <div className="flex items-center gap-1 mt-1 cursor-pointer group" onClick={() => { setIsEditingGoal(true); setTempGoal(dailyCalorieGoal); }}>
                            <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest group-hover:text-white transition-colors">
                              OF {dailyCalorieGoal} KCAL
                            </span>
                            <Pencil className="h-3 w-3 text-muted-foreground group-hover:text-white transition-colors" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <MacroProgress label="PROTEIN" value={logs.reduce((a, l) => a + l.items.reduce((ia, i) => ia + (i.protein_total || 0), 0), 0)} target={150} color="bg-[#FF6B00]" />
                    <MacroProgress label="CARBS" value={logs.reduce((a, l) => a + l.items.reduce((ia, i) => ia + (i.carbs_total || 0), 0), 0)} target={300} color="bg-[#FF6B00]" />
                    <MacroProgress label="FATS" value={logs.reduce((a, l) => a + l.items.reduce((ia, i) => ia + (i.fat_total || 0), 0), 0)} target={65} color="bg-[#FF6B00]" />
                  </div>
                </div>
              </Card>

              <AddCustomFoodModal onSuccess={fetchLogs} trigger={
                <Button className="w-full h-14 rounded-full bg-[#18181b] border border-white/5 hover:bg-zinc-800 transition-all font-bold text-white text-sm tracking-wide flex items-center justify-center">
                  <Plus className="mr-2 h-4 w-4 text-[#FF6B00]" /> ADD CUSTOM FOOD
                </Button>
              } />
            </div>
          </div>
        ) : (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
            <div className="relative group max-w-2xl mx-auto">
              <Search className="absolute left-6 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-[#FF6B00] transition-colors" />
              <input
                type="text"
                placeholder="Search 600+ food items..."
                className="w-full bg-[#121212] border border-zinc-800 rounded-2xl py-4 pl-14 pr-6 focus:ring-2 focus:ring-[#FF6B00]/50 outline-none transition-all text-lg font-medium text-white"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {loading && <p className="col-span-full text-center py-10 text-[#FF6B00] animate-pulse font-black uppercase tracking-widest">Searching Database...</p>}
              {results.map((food) => (
                <LibraryFoodCard key={food.id} food={food} onRefresh={fetchLogs} />
              ))}
              {!loading && search.length > 2 && results.length === 0 && (
                <div className="col-span-full text-center py-20 bg-[#121212] rounded-2xl border border-dashed border-zinc-800">
                  <p className="text-muted-foreground text-lg mb-6">No matching foods found in our database.</p>
                  <AddCustomFoodModal onSuccess={fetchLogs} trigger={
                    <Button className="rounded-full h-12 px-8 bg-[#FF6B00] hover:bg-[#e66000] text-white font-bold text-sm">CREATE "{search.toUpperCase()}"</Button>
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
  slot: { id: string; icon: React.ElementType; time: string; color: string; bg: string }
  logs: MealLog[]
  calories: number
  onRefresh: () => void
  onDelete: (id: string) => void
}

function MealSlotCard({ slot, logs, calories, onRefresh, onDelete }: MealSlotCardProps) {
  const Icon = slot.icon
  return (
    <Card className="group rounded-2xl border-white/5 bg-[#121212] transition-all duration-300">
      <div className="p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <div className={`h-12 w-12 rounded-xl ${slot.bg} flex items-center justify-center`}>
              <Icon className={`h-6 w-6 ${slot.color}`} />
            </div>
            <div>
              <h3 className="text-lg font-black text-white tracking-tight uppercase leading-none mb-1">{slot.id}</h3>
              <div className="text-[#a1a1aa] font-medium text-xs">
                {slot.time}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-3xl font-black text-white leading-none mb-1">{calories}</div>
            <div className="text-[10px] text-[#a1a1aa] uppercase font-bold tracking-wider">KCAL CONSUMED</div>
          </div>
        </div>

        <div className="space-y-3">
          {logs.map((log) => (
            <div key={log.id} className="space-y-2 group/log">
              {log.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/50 border border-white/5">
                  <div className="flex items-center gap-3">
                    <div className="h-1.5 w-1.5 rounded-full bg-[#FF6B00]" />
                    <div>
                      <span className="font-semibold text-white text-sm">{item.food_item?.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{Math.round(item.quantity * (item.serving_unit?.grams_equivalent || 1))}g</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-white">{Math.round(item.calories_total || 0)} kcal</span>
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      onClick={() => onDelete(log.id)}
                      className="h-6 w-6 text-muted-foreground hover:text-red-400 opacity-0 group-hover/log:opacity-100 transition-all"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ))}

          <LogMealModal 
            initialMealType={slot.id} 
            onSuccess={onRefresh}
            trigger={
              <button className="w-full py-3 px-4 mt-2 rounded-xl border border-dashed border-zinc-700 bg-[#0a0a0a] text-[#a1a1aa] hover:bg-zinc-900 hover:text-white transition-all flex items-center justify-center gap-2 font-semibold text-sm">
                + ADD TO {slot.id.toUpperCase()}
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
    <Card className="rounded-2xl border-white/5 bg-[#121212] hover:bg-zinc-900 transition-all group overflow-hidden">
      <CardContent className="p-6">
        <div className="flex justify-between items-start mb-4">
          <div className="h-12 w-12 rounded-xl bg-[#FF6B00]/10 flex items-center justify-center">
            <Utensils className="h-6 w-6 text-[#FF6B00]" />
          </div>
          <div className="text-right">
            <div className="text-2xl font-black text-white leading-none">{food.calories_per_100g}</div>
            <div className="text-[10px] text-[#a1a1aa] uppercase font-bold tracking-widest mt-1">kcal / 100g</div>
          </div>
        </div>
        
        <div className="mb-6">
          <h3 className="text-lg font-black text-white tracking-tight mb-1 uppercase line-clamp-1">
            {food.name}
          </h3>
          <p className="text-xs text-[#a1a1aa] font-medium">{food.name_malayalam || food.category}</p>
        </div>

        <div className="flex items-center gap-3">
          <LogMealModal 
            preSelectedFood={food} 
            onSuccess={onRefresh}
            trigger={
              <Button className="flex-1 h-10 rounded-lg bg-zinc-800 hover:bg-[#FF6B00] text-white transition-all font-bold text-xs tracking-wider uppercase">
                ADD TO LOG
              </Button>
            }
          />
          <Button variant="ghost" size="icon" className="h-10 w-10 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white">
            <Info className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function MacroProgress({ label, value, target, color }: { label: string, value: number, target: number, color: string }) {
  const percentage = Math.min((value / target) * 100, 100)
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest">
        <span className="text-[#a1a1aa]">{label}</span>
        <span className="text-white">{Math.round(value)}G <span className="text-zinc-500">/ {target}G</span></span>
      </div>
      <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
        <div 
          className={`h-full ${color} transition-all duration-1000 ease-out`} 
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  )
}
