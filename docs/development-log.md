# Campus OS — Development Log

## 2026-12-14 — Initial Implementation & Project Audit / Stabilisation
- **Phase 0 & 1**: Verified environment (Node.js v24.21.0, npm 11.19.0, Git 2.54.0, Python 3.14.8). Created `.gitignore`, `README.md`, environment templates, and `docs/` specifications.
- **Database & RLS**: Created `supabase/migrations/001_initial_schema.sql`, `002_rls_policies.sql`, and `003_functions_and_seed.sql` covering 21 tables, `pgvector` HNSW & `tsvector` GIN indexes, `match_document_chunks` hybrid search RPC, private storage buckets, strict RLS policies, and `handle_new_user()` signup trigger.
- **Backend (FastAPI)**: Implemented modular services (`document_service.py`, `policy_diff_service.py`, `image_validator_service.py`, `price_estimator_service.py`, `ai_service.py`) and 8 routers (`health`, `auth`, `campus_core`, `knowledge_base`, `assistant`, `policies`, `marketplace`, `admin`).
- **Audit & Stabilisation Fixes**:
  - Fixed all 7 ESLint `react-hooks/set-state-in-effect` errors across `AuthProvider.tsx`, `dashboard`, `assistant`, `knowledge`, `marketplace`, `admin`, and `admin/ai-lab`.
  - Added missing `handle_new_user()` PostgreSQL trigger in `003_functions_and_seed.sql` so new signups automatically receive a `profiles` row and `student` role.
  - Added signed URL attachment for `listing_images` in `marketplace.py` (never touching `purchase_proofs`).
  - Added `frontend/src/app/marketplace/[id]/page.tsx` for listing details, 3-view photo gallery, and buyer-seller messaging.
  - Added Event creation and User Role management panels to `frontend/src/app/admin/page.tsx`.
  - Activated `@limiter.limit` rate limiting on AI chat, document upload, image validation, and invoice OCR endpoints.
- **Verification**:
  - Backend `pytest`: **15/15 passed** (`test_image_validator.py`, `test_policy_diff.py`, `test_price_estimator.py`, `test_security_rbac.py`).
  - Frontend `npm run lint`: **0 errors, 0 warnings**.
  - Frontend `tsc --noEmit`: **0 errors**.
  - Frontend `npm run build`: Verified production build.
