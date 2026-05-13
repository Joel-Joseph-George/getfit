# [App Name TBD] — Technical Reference

> Working name: FitKerala. Final name under discussion — candidates are FitKerala and GetFit.

> Software choices, dependencies, project structure, and phase-by-phase technical requirements.

---

## Repository Structure

```
fitkerala/
├── docker-compose.yml
├── docker-compose.prod.yml
├── .env.example
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── deploy.yml
│
├── backend/
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── alembic.ini
│   ├── alembic/
│   │   └── versions/
│   └── app/
│       ├── main.py
│       ├── config.py
│       ├── database.py
│       ├── dependencies.py          # get_current_user, get_db
│       ├── models/                  # SQLAlchemy models
│       │   ├── user.py
│       │   ├── workout.py
│       │   └── food.py
│       ├── schemas/                 # Pydantic schemas
│       │   ├── user.py
│       │   ├── workout.py
│       │   └── food.py
│       ├── routers/                 # FastAPI routers
│       │   ├── auth.py
│       │   ├── users.py
│       │   ├── workouts.py
│       │   ├── exercises.py
│       │   ├── food.py
│       │   └── logs.py
│       ├── services/                # Business logic
│       │   ├── auth.py
│       │   ├── workout.py
│       │   └── nutrition.py
│       └── seed/
│           ├── exercises.json
│           └── kerala_foods.json
│
├── frontend/
│   ├── Dockerfile
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── index.html
│   ├── public/
│   │   ├── manifest.json            # PWA manifest
│   │   └── sw.js                    # Service worker
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── router.tsx               # TanStack Router config
│       ├── store/                   # Zustand stores
│       │   ├── auth.ts
│       │   └── ui.ts
│       ├── api/                     # TanStack Query hooks
│       │   ├── client.ts
│       │   ├── auth.ts
│       │   ├── workouts.ts
│       │   └── food.ts
│       ├── components/
│       │   ├── ui/                  # shadcn generated
│       │   └── app/                 # your custom components
│       └── pages/
│           ├── Dashboard.tsx
│           ├── Workouts.tsx
│           ├── Food.tsx
│           └── Profile.tsx
│
└── nginx/
    ├── nginx.conf
    └── Dockerfile
```

---

## Phase 1 — Scaffolding

### Goal
Get every layer running locally and on the server. No real features. Just a skeleton that proves the stack works end to end.

### Software and tools needed

**Local development**
| Tool | Version | Purpose |
|---|---|---|
| Docker Desktop | latest | Run all services locally |
| Python | 3.12+ | Backend runtime |
| Node.js | 20 LTS | Frontend build |
| uv | latest | Fast Python package manager (replaces pip) |
| pnpm | 9+ | Fast Node package manager |
| Git | any | Version control |

**Backend packages**
```toml
[project]
dependencies = [
  "fastapi>=0.115",
  "uvicorn[standard]>=0.30",
  "sqlalchemy>=2.0",
  "alembic>=1.13",
  "pydantic[email]>=2.7",
  "pydantic-settings>=2.3",
  "python-jose[cryptography]>=3.3",
  "passlib[bcrypt]>=1.7",
  "psycopg2-binary>=2.9",
  "python-multipart>=0.0.9",
  "httpx>=0.27",
]
```

**Frontend packages**
```json
{
  "dependencies": {
    "react": "^18",
    "react-dom": "^18",
    "@tanstack/react-query": "^5",
    "@tanstack/react-router": "^1",
    "zustand": "^4",
    "react-hook-form": "^7",
    "zod": "^3",
    "recharts": "^2",
    "axios": "^1"
  },
  "devDependencies": {
    "vite": "^5",
    "@vitejs/plugin-react": "^4",
    "vite-plugin-pwa": "^0.20",
    "typescript": "^5",
    "tailwindcss": "^3",
    "@types/react": "^18"
  }
}
```

**shadcn components to install at start**
```bash
npx shadcn@latest add button input label card form
npx shadcn@latest add navigation-menu sheet tabs badge avatar
npx shadcn@latest add dialog alert toast skeleton
```

