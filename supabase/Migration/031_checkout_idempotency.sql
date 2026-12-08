create table if not exists public.checkout_idempotency (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null check (char_length(idempotency_key) between 16 and 128),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  state text not null default 'processing'
    check (state in ('processing','initialized','failed')),
  checkout_group_id uuid,
  payment_reference text,
  response_payload jsonb,
  error_code text check (error_code is null or char_length(error_code) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint checkout_idempotency_initialized_response check (
    (state = 'initialized' and response_payload is not null and checkout_group_id is not null and payment_reference is not null)
    or (state <> 'initialized' and response_payload is null)
  ),
  constraint checkout_idempotency_user_key_unique unique (user_id, idempotency_key),
  constraint checkout_idempotency_group_unique unique (checkout_group_id),
  constraint checkout_idempotency_payment_reference_unique unique (payment_reference)
);

alter table public.checkout_idempotency enable row level security;
revoke all on table public.checkout_idempotency from public, anon, authenticated;
grant select, insert, update on table public.checkout_idempotency to service_role;
