import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { AxiosError } from 'axios'
import { useAuthStore } from '@/store/authStore'
import { useToast } from '@/hooks/use-toast'
import { login as loginApi, getMe } from '@/api/auth'
import { 
  Dumbbell, 
  Flame, 
  Activity, 
  Utensils, 
  Calendar, 
  Trophy, 
  Mail, 
  Lock, 
  Eye, 
  EyeOff 
} from 'lucide-react'

// Validation schema matching requested specs
const formSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
})

type FormData = z.infer<typeof formSchema>

export const Route = createFileRoute('/login')({
  component: LoginPage,
})

function LoginPage() {
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const { login } = useAuthStore()
  const navigate = useNavigate()
  const { toast } = useToast()

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  })

  async function onSubmit(values: FormData) {
    setIsLoading(true)
    try {
      // 1. Get Token
      const response = await loginApi(values.email, values.password)
      const token = response.access_token
      
      // 2. Fetch User Info (since /token doesn't return user info)
      localStorage.setItem("token", token)
      const user = await getMe()
      
      // 3. Save to Zustand store
      login(user, token)
      
      toast({
        title: "Welcome back!",
        description: `Successfully logged in as ${user.name} 🔥`,
      })

      navigate({ to: "/" })
    } catch (error: unknown) {
      localStorage.removeItem("token")
      const message = error instanceof AxiosError 
        ? error.response?.data?.detail 
        : "Invalid email or password"
      toast({
        variant: "destructive",
        title: "Login failed",
        description: message,
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 font-sans antialiased text-white relative overflow-hidden flex items-center justify-center px-4 py-12 md:p-8 lg:p-16">
      
      {/* Absolute positioned glow gradients */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-theme-orange/5 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute -top-40 -right-40 w-[500px] h-[500px] bg-theme-orange/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute -bottom-40 -left-40 w-[500px] h-[500px] bg-orange-600/5 rounded-full blur-[140px] pointer-events-none" />

      {/* Main Container */}
      <div className="w-full max-w-7xl mx-auto z-10 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        
        {/* Left Column: Marketing copy & feature highlights */}
        <div className="lg:col-span-7 space-y-10 flex flex-col justify-center">
          
          {/* Logo Area */}
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-theme-orange flex items-center justify-center shadow-lg shadow-theme-orange/20">
              <Dumbbell className="h-5.5 w-5.5 text-white" />
            </div>
            <span className="text-2xl font-bold text-white tracking-tight">GetFit</span>
          </div>

          {/* Core Content */}
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-theme-orange/10 border border-theme-orange/20">
              <Flame className="h-4 w-4 text-theme-orange fill-theme-orange/20 animate-pulse" />
              <span className="text-[10px] font-black text-theme-orange tracking-widest uppercase">STRONGER EVERYDAY</span>
            </div>
            
            <h1 className="text-4xl md:text-6xl font-extrabold text-white tracking-tight leading-[1.05]">
              Your <span className="text-theme-orange">Kerala</span> Fitness Journey
            </h1>
            
            <p className="text-zinc-400 text-lg md:text-xl font-medium max-w-xl leading-relaxed">
              Track workouts, log your puttu and fish curry, and crush your goals — built for the way you actually eat and train.
            </p>
          </div>

          {/* Translucent Features Cards */}
          <div className="space-y-4 max-w-2xl">
            <FeatureCard 
              icon={Activity}
              title="Weight Tracking"
              description="Daily logs with trend charts and goal setting"
            />
            <FeatureCard 
              icon={Utensils}
              title="Kerala Food Database"
              description="Count in pieces, ladles, and cups — not grams"
            />
            <FeatureCard 
              icon={Calendar}
              title="Workout Logging"
              description="Log sets, reps, and weights with exercise library"
            />
          </div>

          {/* Bottom Badge */}
          <div className="self-start">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10">
              <Trophy className="h-4 w-4 text-theme-orange" />
              <span className="text-xs font-semibold text-zinc-300">
                Stay consistent. See progress. <span className="text-theme-orange font-bold">Be unstoppable.</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Floating Glassmorphic Login Card */}
        <div className="lg:col-span-5 flex items-center justify-center">
          <div className="w-full max-w-md bg-zinc-900/40 backdrop-blur-xl border border-white/5 hover:border-theme-orange/20 hover:shadow-[0_0_50px_rgba(255,107,0,0.1)] transition-all duration-500 rounded-[32px] p-8 md:p-10 shadow-2xl relative overflow-hidden">
            
            {/* Soft inner glow card decoration */}
            <div className="absolute -top-10 -right-10 w-24 h-24 bg-theme-orange/10 rounded-full blur-2xl pointer-events-none" />

            {/* Card Header */}
            <div className="flex flex-col items-center text-center mb-8 relative">
              <div className="relative mb-4">
                <div className="absolute inset-0 bg-theme-orange/20 rounded-full blur-xl scale-150 animate-pulse" />
                <div className="relative h-14 w-14 rounded-2xl bg-theme-orange flex items-center justify-center shadow-lg shadow-theme-orange/30">
                  <Dumbbell className="h-7 w-7 text-white" />
                </div>
              </div>
              <h2 className="text-2xl font-extrabold text-white tracking-tight">
                Welcome <span className="text-theme-orange">back</span>
              </h2>
              <p className="text-zinc-400 text-sm mt-2">
                Enter your credentials to access your dashboard.
              </p>
            </div>

            {/* Login Form */}
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
              
              {/* Email Input */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-medium tracking-widest text-zinc-500 uppercase">EMAIL</label>
                </div>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-500 focus-within:text-theme-orange transition-colors" />
                  <input
                    type="email"
                    placeholder="me@example.com"
                    className="w-full bg-zinc-950/60 border border-white/10 rounded-xl py-3.5 pl-12 pr-4 text-white focus:ring-2 focus:ring-theme-orange/40 focus:border-theme-orange/40 outline-none transition-all placeholder-zinc-600 text-sm"
                    {...register("email")}
                  />
                </div>
                {errors.email && (
                  <p className="text-red-500 text-xs font-bold mt-1 pl-1 animate-pulse">
                    {errors.email.message}
                  </p>
                )}
              </div>

              {/* Password Input */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-medium tracking-widest text-zinc-500 uppercase">PASSWORD</label>
                  <Link to="/login" className="text-[10px] font-black tracking-widest text-theme-orange hover:text-orange-400 transition-colors uppercase">
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-500 focus-within:text-theme-orange transition-colors" />
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    className="w-full bg-zinc-950/60 border border-white/10 rounded-xl py-3.5 pl-12 pr-12 text-white focus:ring-2 focus:ring-theme-orange/40 focus:border-theme-orange/40 outline-none transition-all placeholder-zinc-600 text-sm"
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white transition-colors"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-red-500 text-xs font-bold mt-1 pl-1 animate-pulse">
                    {errors.password.message}
                  </p>
                )}
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-14 rounded-2xl bg-gradient-to-r from-orange-500 to-theme-orange hover:from-theme-orange hover:to-orange-600 transition-all font-semibold text-white shadow-lg hover:shadow-theme-orange/20 flex items-center justify-center gap-2 group hover:scale-[1.01]"
              >
                {isLoading ? "Signing in..." : "Sign in →"}
              </button>
            </form>

            {/* Divider */}
            <div className="relative my-8 flex items-center">
              <div className="flex-grow border-t border-white/5" />
              <span className="flex-shrink mx-4 text-xs font-black text-zinc-600 uppercase tracking-widest">OR</span>
              <div className="flex-grow border-t border-white/5" />
            </div>

            {/* Footer Links */}
            <div className="text-center text-sm font-medium text-zinc-400">
              Don't have an account?{" "}
              <Link to="/register" className="text-theme-orange hover:text-orange-400 font-bold transition-colors">
                Create one now
              </Link>
            </div>

          </div>
        </div>

      </div>
    </div>
  )
}

interface FeatureCardProps {
  icon: React.ElementType
  title: string
  description: string
}

function FeatureCard({ icon: Icon, title, description }: FeatureCardProps) {
  return (
    <div className="flex items-start gap-4 p-5 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-theme-orange/30 hover:shadow-[0_0_20px_rgba(255,107,0,0.03)] transition-all duration-300 group">
      <div className="h-12 w-12 rounded-xl bg-theme-orange/10 flex items-center justify-center border border-theme-orange/15 group-hover:bg-theme-orange/15 group-hover:border-theme-orange/25 transition-all shrink-0">
        <Icon className="h-5.5 w-5.5 text-theme-orange" />
      </div>
      <div>
        <h3 className="font-semibold text-white text-base mb-0.5 group-hover:text-theme-orange transition-colors tracking-tight">{title}</h3>
        <p className="text-zinc-400 text-sm leading-relaxed">{description}</p>
      </div>
    </div>
  )
}
