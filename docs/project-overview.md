# [App Name TBD] — Project Overview

> Working name: FitKerala. Final name under discussion — candidates are FitKerala and GetFit.

A personal fitness and nutrition tracking app built for a group of friends, with a strong focus on Kerala-style food, local eating patterns, and AI-powered personalisation.

---

## Vision

Most fitness apps are built for a generic, Western audience. Calorie databases don't know what puttu is. Meal plans assume you eat salads. Workout suggestions ignore the reality of home gyms and bodyweight training in small flats.

FitKerala is different. It is built from the ground up for people who eat matta rice and fish curry, who count idiyappam by pieces, and who want to track their bench press alongside their morning walk. The goal is a deeply personal, culturally aware fitness companion — starting as a closed app between friends, with the ambition to grow into something anyone from Kerala can use.

---

## Goals

- Help users track weight, workouts, reps, sets, and food intake in a way that feels natural
- Build the most accurate and comprehensive Kerala food and nutrition database available
- Make the app feel personal and intelligent through AI-powered insights and suggestions
- Keep it simple to use on mobile without building a native app (PWA)
- Keep it easy to self-host and deploy for a small group

---

## Scope

### Core features (Phase 2)
- User accounts with profile, goals, height, and target weight
- Daily weight logging with trend chart
- Workout session logging — exercises, sets, reps, weight
- Exercise library with muscle group, equipment, instructions, and reference images or embedded video links (curated by the team, not user-uploaded)
- Food and meal logging — breakfast, lunch, dinner, snacks
- Kerala food database with count-based serving units (pieces, ladles, cups)
- Calorie and macro tracking — protein, carbs, fat
- Daily nutrition summary dashboard

### Extended features (Phase 3)
- Social layer — share workouts with friends, leaderboards, streaks
- Progress photos (optional, private by default)
- Comment and reaction on friend activity
- Personal bests and milestone badges

### Future features (Phase 4+)
- Push notifications — reminders, weekly summaries
- Scheduled background jobs — streak recalculation, weekly reports
- AI chat assistant — personalised meal and workout suggestions
- Custom model training on anonymised user data
- Recipe builder — combine ingredients into a saved meal with auto-calculated macros

---

## Target Users

Initially: a closed group of friends based in Kerala.  
Eventually: anyone from Kerala or with Kerala eating habits who wants a fitness tracker that actually understands their food.

---

## Architecture Overview

The app is a React Progressive Web App (PWA) backed by a FastAPI Python backend, with a PostgreSQL database. It is fully containerised with Docker and deployable to a single DigitalOcean Droplet.

```
User (mobile browser / PWA shortcut)
        │
        ▼
React + Vite PWA  ──────────────────────────────────────
(shadcn/ui, Zustand, TanStack Query, TanStack Router)
        │
        ▼  REST / JSON
FastAPI Backend  ────────────────────────────────────────
(SQLAlchemy, Alembic, Pydantic v2, JWT auth)
        │
   ┌────┴────────────┐
   ▼                 ▼
PostgreSQL        Object Storage
(+ pgvector)      (DO Spaces / S3)
                      (images, avatars)

        [Future]
        │
        ▼
AI / ML Layer
(LLM API → Ray Serve + MLflow)
```

### Frontend
| Choice | Reason |
|---|---|
| React + Vite | Fast build, great ecosystem |
| PWA | Install to home screen without app store |
| shadcn/ui | Accessible, composable components |
| Zustand | Lightweight global state |
| TanStack Query | Server state, caching, background refetch |
| TanStack Router | Type-safe routing |
| React Hook Form + Zod | Form handling and validation |
| Recharts | Progress and nutrition charts |

### Backend
| Choice | Reason |
|---|---|
| FastAPI | Async, fast, great DX, auto docs |
| SQLAlchemy | ORM with full control |
| Alembic | Database migrations |
| Pydantic v2 | Validation and serialisation |
| JWT (python-jose + passlib) | Stateless auth, simple to start |
| SuperTokens (future) | Drop-in upgrade for social login, sessions, MFA |