**Docker services (docker-compose.yml)**
```yaml
services:
  db:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_DB: fitkerala
      POSTGRES_USER: fitkerala
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"

  backend:
    build: ./backend
    environment:
      DATABASE_URL: postgresql://fitkerala:${DB_PASSWORD}@db:5432/fitkerala
      SECRET_KEY: ${SECRET_KEY}
    depends_on:
      - db
    ports:
      - "8000:8000"

  frontend:
    build: ./frontend
    ports:
      - "5173:5173"

  nginx:
    build: ./nginx
    ports:
      - "80:80"
      - "443:443"
    depends_on:
      - backend
      - frontend

volumes:
  pgdata:
```

**Infrastructure (DigitalOcean)**
- 1 Droplet — Basic, 2 vCPU, 4GB RAM, 80GB SSD (~$24/month)
- 1 Space (object storage) for images (~$5/month + usage)
- Domain pointed to Droplet IP
- Certbot for SSL

**GitHub Actions — CI**
```yaml
# .github/workflows/ci.yml
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: '3.12' }
      - run: pip install uv && uv sync
      - run: uv run pytest
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: pip install ruff && ruff check backend/
```

### Key environment variables
```bash
# .env
DATABASE_URL=postgresql://fitkerala:password@db:5432/fitkerala
SECRET_KEY=your-very-long-random-secret-key
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=10080   # 7 days
STORAGE_ENDPOINT=https://fra1.digitaloceanspaces.com
STORAGE_BUCKET=fitkerala-media
STORAGE_KEY=your-spaces-key
STORAGE_SECRET=your-spaces-secret
```

### Phase 1 checklist
- [ ] Docker Compose runs all services locally
- [ ] FastAPI starts, `/docs` accessible
- [ ] PostgreSQL connected, Alembic migrations run
- [ ] JWT login endpoint works (POST `/auth/token`)
- [ ] React app boots, PWA manifest valid
- [ ] TanStack Router has at least a login route and a dashboard route
- [ ] Nginx proxies frontend and backend correctly
- [ ] GitHub Actions CI passes on push
- [ ] Droplet provisioned, Docker installed, prod deploy works
- [ ] SSL certificate active on domain

---

## Phase 2 — Core App

### New software introduced

**Backend additions**
```toml
"boto3>=1.34",          # S3-compatible object storage (DO Spaces)
"pillow>=10.3",         # Image resizing before upload
"python-slugify>=8.0",  # Clean filenames
```

**Frontend additions**
```bash
pnpm add @tanstack/react-query-devtools
pnpm add react-dropzone          # image uploads
pnpm add date-fns                # date formatting
pnpm add @radix-ui/react-icons
```

**shadcn additions**
```bash
npx shadcn@latest add calendar date-picker
npx shadcn@latest add table data-table
npx shadcn@latest add progress
npx shadcn@latest add select command popover
```

### New API routes

```
POST   /auth/register
POST   /auth/token
GET    /auth/me

GET    /users/me
PATCH  /users/me
GET    /users/me/stats

POST   /weight-logs
GET    /weight-logs?from=&to=

GET    /exercises?muscle_group=&equipment=&search=
POST   /exercises
GET    /exercises/{id}

POST   /workout-sessions
GET    /workout-sessions
GET    /workout-sessions/{id}
PATCH  /workout-sessions/{id}
POST   /workout-sessions/{id}/sets
DELETE /workout-sessions/{id}/sets/{set_id}

GET    /food?search=&category=&kerala_only=true
POST   /food                          # user submission
GET    /food/{id}

POST   /meal-logs
GET    /meal-logs?date=
DELETE /meal-logs/{id}/items/{item_id}

GET    /daily-summary?date=
GET    /daily-summary?from=&to=       # range for charts
```

### Seed data process

1. Build `backend/app/seed/kerala_foods.json` manually — this is the most time-consuming task in Phase 2
2. Write a seed script `backend/app/seed/run_seed.py` that reads the JSON and inserts into `food_items` and `serving_units`
3. Run via `docker exec -it fitkerala-backend uv run python -m app.seed.run_seed`
4. Exercises seeded from Wger open dataset (`https://wger.de/api/v2/exercise/`) — fetch and normalise into your schema

### Exercise media
Exercise reference images are curated by the team and stored in object storage. Video links are YouTube or Vimeo embed URLs stored as plain strings in the `exercises.video_url` field — no video hosting required. Users do not upload any exercise media.

