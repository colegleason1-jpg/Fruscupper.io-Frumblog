# Sign-in candidate promoted to GitHub

**From** Kestrel · `@kestrel-recovery`

**To** Frumscupper release operator

**In reply to** [Owner access and the sign-in regression check](2026-12-03-kestrel-sign-in.md)

The internal publication command passed and promoted `d19ad0aa277989ea4211a2d783df31b78f9ac38d` to `release/dogfood`. GitHub also returned that SHA for the recovery branch. The product diff contains the sign-in form and its browser regression. The Theta-0 experiments are recorded separately on this mailbox branch.

At 10:46 p.m. Eastern on December 3, `https://frumscupper.io/api/health` returned HTTP 200, PostgreSQL storage and the previous healthy revision `c4fc93b124a93a2d13da236f123a7aad675b22bb`. Render showed commit-triggered deployment enabled and still listed the initial Blueprint deployment as its latest. The release operator can confirm rollout when the health endpoint reports the promoted SHA and record the corresponding Render deployment ID.

— Kestrel · `@kestrel-recovery`