### Database
| Choice | Reason |
|---|---|
| PostgreSQL | Reliable, feature-rich, great with SQLAlchemy |
| pgvector extension | Store embeddings for AI features without a separate vector DB |

### Deployment
| Choice | Reason |
|---|---|
| Docker Compose | All services in one place, easy to run locally and on server |
| DigitalOcean Droplet | Simple, affordable, full control |
| Nginx | Reverse proxy, SSL termination |
| Certbot | Free SSL certificates |
| GitHub Actions | CI/CD pipeline |

---

## Database Schema

### User and fitness

**`users`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| name | string | |
| email | string | unique |
| password_hash | string | |
| height_cm | float | |
| goal_weight_kg | float | |
| goal_type | string | weight_loss / muscle_gain / maintenance |
| goal_calories | float | daily calorie target |
| goal_protein_g | float | daily protein target |
| date_of_birth | date | |
| created_at | timestamp | |

**`weight_logs`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users | |
| weight_kg | float | |
| logged_date | date | |
| note | string | optional |

**`exercises`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| name | string | |
| muscle_group | string | chest / back / legs / shoulders / arms / core / cardio |
| equipment | string | barbell / dumbbell / bodyweight / machine / none |
| instructions | text | step-by-step form guidance |
| image_url | string | curated reference image, stored in object storage |
| video_url | string | YouTube or Vimeo embed link for form demo |
| is_custom | boolean | false = seeded from library |
| created_by | uuid FK → users | null for seeded exercises |

> Images and videos are curated by the team and linked from the exercise seed data. Users do not upload exercise media. The `video_url` is a YouTube/Vimeo embed link — no video is hosted directly.

**`workout_sessions`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users | |
| title | string | e.g. "Push day", "Morning run" |
| notes | text | optional |
| started_at | timestamp | |
| ended_at | timestamp | nullable, set on completion |

**`workout_sets`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| session_id | uuid FK → workout_sessions | |
| exercise_id | uuid FK → exercises | |
| set_number | int | ordering within session |
| weight_kg | float | 0 for bodyweight |
| reps | int | |
| comment | string | optional, e.g. "felt easy", "form broke down" |

---

### Food and nutrition

**`food_items`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| name | string | English name |
| name_malayalam | string | Malayalam name, for search |
| category | string | rice / curry / snack / drink / fruit / vegetable / protein |
| calories_per_100g | float | |
| protein_per_100g | float | |
| carbs_per_100g | float | |
| fat_per_100g | float | |
| is_kerala_item | boolean | flags items in the curated Kerala database |
| is_verified | boolean | verified by the team vs user-submitted |
| added_by | uuid FK → users | null for seeded items |

**`serving_units`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| food_id | uuid FK → food_items | |
| unit_label | string | e.g. "piece", "ladle", "cup", "small plate" |
| grams_equivalent | float | used to calculate actual calories |

> This is the most important table for Kerala food. Instead of forcing users to weigh food in grams, serving units let them say "3 pieces of idiyappam" or "1 ladle of fish curry" and get an accurate calorie count.

**`meal_logs`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users | |
| logged_date | date | |
| meal_type | string | breakfast / lunch / dinner / snack |
| logged_at | timestamp | |

**`meal_log_items`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| meal_log_id | uuid FK → meal_logs | |
| food_id | uuid FK → food_items | |
| serving_unit_id | uuid FK → serving_units | |
| quantity | float | e.g. 3.0 for "3 pieces" |
| calories_total | float | pre-calculated and stored |

**`daily_summaries`**
| Field | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users | |
| summary_date | date | |
| total_calories | float | |
| total_protein_g | float | |
| total_carbs_g | float | |
| total_fat_g | float | |

> Stored as a materialised summary so dashboards are fast. Recalculated whenever a meal log item is added or edited for that day.

---

## Kerala Food Database

This is a core competitive advantage of the app. No existing fitness app handles Kerala food well. The database will be seeded manually with:

