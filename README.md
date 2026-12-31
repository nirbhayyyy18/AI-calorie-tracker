# AI Calorie Tracker

Personal-use AI-powered nutrition, calorie, and fitness tracking web application.

## Repository Structure

Single Git repository with two independent projects (**no npm workspaces**):

```text
ai-calorie-tracker/
├── frontend/   # Next.js (App Router) + TypeScript + Tailwind CSS + Recharts + PWA
├── backend/    # Node.js + Express + TypeScript + Zod + plain PostgreSQL SQL + Gemini API
└── docs/       # Product requirements, SQL setup, and deployment notes
```

## Quick Start

### 1. Backend (`backend/`)

```bash
cd backend
cp .env.example .env
# Fill DATABASE_URL, SUPABASE_*, and GEMINI_API_KEY in .env
npm install
npm run db:init    # creates all 14 PostgreSQL tables from sql/schema.sql (no ORM / no RLS)
npm run db:seed    # seeds curated common Indian foods catalogue
npm run dev        # starts Express API on http://localhost:4000
```

### 2. Frontend (`frontend/`)

```bash
cd frontend
cp .env.example .env.local
# Fill NEXT_PUBLIC_API_BASE_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
npm install
npm run dev        # starts Next.js app on http://localhost:3000
```

## Security Notes

- `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` live **only** in `backend/.env`.
- Every protected Express route verifies the Supabase JWT token and filters all queries by `WHERE user_id = $1` (parameterized SQL).
- Meal photos are stored in a private Supabase Storage bucket with signed URLs (when enabled).
- AI food estimates are **never** saved until the user explicitly confirms them.

## Deployment Target

- **Frontend:** Vercel Hobby (Root Directory: `frontend`)
- **Backend:** Google Cloud Compute Engine `e2-micro` Free Tier VM (persistent Node/Express process with PM2 or systemd)
- **Database / Auth / Storage:** Supabase (PostgreSQL + Auth + private Storage bucket)
