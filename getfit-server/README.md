# GetFit Backend (FitKerala) ⚙️

The robust API powering GetFit, built for high performance and type safety.

## 🚀 Tech Stack

- **Framework**: [FastAPI](https://fastapi.tiangolo.com/)
- **Package Manager**: [uv](https://github.com/astral-sh/uv)
- **ORM**: [SQLAlchemy 2.0](https://www.sqlalchemy.org/)
- **Migrations**: [Alembic](https://alembic.sqlalchemy.org/en/latest/)
- **Validation**: [Pydantic v2](https://docs.pydantic.dev/latest/)
- **Auth**: [JOSE (JWT)](https://python-jose.readthedocs.io/en/latest/) + [Passlib](https://passlib.readthedocs.io/en/stable/)

## 🛠 Local Development

The backend is served inside Docker on port **3000** with auto-reload enabled.

### Running via Docker (Recommended)
```bash
docker compose up backend
```

### Running Locally (Without Docker)
Ensure you have `uv` installed:
```bash
cd getfit-server
uv sync
uv run uvicorn app.main:app --reload
```

### Linting
```bash
uv run ruff check .
```

## 📚 API Documentation

Once the server is running, the interactive Swagger documentation is available at:
[http://localhost:3000/docs](http://localhost:3000/docs)

## 🗄 Database Management

### Initializing the Database
The database tables are automatically created on startup using `Base.metadata.create_all`. 

### Migrations (Future)
As the project grows, use Alembic for migrations:
```bash
# Generate a new migration
docker compose exec backend alembic revision --autogenerate -m "description"

# Apply migrations
docker compose exec backend alembic upgrade head
```
