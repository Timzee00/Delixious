# Delixious production-readiness baseline

**Status:** Source code consolidated into `Timzee00/Delixious` on `main`. Not certified production-ready. Do not point production deployments to a new build until the checks below pass. The older frontend/backend repositories remain available for rollback and reference.

## Verified baseline

- The React/Vite frontend, Express API, Supabase schema/migrations, backend and frontend tests, OpenAPI specification, and Render configuration live in one repository.
- The Git tree contains 154 tracked files: 80 frontend and 74 backend/configuration.
- Existing `.env.example` templates were sanitized before import. Never commit real environment variables or service-role/Paystack secrets.
- GitHub Actions is unavailable because the rendered job annotation states: "The job was not started because your account is locked due to a billing issue." No runner steps execute, so this is not a backend or frontend test failure. A free Render staging build gate has been configured to run both suites and the frontend production build instead.

## Current staging status (December 8, 2026)

- `staging-infrastructure` is 23 commits ahead of `main`, 0 behind. No PR or merge has been made; `main` is untouched by this staging work.
- The existing production Render service continues to track `main`; it has not been repointed.
- A separate Render Free-plan Blueprint has been planned for `staging-infrastructure`, with automatic deployments disabled. Its first sync is pending approval; no service has been created or deployed.
- The planned staging build executes backend tests, frontend tests, and the production frontend build before starting the service.
- Staging has explicit Paystack test-mode enforcement and `ENABLE_AUTOMATIC_RIDER_PAYOUTS=false`.
- A separate Supabase staging project and nine staging environment values are still required. Do not use the connected production Delixious database for the staging baseline or migrations.
- Dependency manifests and lockfiles still need coordinated upgrades and an npm audit. No dependencies have been changed without registry access and regenerated lockfiles.

## Release gates (must pass before a real-money launch)

1. **Reproducible builds:** Node.js 20.19.0; install both lockfiles and run `npm run test:local` on a working local machine or runner. No deployment if any gate fails. Verify lockfiles.
2. **Safe staging:** Use a separate Supabase staging project and Paystack **test** keys. The planned staging Render service serves the frontend and API on one origin; configure `FRONTEND_URL`, `PUBLIC_SITE_URL`, `SUPABASE_*`, and public `VITE_SUPABASE_*` values from that staging project. Never expose the service-role key with a `VITE_` prefix. Confirm Render `/health/ready`, browser auth cookies, and CSRF behavior. See `STAGING_RUNBOOK.md`.
3. **Authentication:** Test signup, verification email, login, refresh, logout, password reset, suspension, and permissions on Chrome, Firefox, and mobile browsers. Ensure `Secure`, `HttpOnly`, and `SameSite=Lax` cookie settings are correct on HTTPS and via the local `/api` proxy.
4. **Real money and orders:** Verify Paystack webhook signatures **and payment amount/currency/reference** against stored records before fulfillment; test duplicate webhooks, failed payments, timeouts, refunds, cancelled orders, concurrent checkouts, partial writes, and idempotency. Ensure no cart loss on failed checkout.
5. **Database and roles:** Audit Supabase RLS and admin/service-role queries for customer, restaurant owner, rider, and admin separation. Apply migrations in staging, back up database, and test rollback.
6. **Uploads and abuse:** Check file size, MIME/content type, authenticated ownership, private-storage access, sanitization, rate limits, and API error responses. Disable public access to sensitive rider/customer documents.
7. **Reliability:** Add structured logs, uptime checks, error tracing, backup/restore drills, payment reconciliation, and queue/retry strategy before relying on live delivery flows.
8. **End-to-end user journeys:** Customer browsing/cart/checkout/tracking; restaurant onboarding/approval/menu/dispatch; rider assignment/confirmation/payout; administrator moderation and reporting. Cover weak network, small screens, repeated taps, and accessibility.

## Work already started

- `production-foundation-auth-cookies`: eliminate development `SameSite=None` without `Secure` (a cookie configuration rejected by modern browsers), add regression tests; review and merge only after checks are available.
- Treat the existing `render.yaml` as **configuration**, not proof of successful deployment. Keep live sites unchanged until verified staging succeeds.

## Recommended build sequence

**P0:** working CI + staging + auth/payments integrity. **P1:** reliable order/delivery lifecycle, idempotency, monitoring. **P2:** frontend usability and performance, scale and cost testing. Track each change in a small PR with a repeatable test and deployment rollback instructions.
