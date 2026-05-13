# GetFit — Phase 1 Scaffolding Implementation Plan

> This document is a step-by-step technical implementation guide for Phase 1 only. Follow it in order. Every command is meant to be run exactly as written unless noted otherwise. By the end of this phase you will have a working login screen, a protected dashboard route, a running PostgreSQL database with all tables created, and the whole thing deployed on DigitalOcean behind SSL.

---

## Prerequisites — Install on your machine first

Before touching any code, make sure these are installed locally.

```bash
# Check what you have
docker --version          # need 24+
docker compose version    # need 2.20+
python --version          # need 3.12+
node --version            # need 20+
git --version             # any

# Install uv (Python package manager)
curl -LsSf https://astral.sh/uv/install.sh | sh

# Install pnpm (Node package manager)
npm install -g pnpm

# Verify
uv --version
pnpm --version
```

---

## Step 1 — Create the repo and folder structure

```bash
mkdir getfit
cd getfit
git init
mkdir getfit-server getfit-web nginx .github .github/workflows

# Create the root files
touch docker-compose.yml
touch docker-compose.prod.yml
touch .env
touch .env.example
touch .gitignore
```

**.gitignore**
```
# Python
__pycache__/
*.pyc
.venv/
*.egg-info/
dist/

# Node
node_modules/
dist/
.next/

# Env
.env
*.env.local

# Docker
*.log

# OS
.DS_Store
```

Your root structure should now look like:
```
getfit/
├── .github/
│   └── workflows/
├── getfit-server/
├── getfit-web/
├── nginx/
├── .env
├── .env.example
├── .gitignore
├── docker-compose.yml
└── docker-compose.prod.yml
```

---

## Step 2 — Backend scaffolding (getfit-server)

### 2.1 — Initialise the Python project

```bash
cd getfit-server

# Initialise uv project
uv init --name getfit-server --python 3.12

# This creates pyproject.toml and a hello.py — delete hello.py
rm hello.py

# Create the app folder structure
mkdir -p app/models app/schemas app/routers app/services app/seed
touch app/__init__.py
touch app/main.py
touch app/config.py
touch app/database.py
touch app/dependencies.py
touch app/models/__init__.py
touch app/models/base.py
touch app/models/user.py
touch app/models/workout.py
touch app/models/food.py
touch app/schemas/__init__.py
touch app/schemas/user.py
touch app/schemas/workout.py
touch app/schemas/food.py
touch app/schemas/auth.py
touch app/routers/__init__.py
touch app/routers/auth.py
touch app/routers/users.py
touch app/services/__init__.py
touch app/services/auth.py
touch app/seed/__init__.py
touch Dockerfile
touch .python-version
```

### 2.2 — Set the Python version

```bash
echo "3.12" > .python-version
```

### 2.3 — Install all dependencies

```bash
uv add fastapi "uvicorn[standard]" sqlalchemy alembic \
  "pydantic[email]" pydantic-settings \
  "python-jose[cryptography]" "passlib[bcrypt]" \
  psycopg2-binary python-multipart httpx

uv add --dev pytest pytest-asyncio httpx ruff
```

Your `pyproject.toml` dependencies block should now look like:
```toml
[project]
name = "getfit-server"
version = "0.1.0"
requires-python = ">=3.12"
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

[tool.ruff]
line-length = 100
target-version = "py312"

[tool.pytest.ini_options]
asyncio_mode = "auto"
```

### 2.4 — config.py

This is the single source of truth for all environment variables. Every other file imports from here — never import `os.environ` directly anywhere else.

```python
# app/config.py
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Database
    DATABASE_URL: str

    # JWT
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10080  # 7 days

    # App
    APP_NAME: str = "GetFit"
    DEBUG: bool = False
    ALLOWED_ORIGINS: list[str] = ["http://localhost:5173", "http://localhost:3000"]


settings = Settings()
```

### 2.5 — database.py

This sets up SQLAlchemy with async-compatible engine and session factory. The `create_all_tables()` function is called on startup and creates any missing tables automatically — this is what replaces manual migration runs during development.

