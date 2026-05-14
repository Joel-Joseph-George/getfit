from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.core.config import settings
from app.core.database import create_all_tables
from app.routers import auth, users, exercises, foods, weight, workouts, nutrition


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Initialize DB tables
    create_all_tables()
    yield
    # Shutdown: Clean up resources if any


app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    lifespan=lifespan,
)

# Set all CORS enabled origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=[str(origin) for origin in settings.ALLOWED_ORIGINS],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Global Exception Handler for standardized error responses
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    import traceback
    if settings.DEBUG:
        traceback.print_exc()
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "message": str(exc) if settings.DEBUG else None},
    )


app.include_router(auth, prefix=settings.API_V1_STR)
app.include_router(users, prefix=settings.API_V1_STR)
app.include_router(exercises, prefix=settings.API_V1_STR)
app.include_router(foods, prefix=settings.API_V1_STR)
app.include_router(weight, prefix=settings.API_V1_STR)
app.include_router(workouts, prefix=settings.API_V1_STR)
app.include_router(nutrition, prefix=settings.API_V1_STR)


@app.get("/health")
def health_check():
    return {"status": "healthy", "app": settings.APP_NAME}
