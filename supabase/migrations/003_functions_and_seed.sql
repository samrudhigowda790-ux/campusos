-- Campus OS — Hybrid Search RPC, Profile Trigger & Initial Seed Roles/Buckets

-- Hybrid Vector + Keyword Search Function
create or replace function public.match_document_chunks(
    query_embedding vector(768),
    query_text text,
    match_count int default 8,
    filter_department_id uuid default null
)
returns table (
    chunk_id uuid,
    document_id uuid,
    document_title text,
    document_version text,
    document_category text,
    published_at timestamptz,
    page_number int,
    section_title text,
    content text,
    vector_score float,
    keyword_score float,
    hybrid_score float
)
language sql
stable
as $$
    with scored as (
        select
            dc.id as chunk_id,
            d.id as document_id,
            d.title as document_title,
            d.version as document_version,
            d.category as document_category,
            d.published_at,
            dc.page_number,
            dc.section_title,
            dc.content,
            case
                when dc.embedding is not null and query_embedding is not null
                then 1 - (dc.embedding <=> query_embedding)
                else 0.0
            end as vector_score,
            ts_rank_cd(dc.tsv, plainto_tsquery('english', coalesce(query_text, ''))) as keyword_score
        from public.document_chunks dc
        join public.documents d on d.id = dc.document_id
        where d.status = 'published'
          and (filter_department_id is null or d.department_id = filter_department_id or d.department_id is null)
    )
    select
        chunk_id,
        document_id,
        document_title,
        document_version,
        document_category,
        published_at,
        page_number,
        section_title,
        content,
        vector_score,
        keyword_score,
        (0.7 * vector_score + 0.3 * least(keyword_score, 1.0)) as hybrid_score
    from scored
    where vector_score > 0.25 or keyword_score > 0.01
    order by hybrid_score desc
    limit match_count;
$$;

-- Seed default roles
insert into public.roles (name, description)
values
    ('student', 'Standard student access to Campus Core, AI Assistant, and Marketplace'),
    ('admin', 'Administrator access to Knowledge Base, AI Performance Lab, Moderation, and Settings')
on conflict (name) do nothing;

-- Seed default academic departments
insert into public.departments (code, name, description)
values
    ('CSE', 'Computer Science & Engineering', 'Software, AI, Systems, and Computing'),
    ('ECE', 'Electronics & Communication', 'Embedded Systems, VLSI, and Signal Processing'),
    ('MECH', 'Mechanical Engineering', 'Design, Thermodynamics, and Manufacturing'),
    ('ADMIN', 'Campus Administration', 'Registrar, Examination Cell, and Student Affairs')
on conflict (code) do nothing;

-- Create private storage buckets (run in Supabase SQL Editor)
insert into storage.buckets (id, name, public)
values
    ('campus-documents', 'campus-documents', false),
    ('purchase-proofs', 'purchase-proofs', false),
    ('marketplace-images', 'marketplace-images', false)
on conflict (id) do nothing;

-- Auto-create profile and assign default 'student' role when a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    student_role_id uuid;
begin
    insert into public.profiles (id, email, full_name)
    values (
        new.id,
        new.email,
        coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1))
    )
    on conflict (id) do nothing;

    select id into student_role_id from public.roles where name = 'student' limit 1;
    if student_role_id is not null then
        insert into public.user_roles (user_id, role_id)
        values (new.id, student_role_id)
        on conflict (user_id, role_id) do nothing;
    end if;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