```python
# app/database.py
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, Session
from app.config import settings

engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,      # reconnect if connection dropped
    pool_size=10,
    max_overflow=20,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Session:
    """Dependency that provides a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def create_all_tables() -> None:
    """
    Import all models so SQLAlchemy knows about them, then create
    any tables that don't exist yet. Safe to run on every startup —
    it will not drop or modify existing tables.
    """
    from app.models.base import Base
    # Import all models here so Base knows about them
    from app.models import user, workout, food  # noqa: F401

    Base.metadata.create_all(bind=engine)
    print("✓ Database tables verified / created")
```

> **Note on auto-sync vs Alembic:** `create_all_tables()` is great for development — run the app and tables appear. For production, once you go live, switch to Alembic migrations so schema changes are tracked and reversible. Both are set up here. During Phase 1 and early Phase 2, `create_all` is fine.

### 2.6 — models/base.py

All models inherit from this Base. The UUID primary key and timestamp columns are defined once here.

```python
# app/models/base.py
import uuid
from datetime import datetime, timezone
from sqlalchemy import DateTime, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID


class Base(DeclarativeBase):
    pass


class TimestampMixin:
    """Adds created_at and updated_at to any model."""
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


def generate_uuid() -> str:
    return str(uuid.uuid4())
```

### 2.7 — models/user.py

```python
# app/models/user.py
from datetime import date
from typing import Optional
from sqlalchemy import String, Float, Date, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.models.base import Base, TimestampMixin, generate_uuid


class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), primary_key=True, default=generate_uuid
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    height_cm: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    goal_weight_kg: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    goal_type: Mapped[Optional[str]] = mapped_column(
        String(20), nullable=True
    )  # weight_loss | muscle_gain | maintenance
    goal_calories: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    goal_protein_g: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    date_of_birth: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Relationships (defined in Phase 2 when those models are added)
    # weight_logs: Mapped[list["WeightLog"]] = relationship(back_populates="user")
    # workout_sessions: Mapped[list["WorkoutSession"]] = relationship(back_populates="user")
    # meal_logs: Mapped[list["MealLog"]] = relationship(back_populates="user")

    def __repr__(self) -> str:
        return f"<User {self.email}>"
```

### 2.8 — models/workout.py

```python
# app/models/workout.py
from typing import Optional
from sqlalchemy import String, Float, Integer, Text, Boolean, ForeignKey, DateTime
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.models.base import Base, TimestampMixin, generate_uuid


class Exercise(Base, TimestampMixin):
    __tablename__ = "exercises"

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=generate_uuid)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    muscle_group: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    # chest | back | legs | shoulders | arms | core | cardio | full_body
    equipment: Mapped[str] = mapped_column(String(50), nullable=False)
    # barbell | dumbbell | bodyweight | machine | cable | kettlebell | none
    instructions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    video_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    is_custom: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_by: Mapped[Optional[str]] = mapped_column(
        UUID(as_uuid=False), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    sets: Mapped[list["WorkoutSet"]] = relationship(back_populates="exercise")


class WorkoutSession(Base, TimestampMixin):
    __tablename__ = "workout_sessions"

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=generate_uuid)
    user_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    started_at: Mapped[Optional[str]] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[Optional[str]] = mapped_column(DateTime(timezone=True), nullable=True)

    sets: Mapped[list["WorkoutSet"]] = relationship(back_populates="session", cascade="all, delete-orphan")


class WorkoutSet(Base):
    __tablename__ = "workout_sets"

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=generate_uuid)
    session_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("workout_sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exercise_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("exercises.id", ondelete="CASCADE"), nullable=False
    )
    set_number: Mapped[int] = mapped_column(Integer, nullable=False)
    weight_kg: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    reps: Mapped[int] = mapped_column(Integer, nullable=False)
    comment: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)

    session: Mapped["WorkoutSession"] = relationship(back_populates="sets")
    exercise: Mapped["Exercise"] = relationship(back_populates="sets")


class WeightLog(Base):
    __tablename__ = "weight_logs"

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=generate_uuid)
    user_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    logged_date: Mapped[str] = mapped_column(String(10), nullable=False)  # YYYY-MM-DD
    note: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
```

### 2.9 — models/food.py

