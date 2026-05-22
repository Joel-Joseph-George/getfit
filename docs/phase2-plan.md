# GetFit — Phase 2 Implementation Plan

> **Status**: In Progress  
> **Phase**: 2 — Core Fitness Features  
> **Updated**: 2026-05-22  

---

## Overview

Phase 2 focuses on completing the user flows by turning static pages and components into fully dynamic, database-backed features. The core database layout and auth-state sync issues have been resolved; the remaining tasks involve implementing the onboarding wizard, the progress tracking charts, profile editing, and polishing existing interactive modals.

---

## Remaining Future Tasks

### Phase 2c — Dashboard Enhancements (Live Data)

While the core stats (calories, macros, weight, workouts, streak) are now live, the following elements on the dashboard need to be transitioned from placeholders to real data:

1. **Weight & Calorie Sparklines**:
   - Implement `GET /progress/trends?days=7` endpoint to retrieve weight and calorie history over the last 7 days.
   - Replace the static array values in `index.tsx` with these trends.

2. **Recommended Workout Card**:
   - Query the backend for the user's workout history to recommend a workout (e.g., alternating between Push, Pull, and Legs depending on what was completed last).

3. **Focus Areas Card**:
   - Calculate muscle group volume percentages dynamically from recent workout session logs instead of using hardcoded ratios.

---

### Phase 2d — New Pages (Currently 404)

We need to create the following pages to complete the user journey:

#### 1. Onboarding Profile Setup (`/setup-profile`)
- **Purpose**: Step 4 in the user flow. Users should be redirected here automatically after registration if they have not completed their profile targets (`profileComplete === false`).
- **Layout**: A multi-step wizard:
  - **Step 1 (Personal)**: Date of birth, Height (cm).
  - **Step 2 (Goals)**: Goal type (`weight_loss | muscle_gain | maintenance`), target weight (kg), current weight (submits initial `WeightLog`).
  - **Step 3 (Nutrition Targets)**: Daily calorie goal, daily protein goal.
- **Action**: On submit, makes a `PATCH /users/me` API request to update profile details and a `POST /weight/` request to log initial weight.

#### 2. Progress Analytics (`/progress`)
- **Layout**: A dashboard displaying trends and history:
  - **Trends**: Weight and calorie consumption charts over time (using recharts).
  - **Body Stats**: Allows logging body measurements (waist, chest, hips, thighs). Requires adding a `BodyMeasurement` model on the server.
  - **Achievements**: Displays personal records (e.g., max lift weight, longest streak).

#### 3. Profile & Goals Editing (`/edit-profile` and `/goals`)
- **Edit Profile**: Modify name, date of birth, and height.
- **Goals Settings**: Edit fitness goal type, target weight, calorie targets, and protein targets.
- **Action**: Updates state via `PATCH /users/me`.

#### 4. Settings Page (`/settings`)
- **Layout**: Metric/Imperial units toggle, notification preferences, and privacy options.

---

### Phase 2e — Existing Page Polish

1. **`weight.tsx`**:
   - Add a date picker to the `LogWeightModal` component to allow logging weight for past dates.
   - Integrate and un-hardcode the weight `note` field.

2. **`workouts.tsx`**:
   - Verify that all workout routines and session logging sync dynamically with the backend.

3. **`nutrition.tsx`**:
   - Group the logged meals by meal type (Breakfast, Lunch, Dinner, Snacks).
   - Add delete functionality for individual food log entries.

---

## Future Database Models & Endpoints Required

| Component | Target File / Route | Change |
|-----------|---------------------|--------|
| **Server** | `app/models/progress.py` | Create new database model `BodyMeasurement` (waist, chest, hips, thighs, logged_date). |
| **Server** | `app/routers/progress.py` | Add CRUD endpoints for `BodyMeasurement` and a `GET /progress/trends` query endpoint. |
| **Client** | `src/routes/setup-profile.tsx` | [NEW] Implement the multi-step onboarding wizard. |
| **Client** | `src/routes/progress.tsx` | [NEW] Implement charts for weight/calories and body measurement tracking. |
| **Client** | `src/routes/edit-profile.tsx` | [NEW] Implement profile personal info editing. |
| **Client** | `src/routes/goals.tsx` | [NEW] Implement goals and target calorie/macro editing. |
| **Client** | `src/routes/settings.tsx` | [NEW] Implement preferences, unit system toggles, and settings UI. |

---

## Open Decisions

1. **Setup Profile Redirection**:
   - Ensure a router-level guard blocks access to `/` and redirects users to `/setup-profile` if their profile is incomplete.
2. **Units System (Metric vs Imperial)**:
   - Determine whether unit preference is persisted in the database (synced across devices) or stored in local storage.
3. **Smart Workout Recommendations**:
   - Decide if workout recommendations should alternate based on simple workout history tracking or follow a preset schedule.

---

## Future Verification Checklist

- [ ] New user registration automatically redirects to `/setup-profile`.
- [ ] Completing profile wizard successfully transitions user to dashboard with their custom calorie/protein goals populated.
- [ ] Weight log, nutrition log, and workout logs immediately refresh dashboard statistics.
- [ ] `/progress` page renders interactive charts utilizing historical logs.
- [ ] Editing profiles and goals updates information in database and local storage.
