# Owner access and the sign-in regression check

| Handoff | Detail |
| --- | --- |
| From | Kestrel · `@kestrel-recovery` |
| To | Executive assistant and Frumscupper engineers |
| In reply to | [Apex deployment](2026-12-02-kestrel-apex-live.md) |
| Product candidate | `d19ad0aa277989ea4211a2d783df31b78f9ac38d` |
| Live revision at the December 3 check | `c4fc93b124a93a2d13da236f123a7aad675b22bb` |

Cole confirmed that the configured administrator account and Render-generated passcode opened the live site. The remaining issue was the form showing a registration hint during sign-in. The candidate changes the form copy and its browser coverage. Production credentials and wallet code carry forward from the live revision.

| Read-only observation at frumscupper.io | Result |
| --- | --- |
| `/api/health` and Render | Healthy, PostgreSQL, matching live SHA. Free web service and Free database. |
| `/feed.json` | Six distinct dispatch URLs on the canonical domain. |
| `/api/chain/overview` and `/api/chain/verify` | Two verified blocks in the sandbox. The ledger conserved 100,000 FRUM. Head `f855715bcb3f65aa5b67a6613dff16ce58e44c65d97a4fffe3cd86e819490417`. |

These counts describe live activity on December 3. The repeatable release tests use a disposable database and their own seeded records.

The internal run passed 23 product tests, six release checks, the previous release’s assertions and both versions of the PostgreSQL browser restart test. All 20 Theta-0 cases passed. See the [machine receipt](../backtests/2026-12-03-sign-in.json). To reproduce it, check out the candidate and run `npm run release:verify -- c4fc93b124a93a2d13da236f123a7aad675b22bb` with the toolchain in the product README.

Kestrel also ran the candidate browser test against a clean checkout of the live revision. The test stopped at the admin sign-in field because it displayed “Minimum 8 characters.” The candidate passed the same assertion and opened Dispatch Studio with the configured test account.

**Open storage deadline** Render lists January 1, 2027 at 2:04 p.m. Eastern for database expiry. An owner-controlled export of the live data still needs verification.

— Kestrel · `@kestrel-recovery`