```python
# app/models/food.py
from typing import Optional
from sqlalchemy import String, Float, Boolean, ForeignKey, Text, DateTime
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.models.base import Base, TimestampMixin, generate_uuid


class FoodItem(Base, TimestampMixin):
    __tablename__ = "food_items"

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=generate_uuid)
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    name_malayalam: Mapped[Optional[str]] = mapped_column(String(200), nullable=True, index=True)
    category: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    # rice | curry | snack | drink | fruit | vegetable | protein | bread | dairy
    calories_per_100g: Mapped[float] = mapped_column(Float, nullable=False)
    protein_per_100g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    carbs_per_100g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    fat_per_100g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    is_kerala_item: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    added_by: Mapped[Optional[str]] = mapped_column(
        UUID(as_uuid=False), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    serving_units: Mapped[list["ServingUnit"]] = relationship(
        back_populates="food_item", cascade="all, delete-orphan"
    )
    meal_log_items: Mapped[list["MealLogItem"]] = relationship(back_populates="food_item")


class ServingUnit(Base):
    __tablename__ = "serving_units"

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=generate_uuid)
    food_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("food_items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    unit_label: Mapped[str] = mapped_column(String(100), nullable=False)
    # "piece", "ladle", "cup", "small plate", "100g", "tablespoon"
    grams_equivalent: Mapped[float] = mapped_column(Float, nullable=False)

    food_item: Mapped["FoodItem"] = relationship(back_populates="serving_units")
    meal_log_items: Mapped[list["MealLogItem"]] = relationship(back_populates="serving_unit")


class MealLog(Base, TimestampMixin):
    __tablename__ = "meal_logs"

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=generate_uuid)
    user_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    logged_date: Mapped[str] = mapped_column(String(10), nullable=False, index=True)  # YYYY-MM-DD
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    # breakfast | lunch | dinner | snack

    items: Mapped[list["MealLogItem"]] = relationship(
        back_populates="meal_log", cascade="all, delete-orphan"
    )


class MealLogItem(Base):
    __tablename__ = "meal_log_items"

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=generate_uuid)
    meal_log_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("meal_logs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    food_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("food_items.id", ondelete="CASCADE"), nullable=False
    )
    serving_unit_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("serving_units.id", ondelete="CASCADE"), nullable=False
    )
    quantity: Mapped[float] = mapped_column(Float, nullable=False)
    calories_total: Mapped[float] = mapped_column(Float, nullable=False)
    protein_total: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    carbs_total: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    fat_total: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    meal_log: Mapped["MealLog"] = relationship(back_populates="items")
    food_item: Mapped["FoodItem"] = relationship(back_populates="meal_log_items")
    serving_unit: Mapped["ServingUnit"] = relationship(back_populates="meal_log_items")


class DailySummary(Base):
    __tablename__ = "daily_summaries"

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=generate_uuid)
    user_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    summary_date: Mapped[str] = mapped_column(String(10), nullable=False, index=True)  # YYYY-MM-DD
    total_calories: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_protein_g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_carbs_g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_fat_g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
```

### 2.10 — models/__init__.py

Import all models here so that `create_all_tables()` finds them.

```python
# app/models/__init__.py
from app.models.user import User
from app.models.workout import Exercise, WorkoutSession, WorkoutSet, WeightLog
from app.models.food import FoodItem, ServingUnit, MealLog, MealLogItem, DailySummary

__all__ = [
    "User",
    "Exercise",
    "WorkoutSession",
    "WorkoutSet",
    "WeightLog",
    "FoodItem",
    "ServingUnit",
    "MealLog",
    "MealLogItem",
    "DailySummary",
]
```

### 2.11 — dependencies.py

The `get_current_user` dependency is the only place in the entire codebase that knows how to decode a JWT. Every protected route uses this. If we later switch to SuperTokens, only this file changes.

```python
# app/dependencies.py
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if user is None:
        raise credentials_exception
    return user
```

### 2.12 — schemas/auth.py and schemas/user.py

```python
# app/schemas/auth.py
from pydantic import BaseModel


class Token(BaseModel):
    access_token: str
    token_type: str


class TokenData(BaseModel):
    user_id: str | None = None
```

