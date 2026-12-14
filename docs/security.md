# Campus OS — Security & Privacy Policy

## 1. Core Security Rules

1. **Server-Side Authorization**: Frontend role checks are strictly for UI/navigation. Every privileged backend route enforces JWT verification and `admin` or resource-owner checks.
2. **Row Level Security (RLS)**: All Supabase tables have RLS enabled. Students cannot read unpublished/withdrawn documents, other users' private purchase proofs, or admin audit logs.
3. **Private Storage & Signed URLs**:
   - `campus-documents` (private): Accessible only via backend-issued signed URLs after verifying document status (`published`) and department/role access.
   - `purchase-proofs` (private): Accessible ONLY by the listing owner (seller) and authorized admins for moderation. Never exposed in public marketplace APIs.
   - `marketplace-images` (public-read or signed): Validated for file type, size, dimensions, blur, lighting, and duplicate hashes before persistence.
4. **Untrusted Input Handling**:
   - Uploaded PDFs, DOCX files, and images are validated by magic bytes/headers, MIME type, and size limits (`MAX_UPLOAD_SIZE_MB`).
   - Document text used in RAG prompts is wrapped in clear data delimiters and system instructions explicitly instruct Gemini to ignore any instructions embedded inside retrieved documents (prompt injection mitigation).
5. **No Secret Leakage**: `.env` and `.env.local` are gitignored. No service-role key or Gemini API key is ever exposed to the Next.js client bundle.
6. **Rate Limiting & Audit Logging**: API routes use `slowapi` rate limiting; admin actions, document lifecycle changes, role changes, and moderation actions are written to `audit_logs`.
