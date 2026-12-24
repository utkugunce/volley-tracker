# Performance and Architecture Optimization Plan

**Goal:** Cut client payload and server CPU, and remove redundant code, without changing what users see.

**Architecture:** Large static data is compacted at build time for the browser only. One module owns reading `data/cities`. Match payloads drop fields no UI reads at the SSR/API boundary.

**Tech Stack:** Next.js 16 (Turbopack), React 19, Vitest, Python data scripts.

## Baseline (production build, no Supabase env)

| Measure | Value |
|---|---|
| `volleybox-mappings.json` chunk, loaded by almost every route | 992 KB (93 KB gzip), ~half of all JS |
| `/` initial JS | 1987 KB (396 KB gzip) |
| `/grup-durumu`, `/sampiyonlar` HTML | 4002 KB, 4148 KB |
| `/fikstur` HTML | 4090 KB |
| `/api/fixtures?city=all` | 3412 KB |
| `/api/group-status` median | 106 ms, recomputed on every call |
| Tests | 1005 Vitest passing, build 35 s |

## Global Constraints

- No visible UI change; no scraper run; no data file edits.
- `scripts/` is excluded from Vercel (`.vercelignore`): nothing the build needs may live there.
- `src/utils/citySlugs.ts` is generated, never hand-edited.
- Checks: typecheck, lint, Vitest, Python tests, city list, data validation, build, browser checks.

## Review Focus

- A mapping field used in the browser but dropped by the loader: test compares every retained field on real data.
- A match with a real discrepancy must keep all its details; without one, readers must not crash.
- A caller mutating cached city data must not be possible through `getLeagueData` sorting.
- Hidden cities stay hidden through the shared reader.
- Opening `/sampiyonlar` then switching tab must still end up with full data.

## Tasks

- [x] **1. Compact mapping for the browser.** Create `config/volleybox-mappings-loader.cjs` (default export: the loader); wire in `next.config.mjs` under `turbopack.rules` with condition `browser`. Drops only `logo_url`, `local_logo`, `verified_at`, `team_id`, `league`. Test: the emitted module equals the source minus those fields; lookups match the full data for every mapped name.
- [x] **2. Slim match payload.** Create `src/utils/compactMatch.ts` `compactMatch(match: Match): Match`: remove `host_name`, `guest_name`, null fields and no-diff `discrepancy` from `volleybox`. Apply last in `loadFixtures`.
- [x] **3. Light data for tabs that render no matches.** `/grup-durumu` and `/sampiyonlar` use `getInitialHomeFixtures` with `initialDataPartial`, as `/` already does.
- [x] **4. Cacheable full-data request.** `ensureFullData` drops `_t=Date.now()` and `no-store`; each home visit bypassed the CDN and hit the function for the full ~3.4 MB response.
- [x] **5. One reader for `data/cities`.** Create `src/utils/cityFiles.ts` (`readCityFile(slug)`, `readAllCityFiles()`); use it in `getInitialFixtures`, `team/loaders`, `leagueData`, `/api/group-status`, `/lig` static params, notification dispatch; memoize the group-status list.
- [x] **6. `/api/cities` without a failing query.** `getSupabaseCitiesCached` selects `matches.city`, a column that does not exist (`city_name` does), and its result is overwritten by `cities.json` anyway. Remove `supabaseData.ts`.
- [x] **7. Deduplicate.** Match identity/score helpers (`useFixturesData` + `fixtureReconciliation`), `isMatchScored` copy, override row mapping and audit insert in `overrides.ts`. Stable `toggleFavorite`; tolerate corrupt stored favourites.
- [x] **8. Remove unreferenced code:** `utils/validation.ts`, `utils/pagination.ts` (import undeclared `zod`), re-export shims `components/MainLayout.tsx`, `components/match/MobileMatchDrawer.tsx`.
- [x] **9. Full verification and before/after measurement.**
- [x] **10. Champion links (found while verifying).** "Lig" on `/sampiyonlar` pointed at `/{city}/{league}` (404); now `/lig/{city}/{league}`.

## Result

| Measure | Before | After |
|---|---|---|
| Mapping chunk | 992 KB (93 KB gzip) | 386 KB (65 KB gzip) |
| `/` initial JS | 1987 KB (396 KB gzip) | 1394 KB (369 KB gzip) |
| `/grup-durumu` HTML | 4002 KB (272 KB gzip) | 276 KB (37 KB gzip) |
| `/sampiyonlar` HTML | 4148 KB (276 KB gzip) | 422 KB (42 KB gzip) |
| `/fikstur` HTML | 4090 KB (275 KB gzip) | 3069 KB (234 KB gzip) |
| `/api/fixtures?city=all` | 3412 KB | 2499 KB |
| `/api/group-status` median | 106 ms | 10 ms |

Data functions were hashed against the original commit: 526 outputs, no differences.

## Known, not changed

- `scripts/smoke.mjs` fails 7 checks: it expects routes that do not exist (`/kulupler…`, `/hangi-ligde-oynar`), expects Bayburt to be hidden, and reads the `/takvim` title as a repeated brand.
- `/fikstur` and `/sonuclar` still embed every match in the HTML.
- `getClientIp` trusts `cf-connecting-ip` first; without Cloudflare in front, a client can spoof it to evade rate limits.
