from datetime import date
from typing import Optional
from pydantic import BaseModel, EmailStr, ConfigDict


class UserBase(BaseModel):
    name: str
    email: EmailStr


class UserCreate(UserBase):
    password: str


class UserUpdate(BaseModel):
    name: Optional[str] = None
    height_cm: Optional[float] = None
    goal_weight_kg: Optional[float] = None
    goal_type: Optional[str] = None
    goal_calories: Optional[float] = None
    goal_protein_g: Optional[float] = None
    date_of_birth: Optional[date] = None


class UserResponse(UserBase):
    model_config = ConfigDict(from_attributes=True)

    id: str
    height_cm: Optional[float]
    goal_weight_kg: Optional[float]
    goal_type: Optional[str]
    goal_calories: Optional[float]
    goal_protein_g: Optional[float]
    date_of_birth: Optional[date]
    is_active: bool
