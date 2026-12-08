ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS opening_hours jsonb;

UPDATE public.restaurants
SET opening_hours = '{}'::jsonb
WHERE opening_hours IS NULL;

ALTER TABLE public.restaurants
  ALTER COLUMN opening_hours SET DEFAULT '{}'::jsonb,
  ALTER COLUMN opening_hours SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.restaurants'::regclass
      AND conname = 'restaurants_opening_hours_object_check'
  ) THEN
    ALTER TABLE public.restaurants
      ADD CONSTRAINT restaurants_opening_hours_object_check
      CHECK (jsonb_typeof(opening_hours) = 'object');
  END IF;
END
$$;