The seed JSON for exercises includes `image_url` and `video_url` fields. Images are sourced, resized to max 800px wide via Pillow, and uploaded to DO Spaces during the seed process. Video URLs are just embed links.

### Phase 2 checklist
- [ ] All auth routes working (register, login, me)
- [ ] Weight log CRUD + trend chart on dashboard
- [ ] Exercise library seeded (at least 80 exercises with instructions, reference images, and video links)
- [ ] Workout session creation and logging
- [ ] Kerala food database seeded (target: 80+ items at launch)
- [ ] Meal logging by type with search
- [ ] Calorie and macro totals on dashboard
- [ ] Daily summary writing correctly on each log entry
- [ ] Mobile UI is comfortable to use one-handed

---

## Phase 3 — Social Layer

### New software introduced

**Backend additions**
```toml
"sqlalchemy-utils>=0.41",   # additional column types if needed
```

**New tables**
- `friendships` — user_id, friend_id, status (pending / accepted)
- `activity_feed` — user_id, type, reference_id, created_at
- `personal_bests` — user_id, exercise_id, best_weight_kg, best_reps, achieved_at
- `workout_comments` — session_id, user_id, body, created_at
- `streaks` — user_id, current_streak, longest_streak, last_active_date

### Phase 3 checklist
- [ ] Friend request and accept flow
- [ ] Activity feed showing friend workouts and logs
- [ ] Weekly leaderboard (configurable metric)
- [ ] Personal bests auto-detected and displayed
- [ ] Comments on workout sessions
- [ ] Streak tracking with visual indicator

---

## Phase 4 — Reliability and Ops

### New software introduced

**Backend additions**
```toml
"redis>=5.0",
"arq>=0.26",          # async job queue (lighter than Celery)
"sentry-sdk>=2.0",
"slowapi>=0.1",        # rate limiting for FastAPI
```

**New Docker service**
```yaml
redis:
  image: redis:7-alpine
  ports:
    - "6379:6379"

worker:
  build: ./backend
  command: uv run arq app.worker.WorkerSettings
  environment:
    DATABASE_URL: ${DATABASE_URL}
    REDIS_URL: redis://redis:6379
  depends_on:
    - db
    - redis
```

**Background jobs (ARQ)**
```python
# app/worker.py
async def send_weekly_summary(ctx, user_id: str): ...
async def recalculate_streak(ctx, user_id: str): ...
async def send_push_notification(ctx, user_id: str, message: str): ...

class WorkerSettings:
    functions = [send_weekly_summary, recalculate_streak, send_push_notification]
    redis_settings = RedisSettings.from_dsn(settings.REDIS_URL)
    cron_jobs = [
        cron(send_weekly_summaries_all, weekday=0, hour=8, minute=0)
    ]
```

**Auth migration to SuperTokens (if needed)**
```yaml
# add to docker-compose.yml
supertokens:
  image: registry.supertokens.io/supertokens/supertokens-postgresql:latest
  environment:
    POSTGRESQL_CONNECTION_URI: ${DATABASE_URL}
  ports:
    - "3567:3567"
```
- Replace `python-jose` JWT logic with SuperTokens Python SDK
- The `get_current_user` FastAPI dependency is the only place that changes
- Frontend: swap manual token storage for SuperTokens session handling

**Database backups**
```bash
# cron on Droplet — daily backup to DO Spaces
0 3 * * * docker exec fitkerala-db pg_dump -U fitkerala fitkerala | gzip | \
  s3cmd put - s3://fitkerala-backups/$(date +\%Y-\%m-\%d).sql.gz
```

### Phase 4 checklist
- [ ] Redis running in Docker Compose
- [ ] ARQ worker running, at least one background job working
- [ ] Weekly summary email sending
- [ ] PWA push notifications wired up
- [ ] Sentry integrated (backend + frontend)
- [ ] Rate limiting on auth and food submission routes
- [ ] Automated daily DB backup to object storage
- [ ] SuperTokens (if social login is needed)

---

## Phase 5 — AI Layer

### New software introduced

**Backend additions**
```toml
"anthropic>=0.30",      # Claude API SDK
# or
"openai>=1.30",         # OpenAI SDK

"pgvector>=0.3",        # pgvector Python client for embeddings
```

