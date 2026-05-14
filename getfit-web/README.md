# GetFit Frontend (FitKerala) 🌐

The user interface for the GetFit application, built with a focus on speed, aesthetics, and mobile-first experience.

## 🚀 Tech Stack

- **Framework**: [React 19](https://react.dev/)
- **Build Tool**: [Vite](https://vitejs.dev/)
- **Routing**: [TanStack Router](https://tanstack.com/router/latest)
- **State Management**: [Zustand](https://docs.pmnd.rs/zustand/getting-started/introduction)
- **Data Fetching**: [TanStack Query (React Query)](https://tanstack.com/query/latest)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/) + [Shadcn/UI](https://ui.shadcn.com/)
- **Forms**: [React Hook Form](https://react-hook-form.com/) + [Zod](https://zod.dev/)

## 🛠 Local Development

The frontend is served inside Docker on port **3001** with Hot Module Replacement (HMR) enabled.

### Running via Docker (Recommended)
```bash
docker compose up frontend
```

### Running Locally (Without Docker)
Ensure you have [pnpm](https://pnpm.io/) installed:
```bash
cd getfit-web
pnpm install
pnpm dev
```

### Linting & Type Checking
```bash
pnpm lint
```

## 📂 Project Structure

- `src/components/ui`: Base UI components from Shadcn.
- `src/components/app`: Application-specific business components (Forms, Dashboards).
- `src/routes`: File-based routing using TanStack Router.
- `src/store`: Global state management for Auth and UI.
- `src/api`: Axios client and API integration hooks.

## 📱 PWA Support
This application is designed to be a Progressive Web App. PWA assets and configuration are managed via `vite-plugin-pwa`.
