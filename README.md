# GetFit (FitKerala) 🏋️‍♂️🥗

A modern, high-performance Personal Fitness Assistant built for the FitKerala community. GetFit helps users log their weight, track workouts, and manage their nutrition with ease.

## 🚀 Architecture

The project is structured as a monorepo with a decoupled frontend and backend, orchestrated by Docker for a seamless developer experience.

- **Frontend**: React + Vite (PWA ready), styled with Tailwind CSS and Shadcn/UI.
- **Backend**: FastAPI (Python) using `uv` for high-performance dependency management.
- **Database**: PostgreSQL with `pgvector` support for future AI-driven features.

## ✅ Validation

Before pushing changes to GitHub, you can verify both Frontend and Backend with a single command (requires Docker to be running):
```bash
npm run validate
```

To get the entire stack running locally, ensure you have **Docker** and **Docker Compose** installed.

1. **Clone the repository**:
   ```bash
   git clone https://github.com/Joel-Joseph-George/getfit.git
   cd getfit
   ```

2. **Setup Environment**:
   Copy the example environment file:
   ```bash
   cp .env.example .env
   ```

3. **Launch the stack**:
   ```bash
   docker compose up --build
   ```

## 🌐 Access Points

Once the stack is up, you can access the following services:

| Service | URL | Description |
| :--- | :--- | :--- |
| **Frontend** | [http://localhost:3001](http://localhost:3001) | Main User Interface |
| **API Docs** | [http://localhost:3000/docs](http://localhost:3000/docs) | Interactive Swagger Documentation |
| **Backend API** | [http://localhost:3000/api/v1](http://localhost:3000/api/v1) | Base API URL |
| **Database** | `localhost:5438` | PostgreSQL Instance |

## 📖 Sub-Project Documentation

For specific instructions on development within each layer, please refer to their respective READMEs:

- [Frontend Documentation](./getfit-web/README.md)
- [Backend Documentation](./getfit-server/README.md)

## 🎯 Project Roadmap

View the [Project Roadmap](./docs/ROADMAP.md) to see planned features and upcoming phases.