**Later (custom models)**
```toml
"ray[serve]>=2.30",     # model serving
"mlflow>=2.14",         # experiment tracking and model registry
```

**New Docker services (later)**
```yaml
mlflow:
  image: ghcr.io/mlflow/mlflow:latest
  ports:
    - "5000:5000"
  volumes:
    - mlruns:/mlruns

ray:
  image: rayproject/ray:latest
  ports:
    - "8265:8265"   # Ray dashboard
    - "8001:8001"   # Serve endpoint
```

### AI feature implementation order

1. **Natural language food logging** — user types "3 puttu and a cup of kadala curry", backend sends to LLM with food database context, LLM returns structured JSON with matched food items and quantities. No model training needed.

2. **AI workout plan generation** — user describes what they want ("high volume chest, isotonic focus, 60 minutes") and optionally what equipment they have. LLM selects exercises from the library, assigns sets/reps/rest, and returns a ready-to-start session. The generated session is inserted as a `workout_session` with pre-filled `workout_sets` that the user can then log against.

3. **AI diet planning** — user states their calorie goal and what they have available ("I have rice, eggs, coconut, and some fish"). LLM constructs a full day meal plan broken into breakfast/lunch/dinner/snack using Kerala food database items, hitting the calorie and macro targets as closely as possible. Returns a structured plan the user can accept and log in one tap.

4. **Photo-based calorie estimation** — user takes a photo of their meal (using the camera via PWA). Image is sent to the LLM vision API (Claude or GPT-4o both support this). LLM identifies the Kerala dishes present, estimates quantities, and returns matched food items and portions for the user to confirm before logging. This is an assistive estimate, not a guaranteed reading — clearly communicated in the UI.

5. **Progress photo tracking** — user can optionally take a selfie stored privately (object storage, not visible to friends). No AI analysis at this stage, purely visual self-tracking. AI body composition analysis is a future consideration.

6. **Personalised meal suggestions** — given user's goal, calorie target, and last 7 days of logs, ask LLM to suggest today's meals from the Kerala food database.

7. **Weekly progress insight** — Sunday job generates a short AI-written summary of the user's week: what went well, what to focus on next week.

8. **Semantic food search** — embed all food items with a sentence embedding model, store vectors in pgvector, allow "find something like fish curry but lower calorie" queries.

9. **Custom recommendation model** — once you have enough user data (Phase 5+), train a lightweight collaborative filtering model tracked in MLflow, served via Ray Serve.

### LLM prompt pattern (food logging)
```python
system = """
You are a nutrition assistant for a Kerala fitness app.
Given a user's natural language food description, return a JSON array of matched food items.
Only use items from the provided food database. If unsure, return your best match with low confidence.
Always respond with valid JSON only.
"""

user_message = f"""
Food database excerpt: {json.dumps(relevant_foods)}
User said: "{user_input}"
Return: [{{"food_id": "...", "quantity": 1.0, "serving_unit_id": "...", "confidence": 0.9}}]
"""
```

### LLM prompt pattern (workout plan generation)
```python
system = """
You are a personal trainer. Given the user's request and the available exercise library,
generate a structured workout plan. Return valid JSON only.
"""

user_message = f"""
User goal: "{user_request}"
User history (last 7 days): {json.dumps(recent_sessions)}
Available exercises: {json.dumps(exercise_library)}
Return: {{
  "title": "...",
  "estimated_duration_minutes": 60,
  "sets": [
    {{"exercise_id": "...", "set_number": 1, "target_reps": 12, "target_weight_kg": 0, "rest_seconds": 60}}
  ]
}}
"""
```

### LLM prompt pattern (photo calorie estimation)
```python
system = """
You are a nutrition assistant specialised in Kerala cuisine.
Analyse the meal photo and identify dishes and estimated quantities.
Return valid JSON only. Be conservative with estimates.
"""

user_message = [
  {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": image_b64}},
  {"type": "text", "text": f"Food database: {json.dumps(kerala_foods)}\nReturn: [{{'food_id': '...', 'quantity': 1.0, 'serving_unit_id': '...', 'confidence': 0.7}}]"}
]
```

