from typing import List, Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.food import FoodItem
from app.schemas.food import FoodItemResponse

router = APIRouter(prefix="/foods", tags=["foods"])


@router.get("/", response_model=List[FoodItemResponse])
def get_foods(
    skip: int = 0,
    limit: int = 100,
    search: Optional[str] = None,
    category: Optional[str] = None,
    is_kerala_item: Optional[bool] = None,
    db: Session = Depends(get_db)
):
    query = db.query(FoodItem)
    if search:
        query = query.filter(
            (FoodItem.name.ilike(f"%{search}%")) | 
            (FoodItem.name_malayalam.ilike(f"%{search}%"))
        )
    if category:
        query = query.filter(FoodItem.category == category)
    if is_kerala_item is not None:
        query = query.filter(FoodItem.is_kerala_item == is_kerala_item)
    
    return query.offset(skip).limit(limit).all()


@router.get("/{food_id}", response_model=FoodItemResponse)
def get_food(food_id: str, db: Session = Depends(get_db)):
    return db.query(FoodItem).filter(FoodItem.id == food_id).first()
