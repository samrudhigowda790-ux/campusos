# Campus OS — API Specification

Base URL: `http://localhost:8000/api/v1` (Interactive OpenAPI docs at `/docs`)

## Authentication
All protected endpoints require `Authorization: Bearer <supabase_access_token>`.

## Endpoints

### Health & Auth
- `GET /health` — Service health check
- `GET /api/v1/auth/me` — Current user profile and resolved roles

### Campus Core
- `GET /api/v1/departments` — List departments
- `GET /api/v1/announcements` — List published announcements (filtered by user department)
- `POST /api/v1/announcements` *(Admin)* — Create announcement
- `PATCH /api/v1/announcements/{id}` *(Admin)* — Update/publish announcement
- `DELETE /api/v1/announcements/{id}` *(Admin)* — Delete announcement
- `GET /api/v1/events` — List published events & deadlines
- `POST /api/v1/events` *(Admin)* — Create event/deadline
- `DELETE /api/v1/events/{id}` *(Admin)* — Delete event

### Knowledge Base
- `GET /api/v1/documents` — List authorized documents (students see `published` only; admins see all)
- `POST /api/v1/documents/upload` *(Admin)* — Upload PDF/DOCX, validate, extract text, chunk, embed
- `PATCH /api/v1/documents/{id}/status` *(Admin)* — Publish, archive, or withdraw document
- `GET /api/v1/documents/{id}/download` — Generate short-lived signed URL for authorized document
- `GET /api/v1/evidence/search` — Hybrid semantic + keyword search across authorized chunks

### AI Campus Assistant
- `GET /api/v1/chat/sessions` — List user's chat sessions
- `POST /api/v1/chat/ask` — Ask a question (RAG retrieval + Gemini grounded answer + citations)
- `GET /api/v1/chat/sessions/{id}/messages` — Get session message history & citations
- `POST /api/v1/chat/feedback` — Submit thumbs up/down feedback on an assistant message

### Policy Intelligence
- `POST /api/v1/policies/compare` — Deterministic diff between two document versions + Gemini explanation

### AI Performance Lab *(Admin)*
- `GET /api/v1/admin/ai-metrics` — Real aggregated metrics (groundedness, citation validity, latency, failure rate, feedback)

### Campus Marketplace
- `GET /api/v1/marketplace/listings` — Browse/search/filter active listings (never exposes purchase proofs)
- `GET /api/v1/marketplace/listings/{id}` — Listing details + seller asking price + AI price assessment summary
- `POST /api/v1/marketplace/listings` — Create listing (requires 3-view photos: front, back, side)
- `PATCH /api/v1/marketplace/listings/{id}` — Update own listing
- `POST /api/v1/marketplace/validate-image` — Validate photo quality (blur, brightness, duplicate hash)
- `POST /api/v1/marketplace/invoice-ocr` — Upload private purchase proof & extract fields via Gemini OCR
- `POST /api/v1/marketplace/estimate-price` — Run 4-tier deterministic Fair Price Estimator
- `POST /api/v1/marketplace/listings/{id}/report` — Report suspicious listing
- `GET /api/v1/marketplace/listings/{id}/messages` — View messages for a listing
- `POST /api/v1/marketplace/listings/{id}/messages` — Send buyer-seller message

### Admin Management *(Admin)*
- `GET /api/v1/admin/overview` — Real counts & system status
- `GET /api/v1/admin/users` — List users & roles
- `PATCH /api/v1/admin/users/{id}/role` — Assign/update user role
- `GET /api/v1/admin/reports` — List marketplace reports
- `PATCH /api/v1/admin/reports/{id}` — Moderate listing report
- `GET /api/v1/admin/audit-logs` — View immutable audit trail