- Breakfast items — puttu, idiyappam, appam, idli, dosa, upma, pathiri, kallappam
- Curries and sides — fish curry, chicken curry, sambar, dal, avial, thoran, mezhukkupuratti
- Rice varieties — matta rice, white rice, kanji
- Snacks — banana chips, unniyappam, neyyappam, pazham pori, achappam
- Drinks — black tea, sulaimani, coconut water, buttermilk (moru)
- Fruits — nendran banana, chakka (jackfruit), mango

Each item will have:
- Verified calorie and macro data per 100g
- Multiple serving units calibrated to realistic portion sizes
- Malayalam name for search
- Category tag

Users can submit new items. Submitted items are marked unverified until reviewed.

---

## Phases

### Phase 1 — Scaffolding
Get everything wired up and running with no real features yet.

- Docker Compose setup (FastAPI + PostgreSQL + Nginx)
- Alembic migrations with initial schema
- FastAPI project structure with JWT auth boilerplate
- React + Vite PWA shell with TanStack Router and shadcn configured
- GitHub Actions CI pipeline
- DigitalOcean Droplet provisioned and deployed
- Environment variable management

**Deliverable:** A running app that you can log in to. Nothing else works yet.

---

### Phase 2 — Core app
The actual product. This is the longest phase and the most important.

- Weight logging and trend chart
- Workout session logging with exercise library
- Exercise library seeded with reference images and YouTube embed links for form guidance
- Food logging with Kerala food database seeded
- Meal log by type (breakfast / lunch / dinner / snack)
- Calorie and macro tracking
- Daily summary dashboard
- User profile and goal setting
- Basic mobile-optimised UI

**Deliverable:** A fully working fitness tracker that friends can actually use daily.

---

### Phase 3 — Social and engagement
Make it fun to use as a group.

- Friend connections
- Shared workout feed
- Leaderboard (weekly calories burned, workout streak, weight progress)
- Personal bests tracking and celebration
- Comments on workout sessions
- Streak tracking

**Deliverable:** Something you want to open every day because your friends are on it.

---

### Phase 4 — Reliability and ops
Make it solid before opening it up further.

- Redis + ARQ for background jobs
- Weekly summary emails / push notifications (PWA web push)
- Sentry for error tracking
- Proper logging and alerting
- Rate limiting
- Database backups (automated)
- SuperTokens migration if social login is needed

**Deliverable:** An app you trust not to lose data or fall over.

---

### Phase 5 — AI layer
Make it feel genuinely intelligent.

- LLM API integration (Claude or OpenAI) for personalised suggestions
- Natural language food logging — "I had 3 pieces of puttu and a cup of kadala curry"
- Photo-based calorie estimation — user can take a picture of their meal and AI estimates calories and macros, matched against the Kerala food database
- Progress photo tracking — user can optionally upload selfies privately to visually track body composition over time
- AI workout plan generation — user can say "I want a high volume chest workout, isotonic focus" and get a curated session plan with exercises, sets, reps, and rest times
- AI diet planning — user sets calorie goal, lists what ingredients or foods they have available ("I have rice, eggs, and fish"), and AI generates a day plan within their calorie target using Kerala food database items
- AI meal suggestions based on goals, past logs, and Kerala food preferences
- Weekly AI-generated progress insights
- Eventually: custom recommendation model with MLflow + Ray Serve

**Deliverable:** An app that feels like it knows you — your food, your goals, your body.

---

## What We Are Not Building (Yet)

- Native Android or iOS apps
- Payment or subscription system
- Public user accounts or social media features
- Integration with wearables or Google Fit / Apple Health (future)
- User-uploaded exercise videos or custom exercise media — exercise reference content is curated by the team only

---

## Open Questions

- Will we support Malayalam script input or only transliteration?
- How do we handle recipes — composite meals with multiple ingredients?
- Do we want a public food item contribution flow from day one or keep it admin-only initially?
- How granular should the exercise library be — do we seed from Wger/ExerciseDB or build manually?
