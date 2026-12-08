ALTER TABLE public.checkout_idempotency
  ADD COLUMN request_context_hash text;

ALTER TABLE public.checkout_idempotency
  ADD CONSTRAINT checkout_idempotency_context_hash_format
  CHECK (
    request_context_hash IS NULL
    OR request_context_hash ~ '^[0-9a-f]{64}$'
  );
