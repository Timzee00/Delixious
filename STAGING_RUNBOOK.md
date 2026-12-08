# Delixious staging runbook

This runbook prepares an isolated staging path; it does not deploy services,
apply migrations, or modify any environment values in a hosting account.

## Environment layout

Use separate resources and values for staging and production:

| Component | Staging | Production |
|---|---|---|
| Frontend | A dedicated Netlify site with production branch `staging-infrastructure` | Existing Netlify site |
| API | Render service from `render.staging.yaml` | Existing service; do not assume `render.yaml` is live |
| Database/Auth/Storage | A separate Supabase project | Existing production project |
| Payments | Paystack test keys only; `PAYSTACK_EXPECTED_ENVIRONMENT=test` | Existing approved configuration |

Never copy production Supabase URLs or keys, Paystack credentials, customer
data, or webhook destinations into staging. Keep the staging Supabase project
empty or use synthetic data.

## Configure staging

1. Use the existing `staging-infrastructure` source branch. The Render blueprint is configured to deploy that branch. Import `render.staging.yaml` as
   a separate Render service named `delixious-platform-staging`. Its
   `autoDeployTrigger: off` disables automatic commit-triggered deployments
   after creation. Render may still start an initial deploy when the blueprint
   is imported, so do not import it until the staging values are ready and an
   initial staging deploy is intended.
2. Set the Render `FRONTEND_URL` and `PUBLIC_SITE_URL` to the exact staging
   frontend HTTPS origin. Set all `SUPABASE_*` and `VITE_SUPABASE_*` variables
   from one dedicated staging Supabase project. The browser values must use
   that project's public anon key; the service-role key stays server-side.
3. Configure `PAYSTACK_SECRET_KEY` and `PAYSTACK_PUBLIC_KEY` with Paystack
   test keys. The backend refuses a live secret while
   `PAYSTACK_EXPECTED_ENVIRONMENT=test` is set. Do not enable transfers,
   settlements, or production webhooks.
4. Create a separate Netlify site from this repository with `staging-infrastructure` selected as its production branch, and use the root
   `netlify.toml` (base `frontend`, publish `dist`). Set the site's build
   environment variable `DELIXIOUS_API_ORIGIN` to the staging Render HTTPS
   origin, for example
   `https://delixious-platform-staging.onrender.com`. It must be an origin
   without a path. Also set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` from the same staging Supabase project used by
   Render. Netlify generates `/api/*` proxy rules before the SPA fallback.
   Set these site-specific values before its first build. The generated API
   proxy is required; a missing or invalid value fails the build rather than
   silently targeting production.
5. Before the existing production Netlify site builds with this repository,
   configure its own `DELIXIOUS_API_ORIGIN` to its currently approved
   production backend origin. This is a non-secret routing setting, not a
   credential. It is not changed by this task; without it, the build fails
   closed. Keep that site's existing production `VITE_SUPABASE_*` values
   mapped only to the production Supabase project.
6. Only after reviewing those values should an operator manually deploy the
   staging Render service and staging Netlify site. No deployment is
   authorized or performed by this runbook.

The backend accepts only the configured `FRONTEND_URL` for credentialed CORS.
Production-mode origins must use HTTPS. Cookies remain host-only, HttpOnly
for authentication, Secure in production, and SameSite=Lax; Netlify proxies
API calls through the frontend origin so browsers do not need third-party
cookies. The CSRF cookie remains readable by the frontend by design.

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

1. Stop promotion of the affected staging deploy. Keep the staging frontend
   pointed only at the staging API.
2. In Render, redeploy the last known-good staging backend deploy. In Netlify,
   restore the last known-good staging frontend deploy. Keep the two versions
   compatible and retain the correct staging `DELIXIOUS_API_ORIGIN`.
3. Recheck `/health/ready`, the frontend `/api` proxy, and cookie/session
   behavior before reopening staging.
4. If routing or secrets are misconfigured, disable the staging deploy and
   correct the values in the hosting dashboard. Never point staging at
   production as a rollback shortcut.
5. Production rollback is a separate operator-approved action against the
   actual production services. The repository's Render blueprint does not
   establish which service is live.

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
