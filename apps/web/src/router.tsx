import {
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
  type RouterHistory,
} from "@tanstack/react-router";
import { FoodPage, FriendsPage, GymPage, NotFoundPage, ProgressPage } from "./routes/pages.tsx";
import { AppShell } from "./shell/AppShell.tsx";

// Code-based routes: four sections under one shell. Each section grows its own
// child routes as its feature lands.
const rootRoute = createRootRoute({ component: AppShell, notFoundComponent: NotFoundPage });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/food" });
  },
});

const foodRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/food",
  component: FoodPage,
});
const gymRoute = createRoute({ getParentRoute: () => rootRoute, path: "/gym", component: GymPage });
const progressRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/progress",
  component: ProgressPage,
});
const friendsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/friends",
  component: FriendsPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  foodRoute,
  gymRoute,
  progressRoute,
  friendsRoute,
]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, ...(history ? { history } : {}) });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
