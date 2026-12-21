-- Campus OS — Embedding Model Tracking, Safe Backup & Resumable BGE Migration

alter table public.document_chunks
    add column if not exists embedding_model text not null default 'gemini-embedding-001',
    add column if not exists embedding_backup vector(768),
    add column if not exists embedding_backup_model text;

create index if not exists idx_document_chunks_embedding_model
    on public.document_chunks(embedding_model);

-- Drop legacy 4-arg overload so PostgREST resolves match_document_chunks unambiguously
drop function if exists public.match_document_chunks(vector(768), text, integer, uuid);

-- Preserve existing match_document_chunks signature (optional p_embedding_model default)
create or replace function public.match_document_chunks(
    query_embedding vector(768),
    query_text text,
    match_count integer default 6,
    filter_department_id uuid default null,
    p_embedding_model text default 'BAAI/bge-base-en-v1.5'
)
returns table (
    chunk_id uuid,
    document_id uuid,
    document_title text,
    document_version text,
    page_number integer,
    section_title text,
    content text,
    similarity double precision,
    rank_score double precision
)
language sql
stable
security definer
set search_path = public
as $$
    with semantic as (
        select
            dc.id,
            dc.document_id,
            d.title as document_title,
            d.version as document_version,
            dc.page_number,
            dc.section_title,
            dc.content,
            case
                when query_embedding is not null
                 and dc.embedding is not null
                 and dc.embedding_model = p_embedding_model
                then 1 - (dc.embedding <=> query_embedding)
                else 0.0
            end as sem_score
        from public.document_chunks dc
        join public.documents d on d.id = dc.document_id
        where d.status = 'published'
          and (filter_department_id is null or d.department_id = filter_department_id)
    ),
    fts as (
        select
            dc.id,
            ts_rank_cd(to_tsvector('english', dc.content), plainto_tsquery('english', query_text)) as fts_score
        from public.document_chunks dc
        join public.documents d on d.id = dc.document_id
        where d.status = 'published'
          and (filter_department_id is null or d.department_id = filter_department_id)
          and to_tsvector('english', dc.content) @@ plainto_tsquery('english', query_text)
    )
    select
        s.id as chunk_id,
        s.document_id,
        s.document_title,
        s.document_version,
        s.page_number,
        s.section_title,
        s.content,
        s.sem_score as similarity,
        (0.7 * s.sem_score + 0.3 * coalesce(f.fts_score, 0.0)) as rank_score
    from semantic s
    left join fts f on f.id = s.id
    where s.sem_score > 0.25 or coalesce(f.fts_score, 0.0) > 0
    order by rank_score desc
    limit match_count;
$$;

-- Rollback helper: restores backed-up Gemini embeddings if needed.
create or replace function public.rollback_document_chunks_embeddings()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_updated integer;
begin
    update public.document_chunks
       set embedding = embedding_backup,
           embedding_model = coalesce(embedding_backup_model, 'gemini-embedding-001'),
           embedding_backup = null,
           embedding_backup_model = null
     where embedding_backup is not null;
    get diagnostics v_updated = row_count;
    return v_updated;
end;
$$;

revoke all on function public.rollback_document_chunks_embeddings() from public, anon, authenticated;
grant execute on function public.rollback_document_chunks_embeddings() to service_role;
