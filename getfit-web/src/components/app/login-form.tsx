import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { AxiosError } from "axios"
import { useNavigate } from "@tanstack/react-router"
import { useAuthStore } from "@/store/authStore"
import { Button } from "@/components/ui/button"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { useToast } from "@/hooks/use-toast"
import { login as loginApi, getMe } from "@/api/auth"

const formSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
})

export function LoginForm() {
  const [isLoading, setIsLoading] = React.useState(false)
  const { login } = useAuthStore()
  const navigate = useNavigate()
  const { toast } = useToast()

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  })

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setIsLoading(true)
    try {
      // 1. Get Token
      const response = await loginApi(values.email, values.password)
      const token = response.access_token
      
      // 2. Fetch User Info (since /token doesn't return user)
      localStorage.setItem("token", token) // Set temporary token for getMe
      const user = await getMe()
      
      // 3. Save to Store
      login(user, token)
      
      toast({
        title: "Welcome back!",
        description: `Successfully logged in as ${user.name}`,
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
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Email Address</FormLabel>
              <FormControl>
                <Input placeholder="name@example.com" className="bg-white/5 border-white/10 h-12 rounded-xl focus:ring-primary" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-muted-foreground uppercase text-[10px] font-bold tracking-widest">Password</FormLabel>
              <FormControl>
                <PasswordInput placeholder="••••••••" className="bg-white/5 border-white/10 h-12 rounded-xl focus:ring-primary" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" className="w-full h-14 rounded-2xl text-lg font-bold orange-glow mt-4" disabled={isLoading}>
          {isLoading ? "Logging in..." : "Login"}
        </Button>
      </form>
    </Form>
  )
}