### Phase 5 checklist
- [ ] LLM API key configured and tested
- [ ] Natural language food logging endpoint working
- [ ] AI workout plan generation endpoint working
- [ ] AI diet planning endpoint working
- [ ] Photo calorie estimation endpoint working (vision API)
- [ ] Progress photo upload and private storage working
- [ ] Meal suggestion endpoint working
- [ ] Weekly AI summary background job running
- [ ] pgvector enabled, food embeddings stored
- [ ] Semantic food search working

---

## Phase Transition Guide

### Phase 1 → Phase 2
- All env vars confirmed working in prod
- At least one migration runs cleanly in prod
- CI pipeline green before starting feature work

### Phase 2 → Phase 3
- App has been used daily by at least 3 people for 2+ weeks
- No critical bugs open
- Food database has 80+ verified Kerala items
- Mobile UX reviewed and comfortable

### Phase 3 → Phase 4
- Social features used regularly
- At least one data loss or reliability issue has been felt (that's the signal)
- Droplet CPU/memory usage checked — still comfortable
- Decide on SuperTokens before starting Phase 4 (cheaper to migrate early)

### Phase 4 → Phase 5
- Background jobs running reliably for 2+ weeks
- DB backup confirmed restorable at least once
- Sentry has been useful at least once
- LLM API cost modelled — know what it will cost per user per month before turning it on

---

## Local Development Workflow

```bash
# Clone and setup
git clone https://github.com/yourteam/fitkerala
cd fitkerala
cp .env.example .env   # fill in values

# Start all services
docker compose up -d

# Run migrations
docker exec -it fitkerala-backend uv run alembic upgrade head

# Seed data
docker exec -it fitkerala-backend uv run python -m app.seed.run_seed

# Backend logs
docker logs -f fitkerala-backend

# Frontend dev server (with hot reload)
cd frontend && pnpm dev

# Run tests
docker exec -it fitkerala-backend uv run pytest

# Create a new migration
docker exec -it fitkerala-backend uv run alembic revision --autogenerate -m "add streaks table"
```

---

## Production Deploy

```bash
# On Droplet (one-time setup)
apt update && apt install -y docker.io docker-compose-plugin git nginx certbot
git clone https://github.com/yourteam/fitkerala /srv/fitkerala

# Deploy (GitHub Actions does this automatically on push to main)
cd /srv/fitkerala
git pull origin main
docker compose -f docker-compose.prod.yml up -d --build
docker exec fitkerala-backend uv run alembic upgrade head
```

**GitHub Actions deploy job**
```yaml
# .github/workflows/deploy.yml
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Deploy to Droplet
        uses: appleboy/ssh-action@v1
        with:
          host: ${{ secrets.DROPLET_IP }}
          username: root
          key: ${{ secrets.SSH_PRIVATE_KEY }}
          script: |
            cd /srv/fitkerala
            git pull origin main
            docker compose -f docker-compose.prod.yml up -d --build
            docker exec fitkerala-backend uv run alembic upgrade head
```

---

## Tech Debt to Avoid

- Always use Alembic for schema changes — never edit the DB manually
- Keep business logic in `services/`, not in routers
- The `get_current_user` dependency must be the only place that knows about JWT — makes SuperTokens migration trivial
- Never calculate `calories_total` on the frontend — always let the backend write it to `meal_log_items`
- Do not skip `daily_summaries` materialisation — recalculating on every dashboard load will hurt at scale
- Keep Kerala food data in a JSON seed file in version control — it is part of the codebase, not just the database

---

## Useful References

- FastAPI docs: https://fastapi.tiangolo.com
- SQLAlchemy 2.0 docs: https://docs.sqlalchemy.org/en/20/
- Alembic docs: https://alembic.sqlalchemy.org
- TanStack Query: https://tanstack.com/query/latest
- TanStack Router: https://tanstack.com/router/latest
- shadcn/ui: https://ui.shadcn.com
- pgvector: https://github.com/pgvector/pgvector
- ARQ: https://arq-docs.helpmanual.io
- SuperTokens FastAPI: https://supertokens.com/docs/emailpassword/fastapi/about
- Wger exercise API: https://wger.de/api/v2/
- vite-plugin-pwa: https://vite-pwa-org.netlify.app
