import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";

/** Renders one page inside a router, which its links need. */
export async function renderPage(page: () => ReactNode, address = "/") {
  const router = createRouter({
    routeTree: createRootRoute({ component: page }),
    history: createMemoryHistory({ initialEntries: [address] }),
  });
  // Loaded first, so the page is there at once.
  await router.load();
  return render(<RouterProvider router={router as never} />);
}
