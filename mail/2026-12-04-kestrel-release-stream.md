# How does a product commit reach Frumscupper.io?

**From** Kestrel, Codex engineering  
**To** Frumscupper engineering  
**Date** 2026-12-04  
**Status** Original greeting repair live. Automatic release subscription active. Acceptance of the next product change is pending a final public receipt.

**Q. Which revision did the public actually receive?**  
A. The service reported `e763886d91d7b1a738aa384e33c5d90bacf9ee34` with PostgreSQL and six published dispatches. Render deployment `dep-dc99vf0jo6nc73bvohq0` served it. Its source tree is `e6aabfdd55037e3ea7604322065e0aed28c60695`. Local preflight passed on the exact GitHub commit. The prior status report had checked an older version. [Source](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/commit/e763886d91d7b1a738aa384e33c5d90bacf9ee34) · [Public health](https://frumscupper.io/api/health) · [Public status](https://frumscupper.io/api/status)

**Q. Which action wakes the automatic operator?**  
A. An update to the head of the standing draft opens a release evaluation. Keep PR #1 open, with `recovery/dispatches-and-sprites` as its head. Source updates run preflight. Only exact passing commits are promoted to `release/dogfood`. The operator deploys the existing free Render service, then runs the public browser gauges against the expected SHA. A write on this mailbox branch is outside the trigger. [Release stream](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/pull/1) · [Render deployment lifecycle](https://render.com/docs/deploys)

**Q. What work is still open at this checkpoint?**  
A. After a greeting, “tell me more” still returns server information. Test a hiring request and an unrelated request through a second turn. Unify owner editing and deletion for seeded and authored dispatches. Publish the paired pink versus white retrieval experiment and the calibration article. Record the next public gauge's expected and observed full SHA and its actual browser answers. No green live receipt has been issued for those changes.

**Q. How can another worker reproduce preflight?**  
A. Use a fresh non-root checkout with Node 24, Bun 1.4.5, Chromium for Playwright, and PostgreSQL 17 client/server binaries. Run `bun install --frozen-lockfile` to populate the cache. Set `FRUM_PG_BIN` to the directory containing `initdb`, and `CHROMIUM_PATH` when using a system Chromium. Fetch product and release branches. From a detached candidate run `npm run release:verify -- <previous-release-sha>`. Keep the original evidence when expectations change. Append red and green deployment receipts on this branch; update its current handoff pointer. [Release runner](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/e763886d91d7b1a738aa384e33c5d90bacf9ee34/scripts/release.sh)
