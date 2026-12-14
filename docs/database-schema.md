# Campus OS — Database Schema (Supabase PostgreSQL + pgvector)

## Extensions
- `uuid-ossp` / `pgcrypto` for UUID generation
- `vector` (`pgvector`) for 768-dimensional Gemini `text-embedding-004` embeddings

## Tables

### Identity & RBAC
- `departments`: `id`, `code`, `name`, `description`, `created_at`
- `profiles`: `id` (FK `auth.users`), `email`, `full_name`, `student_id`, `department_id`, `semester`, `avatar_url`, `is_active`, `created_at`, `updated_at`
- `roles`: `id`, `name` (`student`, `admin`), `description`
- `user_roles`: `id`, `user_id`, `role_id`, `assigned_by`, `created_at`

### Campus Core
- `announcements`: `id`, `title`, `content`, `priority` (`normal`, `urgent`, `critical`), `department_id` (nullable = campus-wide), `is_published`, `published_at`, `expires_at`, `created_by`, `created_at`, `updated_at`
- `events`: `id`, `title`, `description`, `event_type` (`event`, `deadline`, `exam`, `workshop`), `location`, `starts_at`, `ends_at`, `department_id`, `is_published`, `created_by`, `created_at`

### Knowledge Base & RAG
- `documents`: `id`, `title`, `description`, `category`, `department_id`, `version`, `parent_document_id`, `status` (`draft`, `published`, `archived`, `withdrawn`), `file_path`, `file_name`, `file_type`, `file_size_bytes`, `page_count`, `uploaded_by`, `published_at`, `created_at`, `updated_at`
- `document_chunks`: `id`, `document_id`, `chunk_index`, `page_number`, `section_title`, `content`, `token_count`, `embedding` (`vector(768)`), `tsv` (`tsvector` generated for keyword search), `created_at`
- `chat_sessions`: `id`, `user_id`, `title`, `created_at`, `updated_at`
- `chat_messages`: `id`, `session_id`, `role` (`user`, `assistant`), `content`, `insufficient_evidence`, `latency_ms`, `token_usage`, `created_at`
- `citations`: `id`, `message_id`, `document_id`, `chunk_id`, `page_number`, `excerpt`, `similarity_score`
- `policy_comparisons`: `id`, `user_id`, `base_document_id`, `target_document_id`, `added_count`, `removed_count`, `modified_count`, `diff_summary_json`, `ai_explanation`, `created_at`
- `feedback`: `id`, `user_id`, `message_id`, `rating` (`up`, `down`), `comment`, `groundedness_score`, `citation_validity_score`, `retrieval_relevance_score`, `completeness_score`, `created_at`

### Audit & Platform
- `audit_logs`: `id`, `actor_id`, `action`, `resource_type`, `resource_id`, `details_json`, `ip_address`, `created_at`

### Campus Marketplace (Isolated)
- `marketplace_listings`: `id`, `seller_id`, `title`, `description`, `category`, `brand`, `model`, `functional_condition`, `cosmetic_condition`, `visible_damage`, `repairs_history`, `missing_accessories`, `warranty_info`, `usage_months`, `asking_price`, `ai_suggested_price`, `price_decision` (`accepted_ai`, `custom_override`), `status` (`active`, `sold`, `flagged`, `removed`), `created_at`, `updated_at`
- `listing_images`: `id`, `listing_id`, `view_type` (`front`, `back`, `side`, `damage`, `other`), `storage_path`, `sha256_hash`, `width`, `height`, `blur_score`, `brightness_score`, `quality_passed`, `quality_notes`, `created_at`
- `purchase_proofs`: `id`, `listing_id`, `seller_id`, `storage_path`, `ocr_product_name`, `ocr_brand_model`, `ocr_purchase_price`, `ocr_purchase_date`, `ocr_retailer`, `seller_confirmed`, `created_at` (PRIVATE - RLS restricted to owner & admin)
- `price_assessments`: `id`, `listing_id`, `tier_used` (`completed_comps`, `active_comps`, `invoice_fallback`, `insufficient_evidence`), `suggested_min`, `suggested_max`, `suggested_mid`, `confidence` (`High`, `Medium`, `Low`), `factors_json`, `evidence_summary`, `limitations`, `created_at`
- `comparable_prices`: `id`, `category`, `brand`, `model`, `condition_grade`, `price`, `source_type` (`completed`, `active`), `recorded_at`
- `listing_reports`: `id`, `listing_id`, `reporter_id`, `reason`, `details`, `status` (`open`, `reviewed`, `resolved`, `dismissed`), `reviewed_by`, `created_at`
- `marketplace_messages`: `id`, `listing_id`, `sender_id`, `recipient_id`, `content`, `created_at`
