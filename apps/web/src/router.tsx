import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
  type RouterHistory,
} from "@tanstack/react-router";
import { FoodHomePage } from "./routes/food-home.tsx";
import { GymHomePage } from "./routes/gym-home.tsx";
import { NotFoundPage } from "./routes/pages.tsx";
import { isIsoDate } from "./lib/dates.ts";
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

/** Which day and meal the food screens show; anything unreadable is dropped. */
export interface FoodSearch {
  date?: string;
  meal?: string;
}
/** Add food also opens the editors for the user's own foods (#29), so the plate survives. */
export interface AddFoodSearch extends FoodSearch {
  make?: "food" | "recipe";
  /** The food or recipe to edit; left out for a new one. */
  id?: string;
  /** What to search for, typed on the laptop's diary. */
  q?: string;
}
const addFoodSearch = (raw: Record<string, unknown>): AddFoodSearch => ({
  ...foodSearch(raw),
  ...(raw["make"] === "food" || raw["make"] === "recipe" ? { make: raw["make"] } : {}),
  ...(typeof raw["id"] === "string" ? { id: raw["id"] } : {}),
  ...(raw["q"] !== undefined ? { q: String(raw["q"]) } : {}),
});
const foodSearch = (raw: Record<string, unknown>): FoodSearch => ({
  ...(isIsoDate(raw["date"]) ? { date: raw["date"] } : {}),
  // A slot named "2" arrives as a number.
  ...(raw["meal"] !== undefined ? { meal: String(raw["meal"]) } : {}),
});
// Food diary (#28) and add food: two chunks, so the diary opens without the catalog.
const foodRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/food",
  validateSearch: foodSearch,
  // Food and Gym come with the main file: fetched after it, Food showed over 1 s later on slow 4G.
  component: FoodHomePage,
});
const addFoodRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/food/add",
  validateSearch: addFoodSearch,
  component: lazyRouteComponent(() => import("./routes/food-add.tsx"), "AddFoodPage"),
});
// Week view (#30): the same diary, seven days at a time.
const foodWeekRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/food/week",
  validateSearch: foodSearch,
  component: lazyRouteComponent(() => import("./routes/food-week.tsx"), "FoodWeekPage"),
});
// Gym home and workout logging (#25): loaded on demand (Dexie + catalog).
const gymRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym",
  component: GymHomePage,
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
  component: lazyRouteComponent(() => import("./routes/workout-detail.tsx"), "WorkoutDetailRoute"),
});
const workoutEditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/workouts/$sessionId/edit",
  component: lazyRouteComponent(() => import("./routes/workout-edit.tsx"), "WorkoutEditRoute"),
});
// Workout templates (#27): create and edit; the list is on the Gym home.
const newTemplateRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/templates/new",
  component: lazyRouteComponent(() => import("./routes/templates.tsx"), "TemplateEditorPage"),
});
// A template from a friend's link (#50); the template itself is after the "#".
const sharedTemplateRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/templates/shared",
  component: lazyRouteComponent(() => import("./routes/shared-template.tsx"), "SharedTemplatePage"),
});
// Templates to start from (#102).
const readyTemplatesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/templates/ready",
  component: lazyRouteComponent(() => import("./routes/ready-templates.tsx"), "ReadyTemplatesPage"),
});
const templateRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/gym/templates/$templateId",
  component: lazyRouteComponent(() => import("./routes/templates.tsx"), "TemplateRoute"),
});
// Weight, measurements and charts (#31), loaded on demand (Dexie).
const progressRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/progress",
  component: lazyRouteComponent(() => import("./routes/progress.tsx"), "ProgressPage"),
});
/** Which day a page of Progress shows; anything unreadable is dropped. */
const dateSearch = (raw: Record<string, unknown>): { date?: string } =>
  isIsoDate(raw["date"]) ? { date: raw["date"] } : {};
// A month at a glance (#102): food, workouts and weight by day.
const calendarRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/progress/calendar",
  validateSearch: dateSearch,
  component: lazyRouteComponent(() => import("./routes/calendar.tsx"), "CalendarPage"),
});
// One week or month next to the one before (#102).
const weekSummaryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/progress/week",
  validateSearch: dateSearch,
  component: lazyRouteComponent(() => import("./routes/summary.tsx"), "WeekSummaryPage"),
});
const monthSummaryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/progress/month",
  validateSearch: dateSearch,
  component: lazyRouteComponent(() => import("./routes/summary.tsx"), "MonthSummaryPage"),
});
const youRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/you",
  component: lazyRouteComponent(() => import("./routes/you.tsx"), "YouPage"),
});
/** The tab's first name; the address may be saved somewhere. */
const friendsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/friends",
  beforeLoad: () => {
    throw redirect({ to: "/you", replace: true });
  },
});

// Component gallery (#21): every component in every theme. Not in the nav, and
// loaded on demand so it doesn't add to the app's first download.
const designRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/design",
  component: lazyRouteComponent(() => import("./routes/gallery.tsx"), "GalleryPage"),
});

// Data on this device (#22): linked from You, loaded on demand (Dexie + catalog).
const dataRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/data",
  component: lazyRouteComponent(() => import("./routes/data.tsx"), "DataPage"),
});

// Sign in and out (#35): linked from You.
const accountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/account",
  component: lazyRouteComponent(() => import("./routes/account.tsx"), "AccountPage"),
});

// Invite links (#43): making one, linked from You, and where one opens.
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invite",
  component: lazyRouteComponent(() => import("./routes/invite.tsx"), "InvitePage"),
});
const joinRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/join",
  component: lazyRouteComponent(() => import("./routes/join.tsx"), "JoinPage"),
});

// Reminders to log (#48): linked from You, loaded on demand (Dexie).
const remindersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reminders",
  component: lazyRouteComponent(() => import("./routes/reminders.tsx"), "RemindersPage"),
});

// Connecting Apple Health (#44): linked from You, loaded on demand (Dexie).
const appleHealthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/apple-health",
  component: lazyRouteComponent(() => import("./routes/apple-health.tsx"), "AppleHealthPage"),
});

// Notes about the app (#164): linked from You.
const feedbackRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/feedback",
  component: lazyRouteComponent(() => import("./routes/feedback.tsx"), "FeedbackPage"),
});

// Privacy note (#43): linked from You and the sign-in card.
const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/privacy",
  component: lazyRouteComponent(() => import("./routes/privacy.tsx"), "PrivacyPage"),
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
  // The laptop's Gym page has a search box too.
  validateSearch: (raw: Record<string, unknown>): { q?: string } =>
    raw["q"] !== undefined ? { q: String(raw["q"]) } : {},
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
  addFoodRoute,
  foodWeekRoute,
  gymRoute,
  progressRoute,
  calendarRoute,
  weekSummaryRoute,
  monthSummaryRoute,
  youRoute,
  friendsRoute,
  designRoute,
  dataRoute,
  accountRoute,
  inviteRoute,
  joinRoute,
  remindersRoute,
  appleHealthRoute,
  feedbackRoute,
  privacyRoute,
  profileRoute,
  exercisesRoute,
  newExerciseRoute,
  exerciseRoute,
  workoutRoute,
  workoutDetailRoute,
  workoutEditRoute,
  gymModeRoute,
  newTemplateRoute,
  sharedTemplateRoute,
  readyTemplatesRoute,
  templateRoute,
]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, ...(history ? { history } : {}) });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
