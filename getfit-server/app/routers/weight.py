from typing import List
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.models.workout import WeightLog
from app.schemas.workout import WeightLogCreate, WeightLogResponse

router = APIRouter(prefix="/weight", tags=["weight"])


@router.get("/", response_model=List[WeightLogResponse])
def get_weight_logs(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return db.query(WeightLog).filter(WeightLog.user_id == current_user.id).order_by(WeightLog.logged_date.desc()).all()


@router.post("/", response_model=WeightLogResponse, status_code=status.HTTP_201_CREATED)
def log_weight(
    payload: WeightLogCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Check if entry for date already exists, update if so
    existing = db.query(WeightLog).filter(
        WeightLog.user_id == current_user.id,
        WeightLog.logged_date == payload.logged_date
    ).first()
    
    if existing:
        existing.weight_kg = payload.weight_kg
        existing.note = payload.note
        db.commit()
        db.refresh(existing)
        return existing

    new_log = WeightLog(
        user_id=current_user.id,
        **payload.model_dump()
    )
    db.add(new_log)
    db.commit()
    db.refresh(new_log)
    return new_log
