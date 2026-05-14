#!/bin/bash
set -e

# This script runs the same checks as the CI/CD pipeline using Docker containers.
# Ensure your containers are running (docker compose up) before running this.

echo "🔍 Validating Frontend (ESLint)..."
docker compose exec -T frontend pnpm lint || { echo "❌ Frontend lint failed"; exit 1; }

echo "🔍 Validating Backend (Ruff)..."
docker compose exec -T backend uv run ruff check . || { echo "❌ Backend lint failed"; exit 1; }

echo "✅ All validations passed! Safe to push. 🚀"
