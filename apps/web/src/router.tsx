import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
  type RouterHistory,
} from "@tanstack/react-router";
import { FoodPage, FriendsPage, NotFoundPage, ProgressPage } from "./routes/pages.tsx";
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
// Gym home and workout logging (#25): loaded on demand (Dexie + catalog).
const gymRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym",
  component: lazyRouteComponent(() => import("./routes/gym-home.tsx"), "GymHomePage"),
});
const workoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/workout",
  component: lazyRouteComponent(() => import("./routes/workouts.tsx"), "WorkoutPage"),
});
// Gym mode (#26): one exercise at a time, big steppers, wake lock. Its own chunk.
const gymModeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/mode",
  component: lazyRouteComponent(() => import("./routes/gym-mode.tsx"), "GymModePage"),
});
const workoutDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/workouts/$sessionId",
  component: lazyRouteComponent(() => import("./routes/workouts.tsx"), "WorkoutDetailRoute"),
});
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

// Component gallery (#21): every component in every theme. Not in the nav, and
// loaded on demand so it doesn't add to the app's first download.
const designRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/design",
  component: lazyRouteComponent(() => import("./routes/gallery.tsx"), "GalleryPage"),
});

// Data on this device (#22): linked from Friends, loaded on demand (Dexie + catalog).
const dataRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/data",
  component: lazyRouteComponent(() => import("./routes/data.tsx"), "DataPage"),
});

// Profile and targets (#23): onboarding for new users, loaded on demand (Dexie).
const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profile",
  component: lazyRouteComponent(() => import("./routes/profile.tsx"), "ProfilePage"),
});

// Exercise library (#24): list, detail and new custom exercise, loaded on demand
// (muscle map + catalog). One module serves all three.
const exercisesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/exercises",
  component: lazyRouteComponent(() => import("./routes/exercises.tsx"), "ExerciseLibraryPage"),
});
const newExerciseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/exercises/new",
  component: lazyRouteComponent(() => import("./routes/exercises.tsx"), "NewExercisePage"),
});
const exerciseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/exercises/$exerciseId",
  component: lazyRouteComponent(() => import("./routes/exercises.tsx"), "ExerciseDetailRoute"),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  foodRoute,
  gymRoute,
  progressRoute,
  friendsRoute,
  designRoute,
  dataRoute,
  profileRoute,
  exercisesRoute,
  newExerciseRoute,
  exerciseRoute,
  workoutRoute,
  workoutDetailRoute,
  gymModeRoute,
]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, ...(history ? { history } : {}) });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
