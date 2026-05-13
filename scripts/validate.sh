#!/bin/bash
set -e

echo "🔍 Validating Frontend..."
cd getfit-web && pnpm lint
cd ..

echo "🔍 Validating Backend..."
cd getfit-server && uv run ruff check .
cd ..

echo "✅ All validations passed!"
