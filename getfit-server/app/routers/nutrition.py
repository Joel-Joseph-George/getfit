from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.models.food import FoodItem, ServingUnit, MealLog, MealLogItem, DailySummary
from app.schemas.food import MealLogCreate, MealLogResponse, DailySummaryResponse

router = APIRouter(prefix="/nutrition", tags=["nutrition"])


@router.get("/logs", response_model=List[MealLogResponse])
def get_meal_logs(
    date: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return db.query(MealLog).filter(
        MealLog.user_id == current_user.id,
        MealLog.logged_date == date
    ).all()


@router.post("/logs", response_model=MealLogResponse, status_code=status.HTTP_201_CREATED)
def log_meal(
    payload: MealLogCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    meal_log = MealLog(
        user_id=current_user.id,
        logged_date=payload.logged_date,
        meal_type=payload.meal_type
    )
    db.add(meal_log)
    db.flush()

    for item in payload.items:
        food = db.query(FoodItem).filter(FoodItem.id == item.food_id).first()
        unit = db.query(ServingUnit).filter(ServingUnit.id == item.serving_unit_id).first()
        
        if not food or not unit:
            continue
            
        # Calculate macros: (value_per_100g / 100) * grams_per_unit * quantity
        factor = (unit.grams_equivalent * item.quantity) / 100.0
        
        log_item = MealLogItem(
            meal_log_id=meal_log.id,
            food_id=item.food_id,
            serving_unit_id=item.serving_unit_id,
            quantity=item.quantity,
            calories_total=food.calories_per_100g * factor,
            protein_total=food.protein_per_100g * factor,
            carbs_total=food.carbs_per_100g * factor,
            fat_total=food.fat_per_100g * factor
        )
        db.add(log_item)

    db.commit()
    db.refresh(meal_log)
    
    # Update Daily Summary (simplistic approach for now)
    update_daily_summary(current_user.id, payload.logged_date, db)
    
    return meal_log


@router.get("/summary", response_model=DailySummaryResponse)
def get_daily_summary(
    date: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    summary = db.query(DailySummary).filter(
        DailySummary.user_id == current_user.id,
        DailySummary.summary_date == date
    ).first()
    
    if not summary:
        return DailySummaryResponse(
            summary_date=date,
            total_calories=0,
            total_protein_g=0,
            total_carbs_g=0,
            total_fat_g=0
        )
    return summary


def update_daily_summary(user_id: str, date: str, db: Session):
    # Recalculate everything for that day
    logs = db.query(MealLog).filter(
        MealLog.user_id == user_id,
        MealLog.logged_date == date
    ).all()
    
    totals = {
        "calories": 0.0,
        "protein": 0.0,
        "carbs": 0.0,
        "fat": 0.0
    }
    
    for log in logs:
        for item in log.items:
            totals["calories"] += item.calories_total
            totals["protein"] += item.protein_total
            totals["carbs"] += item.carbs_total
            totals["fat"] += item.fat_total
            
    summary = db.query(DailySummary).filter(
        DailySummary.user_id == user_id,
        DailySummary.summary_date == date
    ).first()
    
    if not summary:
        summary = DailySummary(user_id=user_id, summary_date=date)
        db.add(summary)
        
    summary.total_calories = totals["calories"]
    summary.total_protein_g = totals["protein"]
    summary.total_carbs_g = totals["carbs"]
    summary.total_fat_g = totals["fat"]
    
    db.commit()

@router.delete("/logs/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_meal_log(
    log_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    log = db.query(MealLog).filter(
        MealLog.id == log_id,
        MealLog.user_id == current_user.id
    ).first()
    
    if not log:
        raise HTTPException(status_code=404, detail="Log not found")
        
    date = log.logged_date
    db.delete(log)
    db.commit()
    
    # Update Daily Summary
    update_daily_summary(current_user.id, date, db)
    return None
