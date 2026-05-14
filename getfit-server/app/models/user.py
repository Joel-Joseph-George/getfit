from datetime import date
from typing import Optional, TYPE_CHECKING
from sqlalchemy import String, Float, Date, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.models.base import Base

if TYPE_CHECKING:
    from app.models.workout import WeightLog, WorkoutSession
    from app.models.food import MealLog, DailySummary


class User(Base):
    __tablename__ = "users"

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

    # Relationships
    weight_logs: Mapped[list["WeightLog"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    workout_sessions: Mapped[list["WorkoutSession"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    meal_logs: Mapped[list["MealLog"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    daily_summaries: Mapped[list["DailySummary"]] = relationship(back_populates="user", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<User {self.email}>"
