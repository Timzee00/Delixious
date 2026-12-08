import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationDirectory = path.join(repositoryRoot, 'supabase', 'Migration');
const readRepositoryFile = (relativePath) =>
  readFileSync(path.join(repositoryRoot, relativePath), 'utf8');

const baseSchema = readRepositoryFile(path.join('supabase', 'schema.sql'));
const foundationMigration = readRepositoryFile(
  path.join('supabase', 'Migration', '028_database_foundation_hardening.sql'),
);
const openingHoursMigration = readRepositoryFile(
  path.join('supabase', 'Migration', '029_restaurant_opening_hours.sql'),
);
const fulfillmentMigration = readRepositoryFile(
  path.join('supabase', 'Migration', '030_order_fulfillment_options.sql'),
);
const checkoutIdempotencyMigration = readRepositoryFile(
  path.join('supabase', 'Migration', '031_checkout_idempotency.sql'),
);
const orderLifecycleMigration = readRepositoryFile(
  path.join('supabase', 'Migration', '032_order_lifecycle.sql'),
);
const migration015 = readRepositoryFile(
  path.join('supabase', 'Migration', '015_guard_service_area_approvals.sql'),
);
const migration002 = readRepositoryFile(
  path.join('supabase', 'Migration', '002_platform_migration.sql'),
);
const migration013 = readRepositoryFile(
  path.join('supabase', 'Migration', '013_delivery_service_areas_and_extras.sql'),
);
const migration014 = readRepositoryFile(
  path.join('supabase', 'Migration', '014_restaurant_service_radius.sql'),
);

