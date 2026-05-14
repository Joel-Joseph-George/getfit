from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict


class ExerciseBase(BaseModel):
    title: str
    description: Optional[str] = None
    type: str
    body_part: str
    equipment: str
    level: str
    rating: Optional[float] = None


class ExerciseResponse(ExerciseBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    is_custom: bool


class WorkoutSetBase(BaseModel):
    exercise_id: str
    set_number: int
    weight_kg: float
    reps: int
    comment: Optional[str] = None


class WorkoutSetCreate(WorkoutSetBase):
    pass


class WorkoutSetResponse(WorkoutSetBase):
    model_config = ConfigDict(from_attributes=True)
    id: str


class WorkoutSessionBase(BaseModel):
    title: str
    notes: Optional[str] = None
    started_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None


class WorkoutSessionCreate(WorkoutSessionBase):
    sets: list[WorkoutSetCreate]


class WorkoutSessionResponse(WorkoutSessionBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    user_id: str
    sets: list[WorkoutSetResponse]


class WeightLogBase(BaseModel):
    weight_kg: float
    logged_date: str  # YYYY-MM-DD
    note: Optional[str] = None


class WeightLogCreate(WeightLogBase):
    pass


class WeightLogResponse(WeightLogBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    user_id: str
