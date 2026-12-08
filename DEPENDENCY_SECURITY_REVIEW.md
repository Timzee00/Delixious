# Dependency security review

**Review date:** 2026-12-08  
**Branch reviewed:** `staging-infrastructure`

This is a lockfile/advisory review, not a completed `npm audit`. The GitHub
connector allowed inspection of both package manifests and lockfiles, but the
local environment could not install dependencies or execute `npm audit`.
Consequently this document records confirmed version/advisory overlaps and
their published conditions; it does not claim that every dependency or every
transitive advisory has been enumerated.

## Confirmed lockfile versions

The root and `frontend` lockfiles both currently resolve:

| Package | Locked version | Dependency type |
|---|---:|---|
| `axios` | `1.18.1` | Runtime |
| `vite` | `5.4.21` | Development |
| `vitest` | `2.1.9` | Development |
| `@vitest/mocker` | `2.1.9` | Development |

## Findings

### 1. Axios 1.18.1 — runtime dependency; priority upgrade

Both the backend and frontend use Axios as a runtime dependency. The locked
`1.18.1` version is inside the affected range `>=1.0.0 <1.21.0` for several
upstream advisories published in November 2026. Examples include:

- [GHSA-96x6-9jq2-jqcp (High)](https://github.com/axios/axios/security/advisories/GHSA-96x6-9jq2-jqcp):
  the Node HTTP adapter may forward caller-supplied Authorization/Cookie
  headers across a redirect to a strict subdomain, when the documented
  preconditions are met.
- [GHSA-6746-99mh-37fc (High)](https://github.com/axios/axios/security/advisories/GHSA-6746-99mh-37fc):
  a conditional denial-of-service path in fetch-adapter signal cleanup when
  another issue has already polluted `Object.prototype.unsubscribe`.
- [GHSA-2m9r-3c99-8x45 (High)](https://github.com/axios/axios/security/advisories/GHSA-2m9r-3c99-8x45)
  and [GHSA-hxh7-q3v4-r388 (High)](https://github.com/axios/axios/security/advisories/GHSA-hxh7-q3v4-r388):
  resource-exhaustion paths in FormData/object serialization when attacker-
  controlled structures reach the affected serializer.
- [GHSA-r7r7-378m-mqq3 (High)](https://github.com/axios/axios/security/advisories/GHSA-r7r7-378m-mqq3):
  event-loop starvation when a Node HTTP request configures a positive
  `maxRate` below 2 bytes/second.
- [GHSA-rxwm-8xgm-85qq (Moderate)](https://github.com/axios/axios/security/advisories/GHSA-rxwm-8xgm-85qq)
  and [GHSA-v2qg-6486-r9rf (Low)](https://github.com/axios/axios/security/advisories/GHSA-v2qg-6486-r9rf):
  conditional prototype-pollution request-routing and browser XSRF-token
  exposure cases.

The advisories list `1.21.0` as the patched version for these specific issues.
Axios `1.21.1` subsequently included an additional `follow-redirects`
security fix, and upstream has released `1.22.0` (December 2, 2026).
**Recommended action:** pin Axios to `1.22.0` in both package manifests
and regenerate both lockfiles. The upstream release history confirms
`1.22.0` was published on December 2, 2026; `1.21.1` also raised the
`follow-redirects` floor to `^1.16.2` to address CVE-2026-116689. Verify
that the generated lockfiles no longer resolve `follow-redirects` below
`1.16.2`, then run both suites and audit again. Keep redirect handling and
caller-controlled FormData usage under review; a patched version does not
remove application-level preconditions.

### 2. Vite 5.4.21 — development-server dependency

Both lockfiles resolve Vite `5.4.21`. The official
[GHSA-rq7h-c2jc-7f22 advisory](https://github.com/vitejs/vite/security/advisories/GHSA-rq7h-c2jc-7f22)
marks versions through `6.4.3` as affected and `6.4.4` as patched. It
describes a moderate-severity file exposure when the Vite dev server is
network-exposed and the project has a specific root-relative import that
matches a host absolute path.

The project’s current `frontend/vite.config.js` does not set `server.host`,
so Vite's normal localhost-only default reduces remote exposure. This is a
development-tooling finding, not evidence that the production Delixious API
or built frontend is directly exploitable. It should still be fixed: the
current 5.4 line is behind the published patched release.

**Recommended action:** upgrade the frontend toolchain together and regenerate
its lockfile. The current package registry lists Vite `8.4.1` as latest, and
the Vite support policy includes the `8.4` line for regular patches. The
pinned Node `20.19.0` runtime satisfies Vite 8's documented minimum. Pair it
with `@vitejs/plugin-react` `6.3.1`, whose peer range targets Vite 8. Do not
upgrade Vite alone; run the frontend suite and production build after the
coordinated change.

### 3. Vitest / @vitest/mocker 2.1.9 — development dependency

Both lockfiles resolve Vitest and `@vitest/mocker` `2.1.9`. The official
[GHSA-82fw-gwwq-j7x9 advisory](https://github.com/vitest-dev/vitest/security/advisories/GHSA-82fw-gwwq-j7x9)
includes Vitest versions `>=2.1.0 <4.1.11` and describes path traversal/file
read through the public `mockerPlugin`/`interceptorPlugin` WebSocket path.
The advisory notes that this public, unauthenticated path is only relevant
when those plugin APIs are used and the dev server can be reached over the
network; ordinary localhost-only Vitest execution is less exposed.

The later
[GHSA-qxg6-89mg-rqv8 advisory](https://github.com/vitest-dev/vitest/security/advisories/GHSA-qxg6-89mg-rqv8)
also lists `@vitest/mocker` versions from `2.1.0-beta.7` through before
`4.1.12`, with the same public mocker-plugin exposure conditions. The
project's visible Vitest configs use Node/jsdom test environments and do not
register `mockerPlugin` or `interceptorPlugin`, so these conditions have not
been shown to occur in the application configuration inspected.

**Recommended action:** pin Vitest to `4.1.12` in the root and frontend
packages and regenerate both lockfiles. This patched release is compatible
with Node 20.19 and supports Vite 6, 7, and 8. Keep Vite 8 and
`@vitejs/plugin-react` 6.3.1 aligned in the frontend. Avoid Vitest 5.x for
this branch while `.nvmrc` remains on Node 20.19.0: the current Vitest 5
migration guide requires Node 22.12 or newer.

## Why dependencies were not changed in this pass

GitHub Actions is unavailable because GitHub reports that the account is
locked due to a billing issue. The staging Render build has therefore been
configured to run the backend suite, frontend suite, and production frontend
build independently of GitHub Actions. That build has not yet run because
the separate staging service still needs its isolated Supabase credentials
and approval.

The available editing environment cannot run npm or reach the npm registry.
Changing package manifests without regenerated lockfiles would leave
`npm ci` out of sync; hand-editing package-lock integrity/resolution data
would be unsafe. No dependency declarations or lockfiles have been changed.

## Required follow-up before release

1. Pin Axios `1.22.0` in both manifests and regenerate both lockfiles.
2. Upgrade the frontend toolchain together: Vite `8.4.1`,
   `@vitejs/plugin-react` `6.3.1`, and Vitest `4.1.12`; pin Vitest
   `4.1.12` in the backend package as well. Keep Node `20.19.0`.
3. Regenerate the root and frontend lockfiles with npm registry access. Do
   not hand-edit integrity or dependency-resolution entries.
4. Run `npm audit --json` at the root and in `frontend`; review every
   remaining high/critical advisory for reachability and application-specific
   exposure.
5. Run the backend suite, frontend suite, and production frontend build using
   the staging Render build gate. Do not consider this review a release
   security sign-off until those checks pass.
