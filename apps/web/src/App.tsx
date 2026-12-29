import { RouterProvider, type RouterHistory } from "@tanstack/react-router";
import { useState } from "react";
import { AuthProvider } from "./auth/auth.tsx";
import { createAppRouter } from "./router.tsx";
import { SyncProvider } from "./shell/sync.tsx";
import { ThemeProvider } from "./theme/ThemeProvider.tsx";

export function App({ history }: { history?: RouterHistory }) {
  const [router] = useState(() => createAppRouter(history));
  return (
    <ThemeProvider>
      <AuthProvider>
        <SyncProvider>
          <RouterProvider router={router} />
        </SyncProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
