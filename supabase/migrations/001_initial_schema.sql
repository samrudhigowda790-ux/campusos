-- Campus OS — Initial Database Schema
-- Extensions
create extension if not exists "pgcrypto";
create extension if not exists "vector";

-- 1. Departments
create table if not exists public.departments (
    id uuid primary key default gen_random_uuid(),
    code text not null unique,
    name text not null,
    description text,
    created_at timestamptz not null default now()
);

-- 2. Profiles (linked to Supabase auth.users)
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text not null unique,
    full_name text not null,
    student_id text unique,
    department_id uuid references public.departments(id) on delete set null,
    semester int check (semester is null or (semester >= 1 and semester <= 12)),
    avatar_url text,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 3. Roles
create table if not exists public.roles (
    id uuid primary key default gen_random_uuid(),
    name text not null unique check (name in ('student', 'admin')),
    description text
);

-- 4. User Roles
create table if not exists public.user_roles (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    role_id uuid not null references public.roles(id) on delete cascade,
    assigned_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    unique (user_id, role_id)
);

-- 5. Announcements
create table if not exists public.announcements (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    content text not null,
    priority text not null default 'normal' check (priority in ('normal', 'urgent', 'critical')),
    department_id uuid references public.departments(id) on delete set null,
    is_published boolean not null default false,
    published_at timestamptz,
    expires_at timestamptz,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 6. Events & Academic Deadlines
create table if not exists public.events (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    description text,
    event_type text not null default 'event' check (event_type in ('event', 'deadline', 'exam', 'workshop')),
    location text,
    starts_at timestamptz not null,
    ends_at timestamptz,
    department_id uuid references public.departments(id) on delete set null,
    is_published boolean not null default true,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now()
);

-- 7. Institutional Documents (Knowledge Base)
create table if not exists public.documents (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    description text,
    category text not null,
    department_id uuid references public.departments(id) on delete set null,
    version text not null default '1.0',
    parent_document_id uuid references public.documents(id) on delete set null,
    status text not null default 'draft' check (status in ('draft', 'published', 'archived', 'withdrawn')),
    file_path text not null,
    file_name text not null,
    file_type text not null check (file_type in ('pdf', 'docx')),
    file_size_bytes bigint not null check (file_size_bytes > 0),
    page_count int not null default 1,
    uploaded_by uuid references public.profiles(id) on delete set null,
    published_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 8. Document Chunks (Hybrid Vector + Keyword Search)
create table if not exists public.document_chunks (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents(id) on delete cascade,
    chunk_index int not null,
    page_number int not null default 1,
    section_title text,
    content text not null,
    token_count int not null default 0,
    embedding vector(768),
    tsv tsvector generated always as (to_tsvector('english', coalesce(section_title, '') || ' ' || content)) stored,
    created_at timestamptz not null default now(),
    unique (document_id, chunk_index)
);

create index if not exists idx_document_chunks_doc_id on public.document_chunks(document_id);
create index if not exists idx_document_chunks_tsv on public.document_chunks using gin(tsv);
create index if not exists idx_document_chunks_embedding on public.document_chunks using hnsw (embedding vector_cosine_ops);

-- 9. Chat Sessions
create table if not exists public.chat_sessions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    title text not null default 'New Conversation',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 10. Chat Messages
create table if not exists public.chat_messages (
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null references public.chat_sessions(id) on delete cascade,
    role text not null check (role in ('user', 'assistant')),
    content text not null,
    insufficient_evidence boolean not null default false,
    latency_ms int,
    token_usage int,
    created_at timestamptz not null default now()
);

-- 11. Citations
create table if not exists public.citations (
    id uuid primary key default gen_random_uuid(),
    message_id uuid not null references public.chat_messages(id) on delete cascade,
    document_id uuid not null references public.documents(id) on delete cascade,
    chunk_id uuid references public.document_chunks(id) on delete set null,
    page_number int not null default 1,
    excerpt text not null,
    similarity_score float
);

-- 12. Policy Comparisons
create table if not exists public.policy_comparisons (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    base_document_id uuid not null references public.documents(id) on delete cascade,
    target_document_id uuid not null references public.documents(id) on delete cascade,
    added_count int not null default 0,
    removed_count int not null default 0,
    modified_count int not null default 0,
    diff_summary_json jsonb not null default '{}'::jsonb,
    ai_explanation text,
    created_at timestamptz not null default now()
);

-- 13. AI Feedback & Evaluation Metrics
create table if not exists public.feedback (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    message_id uuid not null references public.chat_messages(id) on delete cascade,
    rating text check (rating in ('up', 'down')),
    comment text,
    groundedness_score float check (groundedness_score is null or (groundedness_score >= 0 and groundedness_score <= 1)),
    citation_validity_score float check (citation_validity_score is null or (citation_validity_score >= 0 and citation_validity_score <= 1)),
    retrieval_relevance_score float check (retrieval_relevance_score is null or (retrieval_relevance_score >= 0 and retrieval_relevance_score <= 1)),
    completeness_score float check (completeness_score is null or (completeness_score >= 0 and completeness_score <= 1)),
    created_at timestamptz not null default now()
);

-- 14. Audit Logs
create table if not exists public.audit_logs (
    id uuid primary key default gen_random_uuid(),
    actor_id uuid references public.profiles(id) on delete set null,
    action text not null,
    resource_type text not null,
    resource_id text,
    details_json jsonb not null default '{}'::jsonb,
    ip_address text,
    created_at timestamptz not null default now()
);

-- ============================================================================
-- CAMPUS MARKETPLACE (ISOLATED SCHEMA)
-- ============================================================================

-- 15. Marketplace Listings
create table if not exists public.marketplace_listings (
    id uuid primary key default gen_random_uuid(),
    seller_id uuid not null references public.profiles(id) on delete cascade,
    title text not null,
    description text not null,
    category text not null check (category in (
        'Textbooks', 'Study materials', 'Calculators',
        'Permitted electronics', 'Accessories', 'Approved academic equipment'
    )),
    brand text,
    model text,
    functional_condition text not null check (functional_condition in ('like_new', 'good', 'fair', 'needs_repair')),
    cosmetic_condition text not null check (cosmetic_condition in ('mint', 'minor_wear', 'visible_wear', 'damaged')),
    visible_damage text,
    repairs_history text,
    missing_accessories text,
    warranty_info text,
    usage_months int check (usage_months is null or usage_months >= 0),
    asking_price numeric(10, 2) not null check (asking_price >= 0),
    ai_suggested_price numeric(10, 2),
    price_decision text not null default 'custom_override' check (price_decision in ('accepted_ai', 'custom_override')),
    status text not null default 'active' check (status in ('active', 'sold', 'flagged', 'removed')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 16. Listing Images (Mandatory 3-view capture: front, back, side + optional)
create table if not exists public.listing_images (
    id uuid primary key default gen_random_uuid(),
    listing_id uuid not null references public.marketplace_listings(id) on delete cascade,
    view_type text not null check (view_type in ('front', 'back', 'side', 'damage', 'other')),
    storage_path text not null,
    sha256_hash text not null,
    width int not null,
    height int not null,
    blur_score float not null,
    brightness_score float not null,
    quality_passed boolean not null default false,
    quality_notes text,
    created_at timestamptz not null default now()
);

-- 17. Private Purchase Proofs (Invoices — NEVER exposed in public listings)
create table if not exists public.purchase_proofs (
    id uuid primary key default gen_random_uuid(),
    listing_id uuid not null references public.marketplace_listings(id) on delete cascade,
    seller_id uuid not null references public.profiles(id) on delete cascade,
    storage_path text not null,
    ocr_product_name text,
    ocr_brand_model text,
    ocr_purchase_price numeric(10, 2),
    ocr_purchase_date date,
    ocr_retailer text,
    seller_confirmed boolean not null default false,
    created_at timestamptz not null default now()
);

-- 18. AI Fair Price Assessments
create table if not exists public.price_assessments (
    id uuid primary key default gen_random_uuid(),
    listing_id uuid references public.marketplace_listings(id) on delete cascade,
    tier_used text not null check (tier_used in ('completed_comps', 'active_comps', 'invoice_fallback', 'insufficient_evidence')),
    suggested_min numeric(10, 2),
    suggested_max numeric(10, 2),
    suggested_mid numeric(10, 2),
    confidence text not null check (confidence in ('High', 'Medium', 'Low')),
    factors_json jsonb not null default '[]'::jsonb,
    evidence_summary text not null,
    limitations text not null,
    created_at timestamptz not null default now()
);

-- 19. Comparable Prices
create table if not exists public.comparable_prices (
    id uuid primary key default gen_random_uuid(),
    category text not null,
    brand text not null,
    model text not null,
    condition_grade text not null,
    price numeric(10, 2) not null check (price >= 0),
    source_type text not null check (source_type in ('completed', 'active')),
    recorded_at timestamptz not null default now()
);

-- 20. Listing Reports
create table if not exists public.listing_reports (
    id uuid primary key default gen_random_uuid(),
    listing_id uuid not null references public.marketplace_listings(id) on delete cascade,
    reporter_id uuid not null references public.profiles(id) on delete cascade,
    reason text not null,
    details text,
    status text not null default 'open' check (status in ('open', 'reviewed', 'resolved', 'dismissed')),
    reviewed_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now()
);

-- 21. Marketplace Messages
create table if not exists public.marketplace_messages (
    id uuid primary key default gen_random_uuid(),
    listing_id uuid not null references public.marketplace_listings(id) on delete cascade,
    sender_id uuid not null references public.profiles(id) on delete cascade,
    recipient_id uuid not null references public.profiles(id) on delete cascade,
    content text not null,
    created_at timestamptz not null default now()
);
