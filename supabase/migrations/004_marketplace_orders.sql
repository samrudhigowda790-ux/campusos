-- Campus OS — Marketplace Multi-Seller Orders & Atomic Checkout

create table if not exists public.marketplace_orders (
    id uuid primary key default gen_random_uuid(),
    buyer_id uuid not null references public.profiles(id) on delete cascade,
    seller_id uuid not null references public.profiles(id) on delete cascade,
    status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled')),
    total_amount numeric(10, 2) not null check (total_amount >= 0),
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint marketplace_orders_buyer_not_seller check (buyer_id <> seller_id)
);

create index if not exists idx_marketplace_orders_buyer on public.marketplace_orders(buyer_id, created_at desc);
create index if not exists idx_marketplace_orders_seller on public.marketplace_orders(seller_id, created_at desc);

create table if not exists public.marketplace_order_items (
    id uuid primary key default gen_random_uuid(),
    order_id uuid not null references public.marketplace_orders(id) on delete cascade,
    listing_id uuid not null references public.marketplace_listings(id) on delete restrict,
    listing_title text not null,
    quantity integer not null check (quantity > 0),
    unit_price numeric(10, 2) not null check (unit_price >= 0),
    line_total numeric(10, 2) not null check (line_total >= 0)
);

create index if not exists idx_marketplace_order_items_order on public.marketplace_order_items(order_id);

alter table public.marketplace_orders enable row level security;
alter table public.marketplace_order_items enable row level security;

create policy "orders_read_participant_or_admin" on public.marketplace_orders
    for select to authenticated
    using (buyer_id = auth.uid() or seller_id = auth.uid() or public.is_admin(auth.uid()));

create policy "orders_insert_buyer" on public.marketplace_orders
    for insert to authenticated
    with check (buyer_id = auth.uid() and seller_id <> auth.uid());

create policy "orders_update_participant_or_admin" on public.marketplace_orders
    for update to authenticated
    using (buyer_id = auth.uid() or seller_id = auth.uid() or public.is_admin(auth.uid()));

create policy "order_items_read_participant_or_admin" on public.marketplace_order_items
    for select to authenticated
    using (
        exists (
            select 1 from public.marketplace_orders o
            where o.id = order_id
              and (o.buyer_id = auth.uid() or o.seller_id = auth.uid() or public.is_admin(auth.uid()))
        )
    );

create policy "order_items_insert_buyer" on public.marketplace_order_items
    for insert to authenticated
    with check (
        exists (
            select 1 from public.marketplace_orders o
            where o.id = order_id and o.buyer_id = auth.uid()
        )
    );

-- Atomic multi-seller checkout RPC: locks/validates listings, computes totals from DB, and creates all seller orders in one transaction.
create or replace function public.create_marketplace_orders_atomic(
    p_buyer_id uuid,
    p_orders jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_order jsonb;
    v_item jsonb;
    v_order_id uuid;
    v_seller_id uuid;
    v_listing record;
    v_qty integer;
    v_unit_price numeric(10, 2);
    v_line_total numeric(10, 2);
    v_order_total numeric(10, 2);
    v_created jsonb := '[]'::jsonb;
begin
    for v_order in select * from jsonb_array_elements(p_orders)
    loop
        v_seller_id := (v_order->>'seller_id')::uuid;
        if v_seller_id = p_buyer_id then
            raise exception 'Cannot purchase your own listing';
        end if;

        v_order_total := 0;
        insert into public.marketplace_orders (buyer_id, seller_id, status, total_amount, notes)
        values (p_buyer_id, v_seller_id, 'pending', 0, v_order->>'notes')
        returning id into v_order_id;

        for v_item in select * from jsonb_array_elements(v_order->'items')
        loop
            v_qty := (v_item->>'quantity')::integer;
            if v_qty is null or v_qty <= 0 then
                raise exception 'Invalid quantity';
            end if;

            select id, title, asking_price, status, seller_id
              into v_listing
              from public.marketplace_listings
             where id = (v_item->>'listing_id')::uuid
               for update;

            if not found or v_listing.status <> 'active' then
                raise exception 'Listing is not available';
            end if;
            if v_listing.seller_id <> v_seller_id then
                raise exception 'Listing seller mismatch';
            end if;

            v_unit_price := round(v_listing.asking_price, 2);
            v_line_total := round(v_unit_price * v_qty, 2);
            v_order_total := v_order_total + v_line_total;

            insert into public.marketplace_order_items (
                order_id, listing_id, listing_title, quantity, unit_price, line_total
            )
            values (
                v_order_id, v_listing.id, v_listing.title, v_qty, v_unit_price, v_line_total
            );
        end loop;

        update public.marketplace_orders
           set total_amount = v_order_total
         where id = v_order_id;

        v_created := v_created || jsonb_build_array(
            jsonb_build_object(
                'id', v_order_id,
                'seller_id', v_seller_id,
                'status', 'pending',
                'total_amount', v_order_total
            )
        );
    end loop;

    return v_created;
end;
$$;

revoke all on function public.create_marketplace_orders_atomic(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_marketplace_orders_atomic(uuid, jsonb) to service_role;
