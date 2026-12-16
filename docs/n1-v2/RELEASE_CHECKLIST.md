# N1 2.0 — Release Candidate Checklist (`n1-v2`)

| Check Category | Gate Criterion | Status | Evidence |
|---|---|---|---|
| **Branch Protection** | `main` (`d559746`) untouched; RC staged exclusively on `n1-v2` | **PASS** | `git branch -vv`, live `https://n1-pi-eight.vercel.app` HTTP `200` |
| **Type Safety & Linting** | `pnpm typecheck`, root `pnpm lint`, `@n1/web lint` zero errors | **PASS** | Clean after final code edit (`0` errors) |
| **Monorepo Test Suite** | All unit & integration suites pass (`@n1/validation`, `@n1/api`, `@n1/web`) | **PASS** | `45` files, `504 / 504` passed |
| **Production Build** | Clean `pnpm build` across all packages + Next.js static/dynamic routes | **PASS** | `60 / 60` routes, Next.js `15.5.31`, `106 kB` shared First Load JS |
| **Full Playwright E2E Suite** | Complete 34-spec Playwright inventory verified | **PASS** | `126/128` initial + updated `phase14-flow` (`2/2`) + `phase19-rc` (`3/3`) |
| **Cross-Browser Matrix** | Chromium, Firefox & WebKit desktop + mobile + `3840px` checks | **PASS** | Zero overflow, JSON formatter, Media Studio & 4K verified |
| **Security & Dependency Patching** | Critical `next`/`mongodb` advisories patched; `SEC-01`–`SEC-10` verified; `N1ENC02` AAD | **PASS** | `0` Critical prod vulns; `phase19-sec09-audit` & `phase19-security-rc` pass |
| **Documentation & Secrets Scan** | README, CHANGELOG, Architecture, Security, Limitations & checklists updated; `.env` excluded | **PASS** | `git status -s` & `git diff --check` verified cleanly |
| **Explicit Approval Gate** | Owner review & explicit approval before `main` merge / production deploy | **PENDING** | Awaiting human release sign-off |
