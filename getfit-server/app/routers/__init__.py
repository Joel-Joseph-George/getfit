from .auth import router as auth
from .users import router as users
from .exercises import router as exercises
from .foods import router as foods
from .weight import router as weight
from .workouts import router as workouts
from .nutrition import router as nutrition

__all__ = ["auth", "users", "exercises", "foods", "weight", "workouts", "nutrition"]
