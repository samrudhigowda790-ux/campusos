-- Campus OS — Row Level Security (RLS) Policies

create or replace function public.is_admin(uid uuid)
returns boolean
language sql
security definer
stable
as $$
    select exists (
        select 1
        from public.user_roles ur
        join public.roles r on r.id = ur.role_id
        where ur.user_id = uid and r.name = 'admin'
    );
$$;

-- Enable RLS on all tables
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.user_roles enable row level security;
alter table public.announcements enable row level security;
alter table public.events enable row level security;
alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.citations enable row level security;
alter table public.policy_comparisons enable row level security;
alter table public.feedback enable row level security;
alter table public.audit_logs enable row level security;
alter table public.marketplace_listings enable row level security;
alter table public.listing_images enable row level security;
alter table public.purchase_proofs enable row level security;
alter table public.price_assessments enable row level security;
alter table public.comparable_prices enable row level security;
alter table public.listing_reports enable row level security;
alter table public.marketplace_messages enable row level security;

-- Departments: readable by authenticated users, writable by admins
create policy "departments_read" on public.departments for select to authenticated using (true);
create policy "departments_admin_write" on public.departments for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Profiles: users read/update own profile; admins read/manage all
create policy "profiles_read_own_or_admin" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin(auth.uid()));
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles_update_own_or_admin" on public.profiles for update to authenticated using (id = auth.uid() or public.is_admin(auth.uid()));

-- Roles & User Roles: readable by self/admin, writable ONLY by admin
create policy "roles_read" on public.roles for select to authenticated using (true);
create policy "user_roles_read_own_or_admin" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid()));
create policy "user_roles_admin_manage" on public.user_roles for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Announcements & Events: students see published; admins see/manage all
create policy "announcements_read" on public.announcements for select to authenticated using (is_published = true or public.is_admin(auth.uid()));
create policy "announcements_admin_write" on public.announcements for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "events_read" on public.events for select to authenticated using (is_published = true or public.is_admin(auth.uid()));
create policy "events_admin_write" on public.events for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Documents & Chunks: students see ONLY published; admins see/manage all
create policy "documents_read_authorized" on public.documents for select to authenticated using (status = 'published' or public.is_admin(auth.uid()));
create policy "documents_admin_write" on public.documents for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "chunks_read_authorized" on public.document_chunks for select to authenticated using (
    exists (
        select 1 from public.documents d
        where d.id = document_chunks.document_id and (d.status = 'published' or public.is_admin(auth.uid()))
    )
);
create policy "chunks_admin_write" on public.document_chunks for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Chat Sessions, Messages, Citations, Policy Comparisons, Feedback: strictly owner or admin
create policy "chat_sessions_owner" on public.chat_sessions for all to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid())) with check (user_id = auth.uid());
create policy "chat_messages_owner" on public.chat_messages for all to authenticated using (
    exists (select 1 from public.chat_sessions s where s.id = chat_messages.session_id and (s.user_id = auth.uid() or public.is_admin(auth.uid())))
);
create policy "citations_owner" on public.citations for select to authenticated using (
    exists (
        select 1 from public.chat_messages m
        join public.chat_sessions s on s.id = m.session_id
        where m.id = citations.message_id and (s.user_id = auth.uid() or public.is_admin(auth.uid()))
    )
);
create policy "policy_comparisons_owner" on public.policy_comparisons for all to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid())) with check (user_id = auth.uid());
create policy "feedback_owner_or_admin" on public.feedback for all to authenticated using (user_id = auth.uid() or public.is_admin(auth.uid())) with check (user_id = auth.uid());

-- Audit Logs: strictly admin read, backend insert
create policy "audit_logs_admin_read" on public.audit_logs for select to authenticated using (public.is_admin(auth.uid()));

-- Marketplace Listings & Images: active listings readable by authenticated users; sellers manage own; admins moderate all
create policy "listings_read" on public.marketplace_listings for select to authenticated using (status = 'active' or seller_id = auth.uid() or public.is_admin(auth.uid()));
create policy "listings_insert_own" on public.marketplace_listings for insert to authenticated with check (seller_id = auth.uid());
create policy "listings_update_own_or_admin" on public.marketplace_listings for update to authenticated using (seller_id = auth.uid() or public.is_admin(auth.uid()));
create policy "listings_delete_own_or_admin" on public.marketplace_listings for delete to authenticated using (seller_id = auth.uid() or public.is_admin(auth.uid()));

create policy "listing_images_read" on public.listing_images for select to authenticated using (
    exists (select 1 from public.marketplace_listings l where l.id = listing_images.listing_id and (l.status = 'active' or l.seller_id = auth.uid() or public.is_admin(auth.uid())))
);
create policy "listing_images_insert_owner" on public.listing_images for insert to authenticated with check (
    exists (select 1 from public.marketplace_listings l where l.id = listing_images.listing_id and l.seller_id = auth.uid())
);

-- CRITICAL: Purchase Proofs are PRIVATE — only the seller and admins can read them
create policy "purchase_proofs_strict_owner_or_admin" on public.purchase_proofs for select to authenticated using (seller_id = auth.uid() or public.is_admin(auth.uid()));
create policy "purchase_proofs_insert_own" on public.purchase_proofs for insert to authenticated with check (seller_id = auth.uid());
create policy "purchase_proofs_update_own" on public.purchase_proofs for update to authenticated using (seller_id = auth.uid());

-- Price Assessments & Comparables
create policy "price_assessments_read" on public.price_assessments for select to authenticated using (true);
create policy "comparable_prices_read" on public.comparable_prices for select to authenticated using (true);

-- Listing Reports: reporter sees own, admin sees/updates all
create policy "listing_reports_insert" on public.listing_reports for insert to authenticated with check (reporter_id = auth.uid());
create policy "listing_reports_read" on public.listing_reports for select to authenticated using (reporter_id = auth.uid() or public.is_admin(auth.uid()));
create policy "listing_reports_admin_update" on public.listing_reports for update to authenticated using (public.is_admin(auth.uid()));

-- Marketplace Messages: only sender or recipient
create policy "marketplace_messages_participant" on public.marketplace_messages for select to authenticated using (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_admin(auth.uid()));
create policy "marketplace_messages_insert" on public.marketplace_messages for insert to authenticated with check (sender_id = auth.uid());
