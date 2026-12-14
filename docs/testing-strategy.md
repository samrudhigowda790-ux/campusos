# Campus OS — Testing Strategy

## 1. Backend Unit & Integration Tests (`backend/tests/`)
- **Fair Price Estimator Tests (`test_price_estimator.py`)**:
  - Tier 1: Completed comparable transactions
  - Tier 2: Active comparable listings (labeled as asking prices)
  - Tier 3: Invoice-based depreciation & condition fallback
  - Tier 4: Insufficient evidence handling
  - Seller price override separation from AI estimate
- **Policy Diff Tests (`test_policy_diff.py`)**:
  - Deterministic detection of added, removed, and modified lines/sections
- **Image Quality Validator Tests (`test_image_validator.py`)**:
  - Blur detection, low-light/overexposure checks, duplicate perceptual/SHA-256 detection, 3-view completeness
- **Security & RBAC Tests (`test_security_rbac.py`)**:
  - Unauthenticated requests rejected (`401`)
  - Student role blocked from admin endpoints (`403`)
  - Private purchase proofs inaccessible to non-owners
  - File upload validation (invalid MIME/size rejected)
- **RAG & Chunking Tests (`test_rag_pipeline.py`)**:
  - Text chunking with page metadata
  - Insufficient evidence fallback when no chunks match

## 2. Frontend Verification
- TypeScript type checking (`npx tsc --noEmit`)
- ESLint (`npm run lint`)
- Production build (`npm run build`)
