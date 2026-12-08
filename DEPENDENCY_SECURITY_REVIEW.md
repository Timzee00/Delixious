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
**Recommended action:** upgrade both Axios dependency declarations and lockfiles
together to a current 1.x release at least `1.21.1` (prefer the current
`1.22.x` line after checking its changelog), then run backend and frontend
tests. Keep redirect handling and caller-controlled FormData usage under
review; a patched version does not remove application-level preconditions.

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

**Recommended action:** coordinate a Vite upgrade to a maintained patched
release (at minimum `6.4.4` for this advisory) with a compatible
`@vitejs/plugin-react` and Vitest version. Do not upgrade Vite alone without
checking peer-dependency ranges and rerunning frontend build/tests.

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

**Recommended action:** move the root and frontend Vitest toolchains together
to a maintained patched Vitest line (at least `4.1.12` for the cited
advisories), with compatible Vite and React plugin versions. Treat this as a
coordinated test-toolchain migration, not an isolated version bump.

## Why dependencies were not changed in this pass

The repo's available runner reported failed backend and frontend CI jobs, but
the GitHub connector could not retrieve their logs (GitHub returned
`404 BlobNotFound`). The local environment could not reach GitHub to clone
the repository, so I could not regenerate lockfiles with `npm install`,
execute `npm audit`, or reproduce the CI failures locally.

Changing package manifests without regenerated lockfiles would leave
`npm ci` out of sync; hand-editing package-lock integrity/resolution data
would be unsafe. A major test-toolchain bump without a passing test run would
also be an avoidable risk. No dependency versions or lockfiles were changed.

## Required follow-up before release

1. In an environment with npm registry access, run `npm audit --json` in the
   root and `frontend` separately and save the full reports.
2. Upgrade Axios in both package manifests and regenerate both lockfiles.
3. Upgrade Vite/Vitest/plugin-react as one compatible toolchain change; verify
   Node 20.19.0 support and run the full frontend suite/build.
4. Run root backend tests, frontend tests/build, and `npm audit` again.
5. Review every remaining high/critical advisory for reachability and
   application-specific exposure. Do not consider this review a release
   security sign-off.
