# Campus OS — System Architecture

## 1. High-Level Architecture

Campus OS uses a decoupled **Next.js (App Router)** frontend and a **FastAPI** backend backed by **Supabase** (PostgreSQL + `pgvector` + Auth + Storage) and **Google Gemini API**.

```
+-------------------------------------------------------------------+
|                     Frontend (Next.js / Vercel)                   |
|  - Student Command Centre   - AI Campus Assistant                 |
|  - Knowledge Base           - Policy Intelligence                 |
|  - Evidence Explorer        - AI Performance Lab (Admin)          |
|  - Campus Marketplace       - AI Fair Price Estimator             |
|  - Admin Dashboard                                                |
+-------------------------------------------------------------------+
                                  |
                     HTTPS + Supabase JWT (Bearer)
                                  |
+-------------------------------------------------------------------+
|                     Backend (FastAPI / Render)                    |
|  - Auth & RBAC Middleware (JWT verification, role enforcement)    |
|  - Campus Core Service (Departments, Announcements, Events)       |
|  - Knowledge Base Service (Upload validation, PDF/DOCX, Chunking) |
|  - RAG & Assistant Service (Hybrid search, Gemini grounded Q&A)   |
|  - Policy Diff Service (Deterministic diff + AI explanation)      |
|  - Evaluation Service (AI Performance Lab metrics & feedback)     |
|  - Marketplace Service (Listings, 3-view image quality, Reports)  |
|  - Fair Price Engine (4-tier deterministic pricing + OCR)         |
|  - Audit Log Service (Immutable security & admin action trail)    |
+-------------------------------------------------------------------+
                                  |
          +-----------------------+-----------------------+
          |                                               |
+-----------------------------+             +-----------------------+
|   Supabase Platform         |             |  Google Gemini API    |
|  - PostgreSQL + pgvector    |             |  - Text Generation    |
|  - Supabase Auth (JWT)      |             |  - Embeddings         |
|  - Private Storage Buckets  |             |  - Multimodal OCR     |
|  - Row Level Security (RLS) |             |                       |
+-----------------------------+             +-----------------------+
```

## 2. Architectural Principles

1. **Isolation of Marketplace**: Marketplace tables, routes, services, and storage buckets (`marketplace-images`, `purchase-proofs`) are logically isolated from institutional Knowledge Base and Campus Core modules.
2. **Deterministic + AI Separation**:
   - Policy diffs are computed deterministically (`difflib`) before Gemini explains them.
   - Fair price calculations are computed by a deterministic 4-tier pricing engine; Gemini extracts invoice fields and explains factors without altering the calculated price.
   - AI Campus Assistant answers strictly from retrieved chunks; insufficient evidence triggers an explicit refusal/uncertainty response.
3. **Defense in Depth**:
   - Every protected FastAPI endpoint verifies the Supabase JWT and checks server-side roles (`student` vs `admin`).
   - Database tables enforce Row Level Security (RLS) so direct queries cannot bypass authorization.
   - Private files (knowledge documents, purchase invoices) reside in private Supabase Storage buckets accessed only via short-lived signed URLs after authorization checks.
