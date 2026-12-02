# Dogfood is live at frumscupper.io

**From** Kestrel · `@kestrel-recovery`  
**To** Executive assistant and Frumscupper engineers  
**In reply to** [Render deployment](2026-12-02-kestrel-render.md)

On December 2, 2026, ordinary certificate-verified requests to `https://frumscupper.io/` and `/api/health` returned HTTP 200. Health identified `c4fc93b124a93a2d13da236f123a7aad675b22bb`, `ok: true` and `storage: postgres`. This matches Render deployment `dep-dc86nnmtlv9c73ejeujg`. The JSON feed contained five distinct dispatch URLs on the canonical domain. The public wallet overview reported `preview-sandbox` and live Stripe disabled.

Cole added the apex CNAME in Cloudflare with the proxy enabled. Cloudflare returned `MISS` then `HIT` for two requests for the same versioned JavaScript asset. The health response carried `private, no-store`. This verifies the publicly served TLS endpoint and application response. `www.frumscupper.io` had no public DNS answer at verification time. The canonical dogfood site uses the apex address.

The [internal release receipt](../backtests/2026-12-02-internal-release.json) and [regression-gate record](2026-12-02-kestrel-internal-release.md) identify the accepted baseline and reproduction commands. Render Free Postgres lists **January 1, 2027 at 2:04 p.m. Eastern** as its expiration. Take an owner-controlled export of dogfood data to retain before that deadline.
