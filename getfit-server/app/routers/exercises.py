from typing import List, Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.workout import Exercise
from app.schemas.workout import ExerciseResponse

router = APIRouter(prefix="/exercises", tags=["exercises"])


@router.get("/", response_model=List[ExerciseResponse])
def get_exercises(
    skip: int = 0,
    limit: int = 100,
    search: Optional[str] = None,
    body_part: Optional[str] = None,
    equipment: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(Exercise)
    if search:
        query = query.filter(Exercise.title.ilike(f"%{search}%"))
    if body_part:
        query = query.filter(Exercise.body_part == body_part)
    if equipment:
        query = query.filter(Exercise.equipment == equipment)
    
    return query.offset(skip).limit(limit).all()


@router.get("/{exercise_id}", response_model=ExerciseResponse)
def get_exercise(exercise_id: str, db: Session = Depends(get_db)):
    return db.query(Exercise).filter(Exercise.id == exercise_id).first_or_404()
