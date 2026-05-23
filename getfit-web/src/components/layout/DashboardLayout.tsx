import { useEffect } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useAuthStore } from '@/store/authStore'
import { getMe } from '@/api/auth'
import { 
  LayoutDashboard, 
  Dumbbell, 
  Utensils, 
  Scale, 
  LogOut, 
  Bell,
  User as UserIcon,
  Target,
  History,
  Settings,
  ChevronRight,
  Flame
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

interface DashboardLayoutProps {
  children: React.ReactNode
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const { user, token, setUser, logout } = useAuthStore()
  const navigate = useNavigate()

  useEffect(() => {
    if (token && (!user || !user.name)) {
      getMe()
        .then((fetchedUser) => {
          setUser(fetchedUser)
        })
        .catch((err) => {
          console.error("Failed to fetch user profile:", err)
          if (err.response?.status === 401) {
            logout()
            navigate({ to: '/login' })
          }
        })
    }
  }, [token, user, setUser, logout, navigate])

  const handleLogout = () => {
    logout()
    navigate({ to: '/login' })
  }

  const navItems = [
    { label: 'Dashboard', icon: LayoutDashboard, to: '/' },
    { label: 'Workouts', icon: Dumbbell, to: '/workouts' },
    { label: 'Nutrition', icon: Utensils, to: '/nutrition' },
    { label: 'Progress', icon: Scale, to: '/weight' },
    { label: 'Goals', icon: Target, to: '/goals' },
    { label: 'History', icon: History, to: '/history' },
    { label: 'Settings', icon: Settings, to: '/settings' },
  ]

  // Use first name from user store, fall back to generic 'User'
  const displayName = user?.name ? user.name.split(' ')[0] : 'User'
  const displayInitial = displayName[0].toUpperCase() || 'U'

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white flex font-sans">
      {/* Sidebar - Desktop */}
      <aside 
        className="w-[280px] border-r border-white/5 bg-[#121212] h-screen sticky top-0 flex-col shrink-0 overflow-y-auto hidden md:flex"
      >
        <div className="p-6">
          <Link to="/" className="flex items-center gap-3">
            <div className="h-10 w-10 bg-[#FF6B00] rounded-xl flex items-center justify-center shadow-[0_0_15px_rgba(255,107,0,0.5)]">
              <Dumbbell className="h-6 w-6 text-white" />
            </div>
            <span className="text-2xl font-extrabold tracking-tight text-white">GetFit</span>
          </Link>
        </div>

        <nav className="flex-1 px-4 py-4 space-y-1">
          {navItems.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              activeProps={{ 
                className: 'bg-[#FF6B00]/10 text-[#FF6B00] shadow-[inset_4px_0_10px_rgba(255,107,0,0.2)] drop-shadow-[0_0_8px_rgba(255,107,0,0.5)] border-l-[3px] border-[#FF6B00]' 
              }}
              inactiveProps={{
                className: 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
              }}
              className="flex items-center gap-3 px-4 py-3.5 rounded-xl transition-all duration-200 border-l-[3px] border-transparent"
            >
              <item.icon className="h-5 w-5" />
              <span className="font-medium text-sm">{item.label}</span>
            </Link>
          ))}
        </nav>

        <div className="px-4 py-2 mt-auto">
          <div className="bg-[#0a0a0a] border border-white/5 rounded-xl p-4 relative overflow-hidden group">
            <div className="flex items-center gap-2 mb-3">
              <Flame className="h-4 w-4 text-[#FF6B00]" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">Weekly Goal</span>
            </div>
            <div className="flex items-end gap-2 mb-1">
              <span className="text-3xl font-black text-white leading-none">4</span>
              <span className="text-lg text-zinc-500 font-bold leading-none mb-1">/ 6</span>
            </div>
            <p className="text-xs text-zinc-400 mb-4 font-medium">Workouts Completed</p>
            <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
              <div className="h-full bg-[#FF6B00] w-[66%] rounded-full shadow-[0_0_10px_rgba(255,107,0,0.8)] relative">
                <div className="absolute inset-0 bg-gradient-to-r from-transparent to-white/30" />
              </div>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-white/5 space-y-3">
          <div className="flex items-center justify-between px-3 py-3 rounded-xl bg-[#0a0a0a] border border-white/5 cursor-pointer">
            <div className="flex items-center gap-3">
              <Avatar className="h-10 w-10 border border-white/10">
                <AvatarFallback className="bg-zinc-800 text-[#FF6B00] font-bold">
                  {displayInitial}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-white">Hi, {displayName} 👋</span>
                <span className="text-xs text-zinc-400">Keep pushing!</span>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-zinc-500" />
          </div>
          <Button 
            variant="ghost" 
            onClick={handleLogout}
            className="w-full justify-start gap-3 text-zinc-500 hover:text-red-400 hover:bg-red-400/10 transition-colors rounded-xl"
          >
            <LogOut className="h-5 w-5" />
            <span>Logout</span>
          </Button>
        </div>
      </aside>

      {/* Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-screen relative">
        {/* Header - Desktop & Mobile */}
        <header className="flex items-center justify-between md:justify-end px-6 py-4 border-b border-white/5 bg-[#121212]/80 backdrop-blur-xl sticky top-0 z-10 shrink-0">
          <div className="md:hidden flex items-center gap-2">
            <div className="h-8 w-8 bg-[#FF6B00] rounded-lg flex items-center justify-center shadow-[0_0_10px_rgba(255,107,0,0.5)]">
              <Dumbbell className="h-5 w-5 text-white" />
            </div>
            <span className="text-xl font-bold tracking-tight text-white">GetFit</span>
          </div>
          
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" className="relative text-zinc-400 hover:text-white rounded-full hover:bg-white/10">
              <Bell className="h-5 w-5 drop-shadow-[0_0_8px_rgba(255,107,0,0.8)] text-[#FF6B00]" />
              <span className="absolute top-2 right-2 h-2 w-2 bg-[#FF6B00] rounded-full shadow-[0_0_8px_rgba(255,107,0,0.8)]" />
            </Button>
            <div className="hidden md:flex items-center gap-3 pl-4 border-l border-white/10">
              <span className="text-sm font-medium text-zinc-300">Hi, {displayName} 👋</span>
              <Avatar className="h-9 w-9 border-[3px] border-[#FF6B00] shadow-[0_0_15px_rgba(255,107,0,0.4)]">
                <AvatarFallback className="bg-zinc-800 text-white font-bold">{displayInitial}</AvatarFallback>
              </Avatar>
            </div>
            <div className="md:hidden flex items-center">
               <Avatar className="h-8 w-8 border-2 border-[#FF6B00] shadow-[0_0_10px_rgba(255,107,0,0.4)]">
                <AvatarFallback className="bg-zinc-800 text-white text-xs">{displayInitial}</AvatarFallback>
              </Avatar>
            </div>
          </div>
        </header>

        {/* Main Body */}
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="max-w-6xl mx-auto w-full pb-24 md:pb-0">
            {children}
          </div>
        </main>

        {/* Mobile Navigation */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 border-t border-white/5 bg-[#121212]/90 backdrop-blur-2xl px-6 py-3 flex justify-between items-center z-50">
          {navItems.slice(0, 4).map((item) => (
            <Link
              key={item.label}
              to={item.to}
              activeProps={{ className: 'text-[#FF6B00] scale-110 drop-shadow-[0_0_8px_rgba(255,107,0,0.6)]' }}
              className="flex flex-col items-center gap-1 text-zinc-500 transition-all duration-300"
            >
              <item.icon className="h-6 w-6" />
              <span className="text-[10px] font-medium">{item.label}</span>
            </Link>
          ))}
          <button 
            onClick={() => navigate({ to: '/profile' })}
            className="flex flex-col items-center gap-1 text-zinc-500 transition-all"
          >
            <UserIcon className="h-6 w-6" />
            <span className="text-[10px] font-medium">Profile</span>
          </button>
        </nav>
      </div>
    </div>
  )
}

