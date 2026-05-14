import { createFileRoute, Link } from '@tanstack/react-router'
import { LoginForm } from '@/components/app/login-form'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dumbbell } from 'lucide-react'

export const Route = createFileRoute('/login')({
  component: () => (
    <div className="flex min-h-screen items-center justify-center p-4 relative overflow-hidden premium-gradient-bg">
      <div className="w-full max-w-md z-10 space-y-8">
        <div className="flex flex-col items-center">
          <div className="h-16 w-16 rounded-2xl bg-primary flex items-center justify-center shadow-2xl orange-glow mb-6">
            <Dumbbell className="h-8 w-8 text-white" />
          </div>
          <h1 className="text-4xl font-black text-white tracking-tighter">GETFIT</h1>
          <p className="text-muted-foreground mt-2 font-medium italic">Transform your lifestyle, the Kerala way.</p>
        </div>

        <Card className="glass-card rounded-3xl border-white/5 shadow-2xl">
          <CardHeader className="space-y-1 pt-8">
            <CardTitle className="text-3xl font-bold text-white tracking-tight text-center">Login</CardTitle>
            <CardDescription className="text-muted-foreground text-center">
              Welcome back! Please enter your details.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-8">
            <LoginForm />
            <div className="mt-8 text-center text-sm">
              <span className="text-muted-foreground">New to GetFit? </span>
              <Link to="/register" className="text-primary hover:text-primary/80 font-bold transition-colors">
                Create an account
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
      
      {/* Decorative Glow */}
      <div className="absolute top-1/4 -left-20 h-64 w-64 bg-primary/20 blur-[120px] rounded-full" />
      <div className="absolute bottom-1/4 -right-20 h-64 w-64 bg-accent/10 blur-[120px] rounded-full" />
    </div>
  ),
})
