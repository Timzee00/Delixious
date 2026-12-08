# Delixious staging runbook

This runbook prepares an isolated staging path; it does not deploy services,
apply migrations, or modify any environment values in a hosting account.

## Environment layout

Use separate resources and values for staging and production:

| Component | Staging | Production |
|---|---|---|
| Frontend + API | One Render web service; Express serves `frontend/dist` and API routes under `/api` on the same origin | Existing Netlify/Render setup; untouched |
| Database/Auth/Storage | A separate Supabase project | Existing production project |
| Payments | Paystack test keys only; `PAYSTACK_EXPECTED_ENVIRONMENT=test`; automatic rider payouts disabled | Existing approved configuration; do not change as part of staging setup |

Never copy production Supabase URLs or keys, Paystack credentials, customer
data, or webhook destinations into staging. Keep the staging Supabase project
empty or use synthetic data.

## Configure staging

1. Use the existing `staging-infrastructure` source branch. A separate Render
   Blueprint has been created in the Big Timzee workspace using
   `render.staging.yaml`; its first sync is awaiting approval. The service is
   configured on the Free plan, in Frankfurt, with automatic deployments off.
   Do not approve the first sync until the staging environment variables below
   are ready. The first approval creates a separate service and starts its
   initial build.
2. Set `FRONTEND_URL` and `PUBLIC_SITE_URL` to the exact HTTPS origin
   assigned to the new staging Render service. The Express app serves the
   frontend and API on that same origin, so no Netlify API proxy is needed
   for staging. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, and
   `VITE_SUPABASE_ANON_KEY` from one dedicated staging Supabase project.
   The browser values must use that project's public anon key; the service-role
   key stays server-side.
3. Configure `PAYSTACK_SECRET_KEY` and `PAYSTACK_PUBLIC_KEY` with Paystack
   test keys only. `PAYSTACK_EXPECTED_ENVIRONMENT=test` rejects a live
   secret. `ENABLE_AUTOMATIC_RIDER_PAYOUTS=false` is explicit in the
   staging Blueprint; do not enable transfers, settlements, or production
   webhooks.
4. The staging Render build installs the two lockfiles, runs the backend
   tests, runs the frontend tests, and builds the production frontend before
   the service can start. This provides a staging build gate independent of
   GitHub Actions. A failure must be fixed before the service is considered
   ready.
5. Keep the existing `delixious.netlify.app` site and existing production
   Render service on their current approved branches and settings. This
   staging setup does not reconfigure either production service.
6. Only after reviewing the isolated database and all nine required manual
   environment values should an operator approve the Render Blueprint's
   initial sync. No service has been deployed by this runbook.

The backend accepts only the configured `FRONTEND_URL` for credentialed CORS.
Production-mode origins must use HTTPS. Cookies remain host-only, HttpOnly
for authentication, Secure in production, and SameSite=Lax. Because the
staging frontend and API share one Render origin, browser sessions do not
depend on cross-site cookies or a third-party API proxy. The CSRF cookie
remains readable by the frontend by design.

## Checkout retry behaviour

The checkout idempotency context-hash migration
(`supabase/Migration/033_checkout_idempotency_context_hash.sql`) must be
applied to the staging database before deploying the matching API code.
Initialized attempts store both the server-calculated quote hash and a
normalized fulfilment/delivery-context hash. When a retry cannot rebuild a
quote because the purchased cart has been cleared or an item is no longer
orderable, the API may replay the previously initialized response only when
the request context matches. If a fresh server quote can be built but the
cart contents, menu price, delivery calculation, or allocation has changed,
the same key returns HTTP 409; refresh the quote and start a new checkout
intent only after checking the prior payment reference and payment status.
An idempotent retry never initializes a second Paystack transaction.

Rows created before migration 033 have a NULL context hash because their
original request context was not persisted. They can still replay when the
server can rebuild the original quote and its quote hash matches. If quote
rebuilding fails, the fallback path deliberately returns a conflict for those
legacy rows rather than replaying without a matching context hash.

## Health and logs

- `GET /health` is a liveness response and does not imply database readiness.
- `GET /health/ready` performs one limited read against `profiles`, returns
  `200 {"status":"ready"}` on success, and returns a generic `503` without
  dependency details on failure. Render uses this path.
