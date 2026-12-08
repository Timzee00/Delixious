# Delixious full-stack setup

The repository contains the React/Vite frontend, Express API, Supabase schema
and migrations, tests, and OpenAPI specification. See
[STAGING_RUNBOOK.md](./STAGING_RUNBOOK.md) for staging configuration,
environment isolation, validation, and rollback steps.

## Project layout

- `frontend/`: React/Vite UI, browser tests, and frontend build.
- `src/`: Express API, authentication, orders, payments, authorization, and
  middleware.
- `supabase/`: baseline schema and incremental migrations.
- `tests/`: backend tests; `frontend/tests/`: frontend tests.
- `render.yaml`: existing main-branch Render blueprint.
- `render.staging.yaml`: isolated staging Render blueprint; auto-deploy is off.

## Local development (Node.js 20.19.0)

Install dependencies separately; the root install does not trigger a frontend
install or build:

```bash
npm ci --include=dev
npm ci --include=dev --prefix frontend
```

Copy `.env.example` to `.env` and `frontend/.env.example` to
`frontend/.env`. Use isolated development credentials and Paystack test keys;
never commit secrets. Start the API and UI in separate terminals:

```bash
npm run dev
npm run dev:frontend
```

The browser always calls same-origin `/api`. Vite proxies that path to
`API_PROXY_TARGET` (default `http://localhost:5000`), preserving cookie and
CSRF behavior. `API_PROXY_TARGET` is a Vite-config-only variable and is not
exposed to browser code.

Run the complete local validation workflow:

```bash
npm run test:local
```

It sequentially runs backend tests, frontend tests, and a frontend production
build. It does not install dependencies or require GitHub Actions. If either
dependency tree is missing, install it with the commands above. Individual
commands are `npm test`, `npm test --prefix frontend`, and
`npm run build --prefix frontend`.

## Deployment configuration

The Render build explicitly installs backend dependencies and invokes
`build:frontend`; the production-only `postinstall` build hook has been
removed. Render serves `frontend/dist` and `/api` on the same origin.
Netlify uses the root `netlify.toml`; its build writes ordered API-proxy and
SPA-fallback rules using the required, per-site `DELIXIOUS_API_ORIGIN`.
Configure distinct origins and distinct Supabase projects for staging and
production. Do not set `VITE_API_URL`; browser traffic must stay on the
frontend origin.

The checked-in Render main-branch blueprint is not proof of the live
production service configuration. The live backend has previously been
documented as using the legacy split repository. Do not migrate or deploy it
without completing the staging runbook and obtaining separate approval.

Frontend public Supabase values (`VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY`) must belong to the same environment as the backend.
Never expose `SUPABASE_SERVICE_ROLE_KEY` or `PAYSTACK_SECRET_KEY` through
`VITE_*` variables.