```python
# app/schemas/user.py
from datetime import date
from typing import Optional
from pydantic import BaseModel, EmailStr


class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str


class UserUpdate(BaseModel):
    name: Optional[str] = None
    height_cm: Optional[float] = None
    goal_weight_kg: Optional[float] = None
    goal_type: Optional[str] = None
    goal_calories: Optional[float] = None
    goal_protein_g: Optional[float] = None
    date_of_birth: Optional[date] = None


class UserResponse(BaseModel):
    model_config = {"from_attributes": True}

    id: str
    name: str
    email: str
    height_cm: Optional[float]
    goal_weight_kg: Optional[float]
    goal_type: Optional[str]
    goal_calories: Optional[float]
    goal_protein_g: Optional[float]
    date_of_birth: Optional[date]
```

### 2.13 — services/auth.py

```python
# app/services/auth.py
from datetime import datetime, timedelta, timezone
from jose import jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session
from app.config import settings
from app.models.user import User

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def create_access_token(user_id: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    payload = {"sub": user_id, "exp": expire}
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def authenticate_user(db: Session, email: str, password: str) -> User | None:
    user = db.query(User).filter(User.email == email).first()
    if not user:
        return None
    if not verify_password(password, user.password_hash):
        return None
    return user
```

### 2.14 — routers/auth.py

```python
# app/routers/auth.py
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.user import User
from app.schemas.auth import Token
from app.schemas.user import UserCreate, UserResponse
from app.services.auth import authenticate_user, create_access_token, hash_password

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    user = User(
        name=payload.name,
        email=payload.email,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/token", response_model=Token)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = authenticate_user(db, form.username, form.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = create_access_token(user.id)
    return {"access_token": token, "token_type": "bearer"}
```

### 2.15 — routers/users.py

```python
# app/routers/users.py
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.user import UserResponse, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return current_user
```

### 2.16 — main.py

```python
# app/main.py
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.database import create_all_tables
from app.routers import auth, users


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Runs on startup
    create_all_tables()
    yield
    # Runs on shutdown (nothing needed yet)


app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)


@app.get("/health")
def health():
    return {"status": "ok", "app": settings.APP_NAME}
```

### 2.17 — Dockerfile

```dockerfile
# getfit-server/Dockerfile
FROM python:3.12-slim

WORKDIR /app

# Install uv
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

# Copy dependency files first (layer caching)
COPY pyproject.toml uv.lock* ./

# Install dependencies
RUN uv sync --frozen --no-dev

# Copy app code
COPY app/ ./app/

# Run with uvicorn
CMD ["uv", "run", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### 2.18 — Set up Alembic (for when you need tracked migrations)

Even though `create_all_tables()` handles Phase 1, Alembic should be initialised now so it's ready.

```bash
# Inside getfit-server/
uv run alembic init alembic
```

Edit `alembic.ini` — find the line with `sqlalchemy.url` and comment it out:
```ini
# sqlalchemy.url = driver://user:pass@localhost/dbname
```

Edit `alembic/env.py` — replace the top section with:
```python
# alembic/env.py
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from logging.config import fileConfig
from sqlalchemy import engine_from_config, pool
from alembic import context
from app.config import settings
from app.models.base import Base
from app.models import user, workout, food  # noqa — registers models

