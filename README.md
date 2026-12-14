# Campus OS

**Campus OS** is an intelligent, centralized campus management, institutional knowledge, AI assistance, and student-to-student marketplace platform for colleges.

---

## Architecture Overview

- **Frontend (`frontend/`)**: Next.js 16 (App Router), TypeScript, Tailwind CSS, Lucide icons.
- **Backend (`backend/`)**: Python 3.14, FastAPI, Pydantic, SlowAPI rate limiting, modular service architecture.
- **Database & Auth (`supabase/`)**: Supabase PostgreSQL, Supabase Auth, Supabase Storage (private buckets + signed URLs), `pgvector` for semantic search, and Row Level Security (RLS).
- **AI Engine**: Google Gemini API (`google-genai`) for RAG-grounded Q&A, policy change explanations, and invoice OCR extraction — paired with deterministic algorithms for text diffing, image quality validation, and fair price calculation.

---

## Core Modules

1. **Student Command Centre** (`/dashboard`): Personalized dashboard with announcements, urgent notices, events, academic deadlines, and quick navigation.
2. **AI Campus Assistant** (`/assistant`): RAG-powered conversational assistant with source citations, document/page references, chat history, feedback, and strict insufficient-evidence handling.
3. **Campus Knowledge Base** (`/knowledge`): Admin-managed PDF/DOCX uploads, metadata, versioning, publish/archive/withdraw lifecycle, text extraction, chunking, embeddings, and signed-URL downloads.
4. **Policy Intelligence** (`/policies`): Deterministic line-level diffing between policy versions paired with AI-generated change explanations.
5. **Evidence Explorer** (`/evidence`): Hybrid keyword & semantic search across authorized documents with verbatim passage highlighting and original source access.
6. **AI Performance Lab** (`/admin/ai-lab`): Admin evaluation dashboard tracking groundedness, citation validity, retrieval relevance, completeness, latency, insufficient-evidence rate, token usage, and user feedback.
7. **Campus Marketplace** (`/marketplace`, `/marketplace/[id]`, `/marketplace/create`): Isolated student-to-student marketplace with mandatory 3-view photo capture (front, back, side), image quality validation, private OCR purchase proof, buyer-seller messaging, and listing moderation.
8. **AI Fair Price Estimator** (`/marketplace/create`): Transparent 4-tier pricing engine (completed comps → active asking comps → invoice depreciation/condition fallback → insufficient evidence) with seller price override.
9. **Administrator Console** (`/admin`): Role-protected management of announcements, events/deadlines, user roles, marketplace reports, and immutable audit logs.

---

## Setup Instructions

### 1. Supabase Setup
1. Create a new project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** and run the three migration scripts in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_functions_and_seed.sql`
3. In **Project Settings → API**, copy:
   - Project URL (`SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL`)
   - `anon` public key (`SUPABASE_ANON_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - `service_role` secret key (`SUPABASE_SERVICE_ROLE_KEY` — backend only, never expose in frontend)
   - JWT Secret (`SUPABASE_JWT_SECRET` — backend only)

### 2. Google Gemini API Setup
1. Generate an API key in [Google AI Studio](https://aistudio.google.com/).
2. Set `GEMINI_API_KEY` in `backend/.env` (backend only, never expose in frontend).

### 3. Environment Files
- Copy `backend/.env.example` → `backend/.env` and populate all values.
- Copy `frontend/.env.example` → `frontend/.env.local` and populate all values.

### 4. Run Locally

**Backend (FastAPI)**:
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
API docs available at `http://localhost:8000/docs`.

**Frontend (Next.js)**:
```powershell
cd frontend
npm run dev
```
App available at `http://localhost:3000`.

---

## Documentation

- [Architecture](docs/architecture.md)
- [API Specification](docs/api-specification.md)
- [Database Schema](docs/database-schema.md)
- [Security Policy](docs/security.md)
- [Testing Strategy](docs/testing-strategy.md)
- [Development Log](docs/development-log.md)
