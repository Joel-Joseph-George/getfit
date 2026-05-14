from typing import Optional, TYPE_CHECKING
from sqlalchemy import String, Float, Boolean, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.models.base import Base

if TYPE_CHECKING:
    from app.models.user import User


class FoodItem(Base):
    __tablename__ = "food_items"

    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    name_malayalam: Mapped[Optional[str]] = mapped_column(String(200), nullable=True, index=True)
    category: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    
    calories_per_100g: Mapped[float] = mapped_column(Float, nullable=False)
    protein_per_100g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    carbs_per_100g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    fat_per_100g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    fiber_per_100g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    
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

    food_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("food_items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    unit_label: Mapped[str] = mapped_column(String(100), nullable=False)
    # "Piece", "Ladle", "Cup", "100g", etc.
    grams_equivalent: Mapped[float] = mapped_column(Float, nullable=False)

    food_item: Mapped["FoodItem"] = relationship(back_populates="serving_units")
    meal_log_items: Mapped[list["MealLogItem"]] = relationship(back_populates="serving_unit")


class MealLog(Base):
    __tablename__ = "meal_logs"

    user_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    logged_date: Mapped[str] = mapped_column(String(10), nullable=False, index=True)  # YYYY-MM-DD
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    # breakfast | lunch | dinner | snack

    items: Mapped[list["MealLogItem"]] = relationship(
        back_populates="meal_log", cascade="all, delete-orphan"
    )
    user: Mapped["User"] = relationship(back_populates="meal_logs")


class MealLogItem(Base):
    __tablename__ = "meal_log_items"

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
    
    # Calculated totals at log time for performance
    calories_total: Mapped[float] = mapped_column(Float, nullable=False)
    protein_total: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    carbs_total: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    fat_total: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    meal_log: Mapped["MealLog"] = relationship(back_populates="items")
    food_item: Mapped["FoodItem"] = relationship(back_populates="meal_log_items")
    serving_unit: Mapped["ServingUnit"] = relationship(back_populates="meal_log_items")


class DailySummary(Base):
    __tablename__ = "daily_summaries"

    user_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    summary_date: Mapped[str] = mapped_column(String(10), nullable=False, index=True)  # YYYY-MM-DD
    total_calories: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_protein_g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_carbs_g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_fat_g: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    
    user: Mapped["User"] = relationship(back_populates="daily_summaries")
