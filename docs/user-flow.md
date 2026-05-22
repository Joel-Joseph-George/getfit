# FitKerala / GetFit — User Flow Specification

This document maps out the end-to-end user flows for the GetFit application, providing a visual diagram and detailed descriptions for each user interaction phase.

---

## 🗺️ User Flow Diagram

```mermaid
graph TD
    %% Entry and Authentication
    Splash["1. Splash / Landing (App Loads)"] --> Onboard["2. Onboarding / Sign Up (Create Account)"]
    Onboard --> Login["3. Login (Enter Credentials)"]
    Login --> SetupProfile["4. Setup Profile (Height, weight, goals, target weight, etc.)"]
    SetupProfile --> Dashboard["5. Dashboard (Home / Overview)"]

    %% Main Navigation Nodes
    Dashboard --> Weight["6. Weight (View weight trend and history)"]
    Dashboard --> Workouts["7. Workouts (View past workouts and stats)"]
    Dashboard --> Food["8. Food / Nutrition (Log meals and track nutrition)"]
    Dashboard --> Progress["9. Progress (Charts, insights, body stats)"]
    Dashboard --> Profile["10. Profile (Edit profile, goals, preferences)"]
    Dashboard --> Social["11. Social - Future (Friends, activity feed, leaderboards)"]

    %% Weight Flow
    Weight --> AddWeight["6.1 Add Weight (Enter weight, notes, date)"]
    AddWeight --> SaveWeight["Save Weight"]

    %% Workouts Flow
    Workouts --> Library["7.1 Workout Library (Browse exercises by muscle / equipment)"]
    Library --> StartWorkout["7.2 Start Workout (Create new workout session)"]
    StartWorkout --> AddSet["7.3 Add Set (Select exercise, enter sets, reps, weight)"]
    AddSet --> SaveWorkout["Save Workout"]

    %% Food Flow
    Food --> LogMeal["8.1 Log Meal (Select meal type: Breakfast/Lunch/Dinner/Snack)"]
    LogMeal --> AddFood["8.2 Add Food (Search Kerala foods or scan/describe with AI)"]
    AddFood --> AdjustQuantity["8.3 Adjust Quantity (Choose pieces, ladle, cup, etc.)"]
    AdjustQuantity --> SaveMeal["Save Meal"]

    %% AI Logging Methods Subgraph
    subgraph AI_Logging_Methods["Food Logging Methods (Future / AI)"]
        AIText["AI Text Input (e.g. 'I ate 3 pieces of puttu')"]
        ImageRec["Image Recognition (Upload food image)"]
        Barcode["Barcode / Pack Scan (Scan packaged food)"]
    end
    AddFood -.-> AI_Logging_Methods

    %% Progress Flow
    Progress --> Trends["9.1 Trends (Weight, calories, macros, workouts)"]
    Trends --> BodyStats["9.2 Body Stats (Measurements, progress photos)"]
    BodyStats --> Achievements["9.3 Achievements (Milestones, personal bests)"]

    %% Profile Flow
    Profile --> EditProfile["10.1 Edit Profile (Update personal information)"]
    EditProfile --> Goals["10.2 Goals (Update fitness and nutrition goals)"]
    Goals --> Settings["10.3 Settings (Units, notifications, privacy, theme)"]

    %% Social Flow
    Social --> ActivityFeed["11.1 Activity Feed (See friends' workouts and updates)"]
    ActivityFeed --> Friends["11.2 Friends (Add / manage friends)"]
    Friends --> Leaderboard["11.3 Leaderboard (Challenges, leaderboards)"]

    %% Universal Exit
    SaveWeight --> Logout["Logout"]
    SaveWorkout --> Logout
    SaveMeal --> Logout
    Achievements --> Logout
    Settings --> Logout
    Leaderboard --> Logout
```

---

## 🔍 Detailed Flow Specifications

### 1. Authentication & Setup Onboarding (Steps 1-4)
*   **1. Splash / Landing**: App initial boot, checking for persistent tokens in Zustand `authStore` via `localStorage`. If no token exists, the user is redirected to the Splash/Login.
*   **2. Onboarding / Sign Up**: Account creation via standard forms (`/auth/register`), collecting username, email, and password.
*   **3. Login**: Credentials submission (`/auth/token`). Returns a JWT, storing it in Zustand and setting initial routing permissions.
*   **4. Setup Profile**: Gathers personal baseline stats (`height_cm`, initial `weight_kg`, `goal_weight_kg`, `goal_type`, `goal_calories`, `goal_protein_g`, `date_of_birth`).

### 2. Main Dashboard (Step 5)
*   **5. Dashboard**: Main overview hub featuring Today's progress rings, macro charts (Protein, Carbs, Fats), quick metrics cards, and shortcuts to start sessions or log logs.

### 3. Weight Tracking (Step 6)
*   **6. Weight**: Interactive weight trends utilizing `Recharts` area graphs, tracking progress against target weights.
*   **6.1 Add Weight**: Simple modal inputs for inputting custom weight, custom date logs, and optional text notes.

### 4. Workout Sessions (Step 7)
*   **7. Workouts**: Toggleable view between recent workout history lists and a searchable exercises catalog.
*   **7.1 Workout Library**: Dynamic search of 2,900+ global exercises with category tags by target muscles and equipments.
*   **7.2 Start Workout**: Form triggers to initialize an active tracking session.
*   **7.3 Add Set**: Interactive tracking form for inputting set numbers, rep logs, and actual weight loads (`weight_kg`).

### 5. Nutrition & Food Logging (Step 8)
*   **8. Food / Nutrition**: Visual logging dashboard grouped by time slots (Breakfast, Snacking, Lunch, Dinner).
*   **8.1 Log Meal**: Opens target food search modals under the specific time slot.
*   **8.2 Add Food**: Searches the curated **Kerala Foods Database** (600+ items).
    *   *AI Logging Methods (Future Phase 5)*: Supports speech-to-text NLP input, food picture uploading, and barcode scanner APIs.
*   **8.3 Adjust Quantity**: Critical localized feature letting users pick standard units (e.g. pieces of puttu, ladles of curry) alongside raw grams.

### 6. Progress Analytics (Step 9)
*   **9. Progress**: Historical performance tracking charts.
*   **9.1 Trends**: Merged visual reports matching workouts volume history against calorie trends and weight progress.
*   **9.2 Body Stats**: Manual measurements logging (waist, chest, thighs) and private photo records.
*   **9.3 Achievements**: Displays personal best records (e.g., maximum bench press) and unlocked badges.

### 7. Settings & Configuration (Step 10)
*   **10. Profile & Settings**: Edit basic personal information, recalculate macro target metrics, select units (metric/imperial), toggle app theme configurations, and adjust privacy settings.

### 8. Social Layer (Step 11 — Phase 3)
*   **11. Social**: Community-driven engagement screen. Includes a real-time activity feed showing logged sessions from friends, comment and reaction inputs, friend lists, and friendly group leaderboards.