- Production-mode logs are structured JSON. Request logs use route templates,
  request IDs, status, and duration; they do not include raw query strings.
  Staging should use `LOG_LEVEL=info` and retain host-provided log access
  controls.

## Local validation without GitHub Actions

Use Node.js 20.19.0 (`.nvmrc`) and install the two lockfiles:

```bash
npm ci --include=dev
npm ci --include=dev --prefix frontend
npm run test:local
```

`test:local` runs the backend suite, frontend suite, and frontend production
build in sequence, stopping at the first failure. Root `npm test` is scoped
to `tests/**/*.test.js`; frontend tests run from the frontend package. No
database, migration, network service, paid runner, or Paystack transaction is
required by this local workflow. On Windows PowerShell systems that block
`npm.ps1`, run the commands as `npm.cmd ...`.

For a staging smoke check after an approved deployment, verify:

1. `GET /health/ready` returns 200.
2. The staging frontend's `/api/health/ready` response is JSON from the
   staging API, not the SPA and not the production API.
3. Login sets first-party Secure/HttpOnly auth cookies and a readable CSRF
   cookie for the frontend host. Mutating API calls include CSRF protection.
4. A Paystack test-mode payment uses test credentials and returns to the
   staging frontend origin. Do not perform transfers or settlements.
5. Backend logs contain request IDs and route templates, without credentials,
   raw query strings, or customer payment references.

## Rollback

These configuration changes do not modify the database schema, so no database
rollback is required. Do not attempt automatic destructive migration reversal.

1. Stop promotion of the affected staging deploy.
2. In Render, redeploy the last known-good staging deploy. Keep the staging
   frontend and API on the same staging service and verify that the service
   still uses only the staging Supabase and Paystack test credentials.
3. Recheck `/health/ready`, a public frontend route, API login/session
   behavior, and the CSRF flow before reopening staging.
4. If routing or secrets are misconfigured, disable the staging deploy and
   correct the values in the hosting dashboard. Never point staging at
   production as a rollback shortcut.
5. Production rollback is a separate operator-approved action against the
   actual production services.

## Dependency security review

See [`DEPENDENCY_SECURITY_REVIEW.md`](./DEPENDENCY_SECURITY_REVIEW.md) for the lockfile versions reviewed, confirmed upstream advisory overlaps, and the coordinated upgrade plan. No package versions or lockfiles were changed in this pass because neither a reproducible npm audit nor a passing dependency-install/test run was available.

## Verification and remaining unknowns

The results below are historical results from the earlier infrastructure pass;
they have not been re-run against the latest checkout changes:

- Both Render YAML files and the Netlify TOML parse successfully.
- Focused infrastructure tests passed (32/32), including health, CORS,
  cookies, Paystack test-mode enforcement, staging settings, and Netlify
  redirect generation. The redirect script emitted the expected staging
  target and the temporary generated file was removed.
- The backend suite had 4 failures among 221 tests (favorites pagination,
  two social-preview assertions, and one social-preview HTTP timeout).
  Frontend tests had 1 failure among 49 tests (`RestaurantCard` expected
  “Open” while the component renders “Accepting orders”). These test areas
  were not changed for this task.
- The Vite production build succeeded. The local orchestrator was executed
  and correctly stopped at the backend failures; frontend tests and build
  were run separately. The frontend dependency install reported 17
  advisories (6 moderate, 9 high, 2 critical); their details have not been
  reviewed or remediated.

Still unverified:

- That Render or Netlify accepts the blueprint/configuration in the actual
  accounts, or that the staging service has been created and configured.
- The staging domains, environment variables, isolated Supabase project, or
  validity of any Paystack test credentials; no dashboard values were read.
- Execution on the pinned Node.js 20.19.0 runtime; this workspace used
  Node.js 24.20.0.
- Live Supabase readiness, real Netlify proxy behavior, cookie behavior in
  browsers, webhook delivery, or an actual rollback/restore.
- The live production service topology or its current production secrets.
- The latest checkout idempotency retry regression tests and a fully green
  backend/frontend test run. These must be run after applying migration 033.

No hosting account, production secret, production data, or deployment is
changed by this task.
