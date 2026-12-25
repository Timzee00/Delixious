# Delixious operations (autonomous runbook)
## Architecture
Netlify frontend (delixious.netlify.app) -> /api proxy -> Render backend -> Supabase Postgres/Auth/Storage -> Paystack.
Entry animation + food role chooser (/welcome) + 4-step onboarding (/onboarding/:role) + movie homepage are in the monorepo frontend.
## Onboarding
POST /api/onboarding (auth, role must match account, rate-limited, strict Zod). Customers complete instantly; restaurant/rider pending admin review (GET/PATCH /api/onboarding, admin only). Restaurant row created pending/is_open=false; approval syncs restaurant/rider status + notification.
Apply supabase/Migration/028_onboarding_automation.sql in Supabase SQL editor (staging first). Without it onboarding API returns 500 and frontend keeps device draft.
## Autonomous jobs
Backend interval (AUTONOMOUS_JOBS_INTERVAL_MINUTES, default 15; AUTONOMOUS_JOBS=false disables): cancel unpaid pending orders after ORDER_PAYMENT_TIMEOUT_MINUTES (45) + notify; delete read notifications >90d. Migration also schedules pg_cron equivalent if available. Idempotent predicates, bounded batches (200).
## Health/monitoring
GET /health (liveness), GET /api/health (DB check + latency). Point UptimeRobot at /api/health every 5m; alert on 5xx/p95. Logs: request IDs, no PII/payment refs.
## Scalability
Public catalog GETs CDN-cacheable (30s browser/120s shared/SWR); private APIs no-store. Pagination capped (onboarding max 100; existing list endpoints bounded). Partial indexes migration 028 + 010. Rate limits: global API + auth 10/15m + onboarding 20/15m. Scale path: Render paid instance(s) stateless -> Supabase pooler -> CDN images -> queue workers for notifications/payouts; load-test staging (scripts/load-smoke.mjs) before claims.
## Deploy checklist
1. Merge main. 2. Netlify auto-build frontend (root netlify.toml). 3. Render backend must track THIS monorepo (legacy delixious-backend still production per RELEASE_GATES) with env SUPABASE_*, PAYSTACK_*, FRONTEND_URL. 4. Apply migration 028. 5. Verify /welcome, /, /api/health, signup each role, admin approval. 6. Wallet real-money stays gated (regulated partner) per RELEASE_GATES.
## Rollback
Revert merge commit on main; Netlify redeploys previous frontend. Migration is additive (new table/indexes) - safe to leave.
