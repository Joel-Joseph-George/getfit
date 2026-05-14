import csv
import os
from sqlalchemy.orm import Session
from app.core.database import SessionLocal, engine
from app.models.workout import Exercise
from app.models.food import FoodItem, ServingUnit
from app.models.base import Base

# Path to data directory
DATA_DIR = os.path.join(os.path.dirname(__file__), "../../data")


def seed_exercises(db: Session):
    file_path = os.path.join(DATA_DIR, "megaGymDataset.csv")
    if not os.path.exists(file_path):
        print(f"File not found: {file_path}")
        return

    print("Seeding exercises...")
    with open(file_path, mode="r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        exercises = []
        for row in reader:
            exercise = Exercise(
                title=row["Title"],
                description=row["Desc"],
                type=row["Type"],
                body_part=row["BodyPart"],
                equipment=row["Equipment"],
                level=row["Level"],
                rating=float(row["Rating"]) if row["Rating"] else None,
                is_custom=False
            )
            exercises.append(exercise)
        
        db.bulk_save_objects(exercises)
        db.commit()
    print(f"Successfully seeded {len(exercises)} exercises.")


def seed_foods(db: Session):
    file_path = os.path.join(DATA_DIR, "fitkerala_master_db.csv")
    if not os.path.exists(file_path):
        print(f"File not found: {file_path}")
        return

    print("Seeding foods...")
    with open(file_path, mode="r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        count = 0
        for row in reader:
            food = FoodItem(
                name=row["name"],
                name_malayalam=row["name_malayalam"],
                category=row["category"],
                calories_per_100g=float(row["calories_per_100g"]),
                protein_per_100g=float(row["protein_per_100g"]),
                carbs_per_100g=float(row["carbs_per_100g"]),
                fat_per_100g=float(row["fat_per_100g"]),
                fiber_per_100g=float(row["fiber_per_100g"]),
                is_kerala_item=row["is_kerala_item"].lower() == "true",
                is_verified=True
            )
            db.add(food)
            db.flush()  # To get the food ID

            # Add default serving unit from CSV
            if row["serving_unit"] and row["grams_per_serving"]:
                unit = ServingUnit(
                    food_id=food.id,
                    unit_label=row["serving_unit"],
                    grams_equivalent=float(row["grams_per_serving"])
                )
                db.add(unit)
            
            # Also add a standard 100g unit for everyone
            standard_unit = ServingUnit(
                food_id=food.id,
                unit_label="100g",
                grams_equivalent=100.0
            )
            db.add(standard_unit)
            count += 1
        
        db.commit()
    print(f"Successfully seeded {count} food items.")


def run_seed():
    # Ensure all models are loaded for metadata
    import app.models.user # noqa
    import app.models.workout # noqa
    import app.models.food # noqa
    
    Base.metadata.create_all(bind=engine)
    
    db = SessionLocal()
    try:
        # Check if already seeded to avoid duplicates
        if db.query(Exercise).count() == 0:
            seed_exercises(db)
        else:
            print("Exercises already seeded.")

        if db.query(FoodItem).count() == 0:
            seed_foods(db)
        else:
            print("Foods already seeded.")
            
    finally:
        db.close()


if __name__ == "__main__":
    run_seed()
