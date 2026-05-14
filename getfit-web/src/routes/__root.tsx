import { createRootRoute, Outlet } from '@tanstack/react-router'
// import { TanStackRouterDevtools } from '@tanstack/router-devtools'
import { Toaster } from "@/components/ui/toaster"

export const Route = createRootRoute({
  component: () => (
    <>
      <div className="min-h-screen bg-background font-sans antialiased">
        <Outlet />
      </div>
      <Toaster />
      {/* {import.meta.env.DEV && <TanStackRouterDevtools />} */}
    </>
  ),
})