config = context.config
config.set_main_option("sqlalchemy.url", settings.DATABASE_URL)

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(url=url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
```

---

## Step 3 — Docker and environment

### 3.1 — .env and .env.example

```bash
# .env (root of repo — fill these in)
DB_PASSWORD=changeme_local
DATABASE_URL=postgresql://getfit:changeme_local@db:5432/getfit
SECRET_KEY=generate-a-long-random-string-here-at-least-32-chars
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=10080
DEBUG=true
```

Generate a proper SECRET_KEY:
```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

```bash
# .env.example (commit this, not .env)
DB_PASSWORD=
DATABASE_URL=postgresql://getfit:YOUR_DB_PASSWORD@db:5432/getfit
SECRET_KEY=
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=10080
DEBUG=false
```

### 3.2 — docker-compose.yml (local development)

```yaml
# docker-compose.yml
services:
  db:
    image: pgvector/pgvector:pg16
    container_name: getfit-db
    environment:
      POSTGRES_DB: getfit
      POSTGRES_USER: getfit
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U getfit"]
      interval: 5s
      timeout: 5s
      retries: 5

  backend:
    build: ./getfit-server
    container_name: getfit-backend
    environment:
      DATABASE_URL: ${DATABASE_URL}
      SECRET_KEY: ${SECRET_KEY}
      ALGORITHM: ${ALGORITHM}
      ACCESS_TOKEN_EXPIRE_MINUTES: ${ACCESS_TOKEN_EXPIRE_MINUTES}
      DEBUG: ${DEBUG}
      ALLOWED_ORIGINS: '["http://localhost:5173"]'
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "8000:8000"
    volumes:
      - ./getfit-server/app:/app/app  # hot reload in dev
    command: uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

volumes:
  pgdata:
```

> The frontend is NOT in docker-compose for local dev — you run it with `pnpm dev` directly for instant hot reload. Only the db and backend need Docker locally.

---

## Step 4 — Frontend scaffolding (getfit-web)

### 4.1 — Create the Vite + React + TypeScript project

```bash
cd ../getfit-web

pnpm create vite@latest . --template react-ts
# When asked: select "React" → "TypeScript"

pnpm install
```

### 4.2 — Install all dependencies

```bash
# Core
pnpm add @tanstack/react-query @tanstack/react-router
pnpm add zustand
pnpm add react-hook-form zod @hookform/resolvers
pnpm add axios
pnpm add recharts
pnpm add date-fns

# Dev
pnpm add -D @tanstack/react-query-devtools
pnpm add -D @tanstack/router-devtools
pnpm add -D vite-plugin-pwa
pnpm add -D tailwindcss postcss autoprefixer
pnpm add -D @types/node
```

### 4.3 — Initialise Tailwind

```bash
pnpm dlx tailwindcss init -p
```

```js
// tailwind.config.js
/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {},
  },
  plugins: [],
}
```

```css
/* src/index.css — replace everything with */
@tailwind base;
@tailwind components;
@tailwind utilities;
```

### 4.4 — Initialise shadcn/ui

```bash
pnpm dlx shadcn@latest init
```

When prompted:
- Style: **Default**
- Base color: **Slate**
- CSS variables: **Yes**

This creates `components.json` and sets up `src/lib/utils.ts`. Then install the components you need for Phase 1:

```bash
pnpm dlx shadcn@latest add button input label card form
pnpm dlx shadcn@latest add navigation-menu sheet tabs badge avatar
pnpm dlx shadcn@latest add dialog alert toast skeleton
pnpm dlx shadcn@latest add dropdown-menu separator
```

### 4.5 — vite.config.ts

```ts
// vite.config.ts
import path from "path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { VitePWA } from "vite-plugin-pwa"

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "apple-touch-icon.png", "icons/*.png"],
      manifest: {
        name: "GetFit",
        short_name: "GetFit",
        description: "Your Kerala fitness companion",
        theme_color: "#18181b",
        background_color: "#18181b",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
})
```

### 4.6 — tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "baseUrl": ".",
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

### 4.7 — API client (src/api/client.ts)

```ts
// src/api/client.ts
import axios from "axios"

export const apiClient = axios.create({
  baseURL: "/api",
  headers: { "Content-Type": "application/json" },
})

// Attach token to every request
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token")
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Handle 401 globally — clear token and redirect to login
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("access_token")
      window.location.href = "/login"
    }
    return Promise.reject(error)
  }
)
```

### 4.8 — Zustand auth store (src/store/auth.ts)

```ts
// src/store/auth.ts
import { create } from "zustand"
import { persist } from "zustand/middleware"

interface User {
  id: string
  name: string
  email: string
  goal_type?: string | null
  goal_calories?: number | null
}

interface AuthState {
  token: string | null
  user: User | null
  isAuthenticated: boolean
  setToken: (token: string) => void
  setUser: (user: User) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      isAuthenticated: false,

      setToken: (token) => {
        localStorage.setItem("access_token", token)
        set({ token, isAuthenticated: true })
      },

      setUser: (user) => set({ user }),

      logout: () => {
        localStorage.removeItem("access_token")
        set({ token: null, user: null, isAuthenticated: false })
      },
    }),
    {
      name: "getfit-auth",
      partialize: (state) => ({ token: state.token, user: state.user }),
    }
  )
)
```

### 4.9 — TanStack Query auth hooks (src/api/auth.ts)

```ts
// src/api/auth.ts
import { useMutation, useQuery } from "@tanstack/react-query"
import { apiClient } from "./client"
import { useAuthStore } from "@/store/auth"

interface LoginPayload {
  username: string   // FastAPI OAuth2 uses "username" not "email"
  password: string
}

interface RegisterPayload {
  name: string
  email: string
  password: string
}

export function useLogin() {
  const { setToken } = useAuthStore()

  return useMutation({
    mutationFn: async (payload: LoginPayload) => {
      const form = new URLSearchParams()
      form.append("username", payload.username)
      form.append("password", payload.password)
      const { data } = await apiClient.post("/auth/token", form, {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      })
      return data
    },
    onSuccess: (data) => {
      setToken(data.access_token)
    },
  })
}

export function useRegister() {
  return useMutation({
    mutationFn: async (payload: RegisterPayload) => {
      const { data } = await apiClient.post("/auth/register", payload)
      return data
    },
  })
}

export function useMe() {
  const { isAuthenticated, setUser } = useAuthStore()

  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data } = await apiClient.get("/users/me")
      setUser(data)
      return data
    },
    enabled: isAuthenticated,
    staleTime: 1000 * 60 * 5,  // 5 minutes
  })
}
```

### 4.10 — TanStack Router setup (src/router.tsx)

```tsx
// src/router.tsx
import { createRouter, createRoute, createRootRoute, redirect } from "@tanstack/react-router"
import { useAuthStore } from "@/store/auth"
import RootLayout from "@/pages/RootLayout"
import LoginPage from "@/pages/Login"
import RegisterPage from "@/pages/Register"
import DashboardPage from "@/pages/Dashboard"

const rootRoute = createRootRoute({ component: RootLayout })

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: LoginPage,
})

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/register",
  component: RegisterPage,
})

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    const { isAuthenticated } = useAuthStore.getState()
    if (!isAuthenticated) {
      throw redirect({ to: "/login" })
    }
  },
  component: DashboardPage,
})

const routeTree = rootRoute.addChildren([loginRoute, registerRoute, dashboardRoute])

export const router = createRouter({ routeTree })

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}
```

### 4.11 — Pages (Phase 1 stubs)

```tsx
// src/pages/RootLayout.tsx
import { Outlet } from "@tanstack/react-router"

export default function RootLayout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Outlet />
    </div>
  )
}
```

```tsx
// src/pages/Login.tsx
import { useNavigate } from "@tanstack/react-router"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useLogin } from "@/api/auth"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
})

type FormData = z.infer<typeof schema>

export default function LoginPage() {
  const navigate = useNavigate()
  const login = useLogin()
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  })

  const onSubmit = async (data: FormData) => {
    await login.mutateAsync({ username: data.email, password: data.password })
    navigate({ to: "/" })
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-2xl">GetFit</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" {...register("email")} />
              {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" {...register("password")} />
            </div>
            {login.error && (
              <p className="text-sm text-destructive">Invalid email or password</p>
            )}
            <Button type="submit" className="w-full" disabled={login.isPending}>
              {login.isPending ? "Signing in…" : "Sign in"}
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              No account?{" "}
              <a href="/register" className="underline">Register</a>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
```

```tsx
// src/pages/Dashboard.tsx
import { useMe } from "@/api/auth"
import { useAuthStore } from "@/store/auth"
import { Button } from "@/components/ui/button"

export default function DashboardPage() {
  const { data: user } = useMe()
  const { logout } = useAuthStore()

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">GetFit</h1>
        <Button variant="outline" size="sm" onClick={logout}>Sign out</Button>
      </div>
      <p className="text-muted-foreground">
        Welcome back, {user?.name ?? "…"}. Dashboard coming in Phase 2.
      </p>
    </div>
  )
}
```

```tsx
// src/pages/Register.tsx — minimal stub
import { useNavigate } from "@tanstack/react-router"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useRegister } from "@/api/auth"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

const schema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
})

type FormData = z.infer<typeof schema>

export default function RegisterPage() {
  const navigate = useNavigate()
  const register_ = useRegister()
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  })

  const onSubmit = async (data: FormData) => {
    await register_.mutateAsync(data)
    navigate({ to: "/login" })
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-2xl">Create account</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1">
              <Label>Name</Label>
              <Input {...register("name")} />
              {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-1">
              <Label>Email</Label>
              <Input type="email" {...register("email")} />
            </div>
            <div className="space-y-1">
              <Label>Password</Label>
              <Input type="password" {...register("password")} />
            </div>
            {register_.error && (
              <p className="text-sm text-destructive">Registration failed. Email may be taken.</p>
            )}
            <Button type="submit" className="w-full" disabled={register_.isPending}>
              {register_.isPending ? "Creating…" : "Create account"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
```

### 4.12 — main.tsx

```tsx
// src/main.tsx
import React from "react"
import ReactDOM from "react-dom/client"
import { RouterProvider } from "@tanstack/react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import { router } from "./router"
import "./index.css"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60,        // 1 minute default
      retry: 1,
    },
  },
})

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  </React.StrictMode>
)
```

### 4.13 — PWA icons

Create placeholder icons for now (replace with real ones before showing to anyone):

```bash
mkdir -p public/icons
# Drop 192x192 and 512x512 PNG icons into public/icons/
# For development, any PNG will do
```

---

## Step 5 — Nginx

```bash
cd ../nginx
touch nginx.conf Dockerfile
```

```nginx
# nginx/nginx.conf
events { worker_connections 1024; }

http {
  include mime.types;
  default_type application/octet-stream;

  upstream backend {
    server backend:8000;
  }

  server {
    listen 80;
    server_name _;

    # Backend API
    location /api/ {
      proxy_pass http://backend/;
      proxy_set_header Host $host;
      proxy_set_header X-Real-IP $remote_addr;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # Health check
    location /health {
      proxy_pass http://backend/health;
    }
  }
}
```

```dockerfile
# nginx/Dockerfile
FROM nginx:alpine
COPY nginx.conf /etc/nginx/nginx.conf
```

---

## Step 6 — GitHub Actions CI

```yaml
# .github/workflows/ci.yml
name: CI

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  backend-lint:
    name: Backend lint
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v3
        with:
          version: "latest"
      - name: Install deps
        working-directory: getfit-server
        run: uv sync --frozen
      - name: Ruff lint
        working-directory: getfit-server
        run: uv run ruff check app/

  backend-test:
    name: Backend tests
    runs-on: ubuntu-latest
    services:
      postgres:
        image: pgvector/pgvector:pg16
        env:
          POSTGRES_DB: getfit_test
          POSTGRES_USER: getfit
          POSTGRES_PASSWORD: testpass
        ports: ["5432:5432"]
        options: >-
          --health-cmd pg_isready
          --health-interval 5s
          --health-timeout 5s
          --health-retries 5
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v3
      - name: Install deps
        working-directory: getfit-server
        run: uv sync --frozen
      - name: Run tests
        working-directory: getfit-server
        env:
          DATABASE_URL: postgresql://getfit:testpass@localhost:5432/getfit_test
          SECRET_KEY: test-secret-key-for-ci-only
        run: uv run pytest

  frontend-check:
    name: Frontend type check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 9
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: pnpm
          cache-dependency-path: getfit-web/pnpm-lock.yaml
      - name: Install deps
        working-directory: getfit-web
        run: pnpm install --frozen-lockfile
      - name: Type check
        working-directory: getfit-web
        run: pnpm tsc --noEmit
      - name: Build
        working-directory: getfit-web
        run: pnpm build
```

---

## Step 7 — Basic backend tests

```bash
# getfit-server/
mkdir tests
touch tests/__init__.py tests/test_auth.py
```

```python
# tests/test_auth.py
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.main import app
from app.database import get_db
from app.models.base import Base
from app.models import user, workout, food  # noqa

TEST_DATABASE_URL = "postgresql://getfit:testpass@localhost:5432/getfit_test"

engine = create_engine(TEST_DATABASE_URL)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base.metadata.create_all(bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db
client = TestClient(app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_register_and_login():
    # Register
    response = client.post("/auth/register", json={
        "name": "Test User",
        "email": "test@example.com",
        "password": "password123",
    })
    assert response.status_code == 201
    data = response.json()
    assert data["email"] == "test@example.com"

    # Login
    response = client.post("/auth/token", data={
        "username": "test@example.com",
        "password": "password123",
    })
    assert response.status_code == 200
    assert "access_token" in response.json()


def test_get_me():
    # Login first
    login_res = client.post("/auth/token", data={
        "username": "test@example.com",
        "password": "password123",
    })
    token = login_res.json()["access_token"]

    # Get profile
    response = client.get("/users/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json()["email"] == "test@example.com"


def test_protected_route_without_token():
    response = client.get("/users/me")
    assert response.status_code == 401
```

---

## Step 8 — Run it all locally

```bash
# From repo root
docker compose up -d

# Watch backend logs
docker logs -f getfit-backend

# You should see:
# ✓ Database tables verified / created
# INFO: Application startup complete.
# INFO: Uvicorn running on http://0.0.0.0:8000

# Test the health endpoint
curl http://localhost:8000/health
# {"status":"ok","app":"GetFit"}

# Open the API docs
open http://localhost:8000/docs

# Start the frontend (in a separate terminal)
cd getfit-web && pnpm dev
# Open http://localhost:5173
```

---

## Step 9 — Phase 1 checklist

Work through these in order. Do not move to Phase 2 until every box is ticked.

**Backend**
- [ ] `docker compose up` starts db and backend without errors
- [ ] `GET /health` returns `{"status": "ok"}`
- [ ] `GET /docs` shows Swagger UI with auth and users routes
- [ ] `POST /auth/register` creates a user — confirm row in database
- [ ] `POST /auth/token` returns a JWT
- [ ] `GET /users/me` with token returns user profile
- [ ] `GET /users/me` without token returns 401
- [ ] All tables exist in PostgreSQL (`users`, `exercises`, `workout_sessions`, `workout_sets`, `weight_logs`, `food_items`, `serving_units`, `meal_logs`, `meal_log_items`, `daily_summaries`)
- [ ] `uv run pytest` passes all tests

**Frontend**
- [ ] `pnpm dev` starts without TypeScript errors
- [ ] `pnpm build` completes successfully
- [ ] Login page renders correctly on mobile (375px width)
- [ ] Register page creates a user and redirects to login
- [ ] Login sends request to backend, stores token, redirects to dashboard
- [ ] Dashboard shows logged-in user's name
- [ ] Unauthenticated visit to `/` redirects to `/login`
- [ ] Sign out clears token and redirects to login
- [ ] PWA manifest valid — Chrome DevTools → Application → Manifest shows no errors

**CI**
- [ ] Push to main triggers GitHub Actions
- [ ] All three CI jobs pass (backend-lint, backend-test, frontend-check)

---

## Folder structure at end of Phase 1

```
getfit/
├── .github/
│   └── workflows/
│       └── ci.yml
├── getfit-server/
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/           ← empty for now
│   ├── tests/
│   │   ├── __init__.py
│   │   └── test_auth.py
│   └── app/
│       ├── __init__.py
│       ├── main.py
│       ├── config.py
│       ├── database.py
│       ├── dependencies.py
│       ├── models/
│       │   ├── __init__.py
│       │   ├── base.py
│       │   ├── user.py
│       │   ├── workout.py
│       │   └── food.py
│       ├── schemas/
│       │   ├── __init__.py
│       │   ├── auth.py
│       │   ├── user.py
│       │   ├── workout.py      ← empty stub for now
│       │   └── food.py         ← empty stub for now
│       ├── routers/
│       │   ├── __init__.py
│       │   ├── auth.py
│       │   └── users.py
│       └── services/
│           ├── __init__.py
│           └── auth.py
├── getfit-web/
│   ├── Dockerfile              ← add in Step 10
│   ├── package.json
│   ├── pnpm-lock.yaml
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── tailwind.config.js
│   ├── components.json         ← shadcn config
│   ├── public/
│   │   └── icons/
│   │       ├── icon-192.png
│   │       └── icon-512.png
│   └── src/
│       ├── main.tsx
│       ├── index.css
│       ├── router.tsx
│       ├── store/
│       │   └── auth.ts
│       ├── api/
│       │   ├── client.ts
│       │   └── auth.ts
│       ├── components/
│       │   ├── ui/             ← shadcn generated
│       │   └── app/            ← empty, ready for Phase 2
│       └── pages/
│           ├── RootLayout.tsx
│           ├── Login.tsx
│           ├── Register.tsx
│           └── Dashboard.tsx
├── nginx/
│   ├── nginx.conf
│   └── Dockerfile
├── .env
├── .env.example
├── .gitignore
└── docker-compose.yml
```
