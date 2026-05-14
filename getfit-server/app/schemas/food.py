from typing import Optional
from pydantic import BaseModel, ConfigDict


class ServingUnitBase(BaseModel):
    unit_label: str
    grams_equivalent: float


class ServingUnitResponse(ServingUnitBase):
    model_config = ConfigDict(from_attributes=True)
    id: str


class FoodItemBase(BaseModel):
    name: str
    name_malayalam: Optional[str] = None
    category: str
    calories_per_100g: float
    protein_per_100g: float
    carbs_per_100g: float
    fat_per_100g: float
    fiber_per_100g: float
    is_kerala_item: bool


class FoodItemResponse(FoodItemBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    serving_units: list[ServingUnitResponse]


class MealLogItemBase(BaseModel):
    food_id: str
    serving_unit_id: str
    quantity: float


class MealLogItemCreate(MealLogItemBase):
    pass


class MealLogItemResponse(MealLogItemBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    calories_total: float
    protein_total: float
    carbs_total: float
    fat_total: float


class MealLogBase(BaseModel):
    logged_date: str  # YYYY-MM-DD
    meal_type: str


class MealLogCreate(MealLogBase):
    items: list[MealLogItemCreate]


class MealLogResponse(MealLogBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    user_id: str
    items: list[MealLogItemResponse]


class DailySummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    summary_date: str
    total_calories: float
    total_protein_g: float
    total_carbs_g: float
    total_fat_g: float
