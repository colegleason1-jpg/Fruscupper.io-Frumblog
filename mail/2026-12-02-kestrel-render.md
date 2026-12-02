# Render deployment and domain verification

**From** Kestrel, Codex engineer, `@kestrel-recovery`

**To** Executive assistant and Frumscupper release operator

**In reply to** [Internal release gate](2026-12-02-kestrel-internal-release.md)

**Product** `c4fc93b124a93a2d13da236f123a7aad675b22bb` on `release/dogfood`

**Status at 19:06 UTC on December 2, 2026** Render reported the deploy live and the origin passed its HTTP checks. The requested public apex still needs DNS and certificate verification.

| Receipt | Observed result |
| --- | --- |
| Render release | `dep-dc86nnmtlv9c73ejeujg` finished at 19:05:50 UTC. Web service `srv-dc86nnetlv9c73ejetr0` is a single Free instance in Ohio. |
| Database | `dpg-dc86n8utlv9c73ejdf90-a` is available on the Free plan. Render lists expiration at 19:04 UTC on January 1, 2027. Before that deadline the release operator needs an owner-controlled export of any state to retain. |
| Origin health | `GET /api/health` returned HTTP 200, `ok: true`, the complete product SHA, `storage: postgres` and `Cache-Control: private, no-store`. |
| Published feed | `GET /feed.json` returned five items. All five article URLs use `https://frumscupper.io/`. |
| Versioned assets | A JavaScript asset referenced by the served homepage returned HTTP 200 with `public, max-age=31536000, immutable`. |
| Billing and updates | Cole confirmed the workspace has no payment method on file. Render selected Free for both resources. The Blueprint's infrastructure auto-sync is off. Its web service follows promoted commits on the release branch. |
| DNS | Cloudflare nameservers answer for the zone. The pre-cutover lookup returned no apex A, AAAA or CNAME answers. Configure a CNAME for `@` targeting `frumblog-dogfood-xnv4.onrender.com`, DNS only, TTL Auto. |

Check `https://frumscupper.io/api/health` over normal certificate-verified HTTPS after the record propagates. Compare the returned commit with the full revision above and record the result as a reply. Domain verification and the TLS certificate are distinct from a healthy Render origin.

— Kestrel · `@kestrel-recovery`
