import { Link, useNavigate } from '@tanstack/react-router'
import { useAuthStore } from '@/store/authStore'
import { 
  LayoutDashboard, 
  Dumbbell, 
  Utensils, 
  Scale, 
  LogOut, 
  Bell,
  User as UserIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

interface DashboardLayoutProps {
  children: React.ReactNode
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate({ to: '/login' })
  }

  const navItems = [
    { label: 'Dashboard', icon: LayoutDashboard, to: '/' },
    { label: 'Workouts', icon: Dumbbell, to: '/workouts' },
    { label: 'Nutrition', icon: Utensils, to: '/nutrition' },
    { label: 'Progress', icon: Scale, to: '/weight' },
  ]

  return (
    <div className="min-h-screen bg-background text-foreground flex premium-gradient-bg">
      {/* Sidebar - Using a very explicit hidden/flex toggle */}
      <aside 
        className="w-64 border-r border-white/5 bg-card/30 backdrop-blur-xl h-screen sticky top-0 flex-col shrink-0 overflow-y-auto hidden md:flex"
        style={{ display: window.innerWidth >= 768 ? 'flex' : undefined }}
      >
        <div className="p-6">
          <Link to="/" className="flex items-center gap-2">
            <div className="h-8 w-8 bg-primary rounded-lg flex items-center justify-center orange-glow">
              <Dumbbell className="h-5 w-5 text-white" />
            </div>
            <span className="text-xl font-bold tracking-tight text-white">GetFit</span>
          </Link>
        </div>

        <nav className="flex-1 px-4 py-4 space-y-2">
          {navItems.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              activeProps={{ className: 'bg-primary/10 text-primary border-primary/20' }}
              className="flex items-center gap-3 px-4 py-3 rounded-xl text-muted-foreground hover:bg-white/5 transition-all duration-200"
            >
              <item.icon className="h-5 w-5" />
              <span className="font-medium">{item.label}</span>
            </Link>
          ))}
        </nav>

        <div className="p-4 border-t border-white/5 mt-auto">
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-white/5 mb-4">
            <Avatar className="h-10 w-10 border-2 border-primary/20">
              <AvatarFallback className="bg-primary/10 text-primary font-bold">
                {user?.name?.[0] || 'U'}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col overflow-hidden">
              <span className="text-sm font-semibold truncate text-white">{user?.name || 'User'}</span>
              <span className="text-[10px] text-muted-foreground truncate uppercase tracking-tighter font-bold">Elite Member</span>
            </div>
          </div>
          <Button 
            variant="ghost" 
            onClick={handleLogout}
            className="w-full justify-start gap-3 text-muted-foreground hover:text-destructive transition-colors rounded-xl"
          >
            <LogOut className="h-5 w-5" />
            <span>Logout</span>
          </Button>
        </div>
      </aside>

      {/* Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-screen">
        {/* Mobile Header */}
        <header className="md:hidden flex items-center justify-between px-6 py-4 border-b border-white/5 bg-card/30 backdrop-blur-xl shrink-0">
          <Link to="/" className="flex items-center gap-2">
            <div className="h-8 w-8 bg-primary rounded-lg flex items-center justify-center">
              <Dumbbell className="h-5 w-5 text-white" />
            </div>
            <span className="text-xl font-bold tracking-tight text-white">GetFit</span>
          </Link>
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="relative text-white">
              <Bell className="h-5 w-5" />
              <span className="absolute top-2 right-2 h-2 w-2 bg-primary rounded-full" />
            </Button>
            <Avatar className="h-8 w-8 border border-primary/20">
              <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
            </Avatar>
          </div>
        </header>

        {/* Main Body */}
        <main className="flex-1 overflow-y-auto p-6 md:p-10">
          <div className="max-w-7xl mx-auto w-full pb-24 md:pb-0">
            {children}
          </div>
        </main>

        {/* Mobile Navigation */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 border-t border-white/5 bg-card/80 backdrop-blur-2xl px-6 py-3 flex justify-between items-center z-50">
          {navItems.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              activeProps={{ className: 'text-primary scale-110' }}
              className="flex flex-col items-center gap-1 text-muted-foreground transition-all duration-300"
            >
              <item.icon className="h-6 w-6" />
              <span className="text-[10px] font-medium">{item.label}</span>
            </Link>
          ))}
          <button 
            onClick={() => navigate({ to: '/profile' })}
            className="flex flex-col items-center gap-1 text-muted-foreground transition-all"
          >
            <UserIcon className="h-6 w-6" />
            <span className="text-[10px] font-medium">Profile</span>
          </button>
        </nav>
      </div>
    </div>
  )
}
