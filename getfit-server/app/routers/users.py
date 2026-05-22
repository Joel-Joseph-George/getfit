from datetime import date, timedelta
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.models.workout import WeightLog, WorkoutSession
from app.models.food import MealLog, DailySummary
from app.schemas.user import UserResponse, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])


class UserStatsResponse(BaseModel):
    current_weight_kg: float | None
    workout_count_this_week: int
    calories_today: float
    protein_today: float
    carbs_today: float
    fat_today: float
    streak_days: int


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """
    Get current user profile.
    """
    return current_user


@router.get("/me/stats", response_model=UserStatsResponse)
def get_my_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Aggregated dashboard stats for the current user:
    current weight, workouts this week, today's calories/macros, and streak.
    """
    today = date.today()
    week_start = today - timedelta(days=today.weekday())  # Monday

    # Latest weight log
    latest_weight = (
        db.query(WeightLog)
        .filter(WeightLog.user_id == current_user.id)
        .order_by(WeightLog.logged_date.desc())
        .first()
    )

    # Workouts this week (Mon–today)
    workout_count = (
        db.query(func.count(WorkoutSession.id))
        .filter(
            WorkoutSession.user_id == current_user.id,
            WorkoutSession.created_at >= week_start,
        )
        .scalar()
        or 0
    )

    # Today's nutrition summary
    summary = (
        db.query(DailySummary)
        .filter(
            DailySummary.user_id == current_user.id,
            DailySummary.summary_date == today,
        )
        .first()
    )
    calories_today = summary.total_calories if summary else 0.0
    protein_today = summary.total_protein_g if summary else 0.0
    carbs_today = summary.total_carbs_g if summary else 0.0
    fat_today = summary.total_fat_g if summary else 0.0

    # Streak: count consecutive past days with at least one meal log or workout
    streak = 0
    check_date = today - timedelta(days=1)  # start from yesterday, today counts if logged
    # Check today first
    today_active = _has_activity(db, current_user.id, today)
    if today_active:
        streak = 1
        check_date = today - timedelta(days=1)
    while True:
        if _has_activity(db, current_user.id, check_date):
            streak += 1
            check_date -= timedelta(days=1)
        else:
            break

    return UserStatsResponse(
        current_weight_kg=latest_weight.weight_kg if latest_weight else None,
        workout_count_this_week=workout_count,
        calories_today=calories_today,
        protein_today=protein_today,
        carbs_today=carbs_today,
        fat_today=fat_today,
        streak_days=streak,
    )


def _has_activity(db: Session, user_id: str, check_date: date) -> bool:
    """Return True if the user logged a meal or workout on the given date."""
    has_meal = (
        db.query(MealLog)
        .filter(MealLog.user_id == user_id, MealLog.logged_date == check_date)
        .first()
    ) is not None
    has_workout = (
        db.query(WorkoutSession)
        .filter(
            WorkoutSession.user_id == user_id,
            func.date(WorkoutSession.created_at) == check_date,
        )
        .first()
    ) is not None
    return has_meal or has_workout


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Update current user profile.
    """
    update_data = payload.model_dump(exclude_none=True)
    for field, value in update_data.items():
        setattr(current_user, field, value)
    
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user
