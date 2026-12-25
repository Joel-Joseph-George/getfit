import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, type RouterHistory } from "@tanstack/react-router";
import { useState } from "react";
import { AuthProvider } from "./auth/auth.tsx";
import { createAppRouter } from "./router.tsx";
import { SyncProvider } from "./shell/sync.tsx";
import { ThemeProvider } from "./theme/ThemeProvider.tsx";

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // Offline-first: run queries from cache/local data even with no network.
      queries: { networkMode: "offlineFirst", staleTime: 60_000 },
      mutations: { networkMode: "offlineFirst" },
    },
  });
}

export function App({ history }: { history?: RouterHistory }) {
  const [queryClient] = useState(createQueryClient);
  const [router] = useState(() => createAppRouter(history));
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <SyncProvider>
            <RouterProvider router={router} />
          </SyncProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