describe('database foundation', () => {
  it('keeps the base schema structurally complete and free of duplicated fragments', () => {
    const tableNames = [...baseSchema.matchAll(/CREATE TABLE IF NOT EXISTS public\.(\w+)/gi)]
      .map((match) => match[1]);

    expect(new Set(tableNames).size).toBe(tableNames.length);
    expect(baseSchema).toContain("slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')");
    expect(baseSchema).toContain("opening_hours jsonb NOT NULL DEFAULT '{}'::jsonb");
    expect(baseSchema).toContain("fulfillment_method text NOT NULL DEFAULT 'rider_delivery'");
    expect(baseSchema).toContain("'ready_for_pickup'");
    expect(baseSchema).toContain("'rejected'");
    expect(baseSchema).toContain('delivery_address text,');
    expect(baseSchema).not.toMatch(/^\),\s*$/m);
    expect(baseSchema.match(/ALTER PUBLICATION supabase_realtime ADD TABLE/gi)).toHaveLength(1);
    expect(baseSchema).toContain('ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY');
  });

  it('creates profiles without trusting client-supplied privileged signup roles', () => {
    const signupFunction = baseSchema.match(
      /CREATE OR REPLACE FUNCTION public\.handle_new_user\(\)([\s\S]*?)\n\$\$;/i,
    )?.[1];

    expect(signupFunction).toBeDefined();
    expect(signupFunction).toContain("requested_role IN ('restaurant_owner', 'delivery_agent')");
    expect(signupFunction).toContain("ELSE 'customer'");
    expect(signupFunction).not.toContain("THEN 'admin'");
    expect(signupFunction).toContain('NEW.email');
    expect(baseSchema).toContain('CREATE TRIGGER sync_profile_email_after_auth_email_update');
  });

  it('guards the optional historical email-sync revoke dependency', () => {
    expect(migration015).toContain(
      "IF to_regprocedure('public.sync_profile_email_from_auth()') IS NOT NULL THEN",
    );
    expect(migration015).toContain('REVOKE ALL ON FUNCTION public.sync_profile_email_from_auth()');
  });

  it('keeps approval and service-area prerequisites ahead of their guards', () => {
    expect(migration002).toContain('rider_approval_status');
    expect(migration002).toContain('is_suspended');
    expect(migration013).toContain('rider_service_area_verified');
    expect(migration014).toContain('service_radius_km');

    const versions = readdirSync(migrationDirectory)
      .filter((name) => /^\d+_.+\.sql$/i.test(name))
      .map((name) => Number(name.match(/^(\d+)/)[1]));
    expect(versions.indexOf(13)).toBeLessThan(versions.indexOf(14));
    expect(versions.indexOf(14)).toBeLessThan(versions.indexOf(15));
    expect(versions.indexOf(15)).toBeLessThan(versions.indexOf(16));
    expect(versions.indexOf(16)).toBeLessThan(versions.indexOf(28));
    expect(versions.indexOf(29)).toBeLessThan(versions.indexOf(30));
    expect(versions.indexOf(31)).toBeLessThan(versions.indexOf(32));
  });

  it('adds synchronized profile email and preserves existing profile rows', () => {
    expect(foundationMigration).toContain('ADD COLUMN IF NOT EXISTS email text');
    expect(foundationMigration).toMatch(/UPDATE public\.profiles[\s\S]*?FROM auth\.users/);
    expect(foundationMigration).toContain('CREATE TRIGGER sync_profile_email_after_auth_email_update');
    expect(foundationMigration).toContain('CREATE TRIGGER trg_prevent_profile_email_change');
    expect(foundationMigration).not.toMatch(/\b(DROP TABLE|TRUNCATE|DELETE FROM)\b/i);
  });

  it('adds opening hours without discarding existing restaurant data', () => {
    expect(openingHoursMigration).toContain('ADD COLUMN IF NOT EXISTS opening_hours jsonb');
    expect(openingHoursMigration).toContain("SET opening_hours = '{}'::jsonb");
    expect(openingHoursMigration).toContain('ALTER COLUMN opening_hours SET NOT NULL');
    expect(openingHoursMigration).toContain("CHECK (jsonb_typeof(opening_hours) = 'object')");
    expect(openingHoursMigration).not.toMatch(/\b(DROP TABLE|TRUNCATE|DELETE FROM)\b/i);
  });

  it('adds explicit fulfillment choices and preserves legacy rider orders', () => {
    expect(fulfillmentMigration).toContain("ADD COLUMN IF NOT EXISTS fulfillment_method text NOT NULL DEFAULT 'rider_delivery'");
    expect(fulfillmentMigration).toContain('ALTER COLUMN delivery_address DROP NOT NULL');
    expect(fulfillmentMigration).toContain("CHECK (fulfillment_method IN ('pickup', 'restaurant_delivery', 'rider_delivery'))");
    expect(fulfillmentMigration).toContain("fulfillment_method='rider_delivery'");
    expect(fulfillmentMigration).toContain('orders_pickup_has_no_delivery_details_check');
    expect(fulfillmentMigration).not.toMatch(/\b(DROP TABLE|TRUNCATE|DELETE FROM)\b/i);
  });

  it('stores checkout idempotency keys privately and prevents duplicate claims', () => {
    expect(checkoutIdempotencyMigration).toMatch(/unique\s*\(user_id,\s*idempotency_key\)/i);
    expect(checkoutIdempotencyMigration).toContain("state in ('processing','initialized','failed')");
    expect(checkoutIdempotencyMigration).toMatch(/enable row level security/i);
    expect(checkoutIdempotencyMigration).toMatch(/revoke all on table public\.checkout_idempotency from public, anon, authenticated/i);
    expect(checkoutIdempotencyMigration).toMatch(/grant select, insert, update on table public\.checkout_idempotency to service_role/i);
    expect(checkoutIdempotencyMigration).not.toMatch(/\b(DROP TABLE|TRUNCATE|DELETE FROM)\b/i);
  });

  it('adds order lifecycle states and creates notifications only for real status transitions', () => {
    expect(orderLifecycleMigration).toContain('ADD CONSTRAINT orders_status_check');
    expect(orderLifecycleMigration).toContain("'ready_for_pickup'");
    expect(orderLifecycleMigration).toContain("'rejected'");
    expect(orderLifecycleMigration).toContain('CREATE OR REPLACE FUNCTION public.notify_customer_order_status()');
    expect(orderLifecycleMigration).toContain('WHEN (OLD.status IS DISTINCT FROM NEW.status)');
    expect(orderLifecycleMigration).toContain('INSERT INTO public.notifications (user_id, title, body, type)');
    expect(orderLifecycleMigration).toContain('Contact support about payment assistance; refunds are not automatic.');
    expect(orderLifecycleMigration).toContain('CREATE OR REPLACE FUNCTION public.notify_customer_rider_en_route()');
    expect(orderLifecycleMigration).toContain("NEW.status = 'en_route'");
    expect(orderLifecycleMigration).not.toMatch(/\b(DROP TABLE|TRUNCATE|DELETE FROM)\b/i);
    expect(baseSchema).toContain('CREATE TRIGGER trg_notify_customer_order_status');
    expect(baseSchema).toContain('CREATE TRIGGER trg_notify_customer_rider_en_route');
  });

  it('protects role and approval fields and limits public discovery to approved restaurants', () => {
    expect(foundationMigration).toContain('CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()');
    expect(foundationMigration).toContain('NEW.role IS DISTINCT FROM OLD.role');
    expect(foundationMigration).toContain('NEW.rider_service_area_verified IS DISTINCT FROM OLD.rider_service_area_verified');
    expect(foundationMigration).toContain("USING (approval_status = 'approved')");
    expect(foundationMigration).toContain("restaurant.approval_status = 'approved'");
    expect(foundationMigration).toContain('WITH CHECK (auth.uid() = id)');

    const securityDefinerFunctions = [
      ...foundationMigration.matchAll(/CREATE OR REPLACE FUNCTION [\s\S]*?SECURITY DEFINER([\s\S]*?)\n\$\$;/gi),
    ];
    expect(securityDefinerFunctions.length).toBeGreaterThan(0);
    for (const [, functionBody] of securityDefinerFunctions) {
      expect(functionBody).toMatch(/SET search_path = ''/i);
    }
  });

  it('prevents direct client review inserts while retaining public review reads', () => {
    expect(foundationMigration).toContain('DROP POLICY IF EXISTS reviews_insert_own ON public.reviews');
    expect(foundationMigration).toContain('DROP POLICY IF EXISTS rider_reviews_insert_own ON public.rider_reviews');
    expect(foundationMigration).toContain('REVOKE INSERT ON TABLE public.reviews FROM PUBLIC, anon, authenticated');
    expect(foundationMigration).toContain('REVOKE INSERT ON TABLE public.rider_reviews FROM PUBLIC, anon, authenticated');
  });

  it('documents the complete ordered setup and protects existing installations', () => {
    const readme = readRepositoryFile('README.md');
    expect(readme).toContain('run every SQL file in `supabase/Migration/` in ascending');
    expect(readme.toLowerCase()).toContain('do not rerun `schema.sql`');
    expect(readme).toContain('apply only migrations not');

    const versions = readdirSync(migrationDirectory)
      .filter((name) => /^\d+_.+\.sql$/i.test(name))
      .map((name) => Number(name.match(/^(\d+)/)[1]));

    expect(versions).toEqual([...versions].sort((a, b) => a - b));
    expect(new Set(versions).size).toBe(versions.length);
    expect(versions.at(-1)).toBe(32);
  });
});
