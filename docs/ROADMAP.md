# GetFit Project Roadmap 🎯

This document outlines the planned features and development phases for the GetFit PWA.

## ✅ Phase 1: Foundation (Current)
- [x] Monorepo scaffolding with Docker Compose.
- [x] FastAPI Backend with PostgreSQL + pgvector.
- [x] React 19 Frontend with TanStack Router.
- [x] JWT Authentication & User Registration.
- [x] Premium UI Design System (Shadcn/UI).
- [x] Basic Welcome Dashboard.

## 🚧 Phase 2: Core Fitness Features (Next)
- [ ] **Weight Logger**:
  - Daily weight input with date selection.
  - Interactive charts (Weight over time).
  - Goal setting (Target weight).
- [ ] **Workout Tracker**:
  - Log exercises (Sets, Reps, Weight).
  - Exercise library (categorized by muscle group).
  - History view of past workouts.
- [ ] **Nutrition Log**:
  - Food search (using external API or custom database).
  - Macro tracking (Protein, Carbs, Fats).
  - Daily calorie progress bar.

## 🚀 Phase 3: PWA & Social
- [ ] **PWA Optimization**:
  - Offline mode support.
  - "Add to Home Screen" prompts.
  - Push notifications for reminders.
- [ ] **Social Features**:
  - Share progress with friends.
  - Community leaderboards (optional).
- [ ] **Health Integrations**:
  - Sync with Apple Health / Google Fit.

## 🤖 Phase 4: AI & Personalization
- [ ] **AI Form Coach**: Video-based form analysis using computer vision.
- [ ] **Personalized AI Meal Plans**: Based on macros and user preferences.
- [ ] **Vector Search**: Use `pgvector` for intelligent food and exercise recommendations.
