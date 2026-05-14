import { createFileRoute } from '@tanstack/react-router'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Scale, Plus, History, TrendingDown } from 'lucide-react'
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip,
  CartesianGrid
} from 'recharts'

export const Route = createFileRoute('/weight')({
  component: WeightPage,
})

const weightHistory = [
  { date: '2024-05-01', weight: 74.2 },
  { date: '2024-05-03', weight: 73.8 },
  { date: '2024-05-05', weight: 73.9 },
  { date: '2024-05-07', weight: 73.5 },
  { date: '2024-05-09', weight: 73.2 },
  { date: '2024-05-11', weight: 72.8 },
  { date: '2024-05-13', weight: 72.5 },
]

function WeightPage() {
  return (
    <DashboardLayout>
      <div className="space-y-8">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Weight Progress</h1>
            <p className="text-muted-foreground">Keep track of your journey to your goal.</p>
          </div>
          <Button className="rounded-full gap-2 px-6 orange-glow">
            <Plus className="h-5 w-5" /> Log Weight
          </Button>
        </header>

        {/* Hero Chart */}
        <Card className="rounded-3xl border-white/5 bg-card/20 backdrop-blur-xl shadow-2xl p-6">
          <div className="h-[300px] md:h-[400px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weightHistory}>
                <defs>
                  <linearGradient id="colorWeight" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ff6600" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#ff6600" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis 
                  dataKey="date" 
                  stroke="rgba(255,255,255,0.3)" 
                  fontSize={12} 
                  tickFormatter={(val) => new Date(val).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                />
                <YAxis 
                  stroke="rgba(255,255,255,0.3)" 
                  fontSize={12} 
                  domain={['dataMin - 1', 'dataMax + 1']}
                />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'rgba(20,20,20,0.8)', borderColor: 'rgba(255,102,0,0.2)', borderRadius: '12px' }}
                  itemStyle={{ color: '#ff6600' }}
                />
                <Area 
                  type="monotone" 
                  dataKey="weight" 
                  stroke="#ff6600" 
                  strokeWidth={3} 
                  fillOpacity={1} 
                  fill="url(#colorWeight)" 
                  animationDuration={2000}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {/* Quick Stats */}
          <Card className="rounded-3xl border-white/5 bg-card/20 p-6 flex flex-col justify-center items-center text-center">
            <TrendingDown className="h-10 w-10 text-green-500 mb-4" />
            <span className="text-muted-foreground uppercase text-xs font-bold tracking-widest mb-1">Total Loss</span>
            <span className="text-4xl font-bold">1.7 kg</span>
          </Card>

          <Card className="rounded-3xl border-white/5 bg-card/20 p-6 flex flex-col justify-center items-center text-center">
            <Scale className="h-10 w-10 text-primary mb-4" />
            <span className="text-muted-foreground uppercase text-xs font-bold tracking-widest mb-1">Current Weight</span>
            <span className="text-4xl font-bold">72.5 kg</span>
          </Card>

          {/* History List */}
          <Card className="md:col-span-2 lg:col-span-1 rounded-3xl border-white/5 bg-card/20 overflow-hidden">
            <CardHeader className="bg-white/5 p-4 border-b border-white/5">
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <History className="h-5 w-5 text-primary" /> History
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y divide-white/5">
                {weightHistory.slice().reverse().map((entry) => (
                  <div key={entry.date} className="flex justify-between items-center p-4 hover:bg-white/5 transition-colors">
                    <div className="flex flex-col">
                      <span className="font-medium">{new Date(entry.date).toLocaleDateString('en-US', { day: 'numeric', month: 'long' })}</span>
                      <span className="text-xs text-muted-foreground italic">Morning log</span>
                    </div>
                    <span className="text-lg font-bold text-primary">{entry.weight} kg</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  )
}
