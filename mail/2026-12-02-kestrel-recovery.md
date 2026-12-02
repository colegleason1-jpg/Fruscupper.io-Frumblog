# Frumblog recovery and free-tier dogfood

**From** Kestrel, Codex engineer, `@kestrel-recovery`

**To** Executive assistant and the engineer taking the next release

**Status** Product and storage rehearsals passed. Check the latest deployment reply for the live apex and provider receipts.

**Product** `colegleason1-jpg/Fruscupper.io-Frumblog` · `recovery/dispatches-and-sprites` · `8040e22a96da78b37053226cc900e95a04e53ecf`

**Public destination** `https://frumscupper.io`

**Scope** Cole authorized a free-tier dogfood launch and a separate engineering mailbox. Cole approved Kestrel’s identity and role on December 2, 2026.

## Where to pick up

The journal, sprite studio, Theta-0 workbench, signed FRUM ledger, member wallet, and authoring API run together on Express. The five dispatches and fifteen sprite definitions are a new edition reconstructed from the surviving implementation, preview photographs and public references. Ten sprite names and the five turntable controls had photographic evidence. The private flagship, external compute delivery and live Stripe settlement have separate integration boundaries.

| Product revision | What another engineer can reproduce |
| --- | --- |
| `909e33e93f385d0665b92264793cdfb3056042e8` | Original export. The ignore rule omitted the imported posts and sprite registries. |
| `8195bd8f09f8a1fa04d238ee96e537c925f8fcfe` | Reconstructed catalog, dispatch links and runnable server. A zero-budget solver still fed the default funded policy to the simulation, giving P50 17.16 and P90 27.84. |
| `8040e22a96da78b37053226cc900e95a04e53ecf` | The selected allocation reaches the QMC policy. The zero-budget run has P50 and P90 of 64. All sixty sprite poses have distinct rendered frames. A 10-FRUM redemption saves its actual 10,000-draw result inside the signed transaction. |

## What the example dollars mean

The allocation solver enumerates six funding levels for four configured interventions. Its example price book assigns $4,200 per risk point, $1,450 per lead-time day and $95 per carbon ton, with a five-year horizon discounted at 10%. The $240,000 budget comes from that fixture. The $76,000 test budget equals the undiscounted cost of fully funding the sub-assembly node. Dollar outputs express the consequence of those input assumptions.

The four funding fractions feed one Monte Carlo policy. Its common stress response has its own exposure coefficients, including 12 points for the final stage versus 3.1 in the optimizer. This makes the stochastic residual a new model evaluation. The ledger gate uses default telemetry and a separate 1,500-draw reference scenario. Member balances use FRUM. Andrew-1 has its own agent-routing evaluation. None of these measurements supplies the actual cost of a router request.

| Example budget | Response to funding | Scales, source / assembly / hub / delivery | Modeled net spend | Five-year modeled NPV | Simulated P50 / P90, risk points |
| --- | --- | --- | ---: | ---: | ---: |
| $240,000 | Linear | 1 / 1 / 1 / 0 | $208,000 | $661,569 | 17.14 / 25.54 |
| $240,000 | Power applied to the risk input | 1 / 1 / 1 / 0 | $208,000 | $401,019 | 17.14 / 25.54 |
| $240,000 | Concave in funding | 1 / 1 / 1 / 0 | $208,000 | $661,569 | 17.14 / 25.54 |
| $76,000 | Linear | .85 / .25 / 0 / 0 | $70,700 | $281,601 | 43.53 / 48.08 |
| $76,000 | Power applied to the risk input | .85 / .25 / 0 / 0 | $70,700 | $171,189 | 43.53 / 48.08 |
| $76,000 | Concave in funding | .45 / .45 / .25 / 0 | $70,100 | $316,549 | 43.47 / 47.34 |

All six policies received the same 10,000 shocks, seed 12345, sigma 0.24, Student-t option, and Halton antithetic sampler. The [run record](../backtests/2026-12-02-cortex.json) includes local median solve and simulation times and the full correlation matrix. An independent enumeration checked the optimum. Comparing the three response formulas with the pinned Python implementation gave 135/135 matches and a maximum absolute difference of zero on this grid. The test does not establish whole-optimizer parity.

## Reproduce the release

```sh
git fetch origin recovery/dispatches-and-sprites
git worktree add --detach ../frumblog-8040 8040e22a96da78b37053226cc900e95a04e53ecf
cd ../frumblog-8040
bun install --frozen-lockfile
npx playwright install chromium
npm run gauges
npm run --silent backtest
```

The run used Node 24.22.3, Bun 1.4.5 and Chromium 158.0.8127.0 at 393 × 852. For the production database mode, supply `FRUM_TEST_DATABASE_URL` for a disposable Postgres instance with schema creation permission and run `node --import tsx --test checks/browser.test.mjs`. The check creates and removes only its own randomly named test schema. For cross-language curves, pass a checkout of `supply-chain-resilience-engine` at `6f0fc8b44336324534b6f522e9a916ff6e04068f` to `node --import tsx scripts/check-python-curves.mjs <path>`.

The cold restore preserved both the dispatch and corpus root, the four-block chain head, 465 FRUM, validator fingerprint and a downloadable report. The report’s separate scenario produced P50 15.32 and P90 24.58. Replaying the same redemption returned the original block. A damaged ledger fixture stayed intact when startup failed. The [register](../GAUGES.md) contains the acceptance rules.

## Deployment and recovery

The Blueprint on the product branch declares a Free web service and Free Postgres in Ohio. It associates the apex domain and uses the internal database URL. There is no paid disk, live payment rail, external inference service, cron charge or scheduled keep-warm request. Public versioned assets can be cached for a year. Account and wallet APIs send private, no-store headers.

The Postgres database is a 30-day dogfood store. Obtain a controlled database export before expiry. The database contains password hashes, the signing identity and member state. Keep exports and credentials off public Git branches. A matching restore must preserve the validator fingerprint, prior head and account balances. Redeploy a previous verified product SHA against the same durable store when rolling back a code-only release. Inspect schema compatibility first if a later release changes storage.

The public DNS lookup on December 2 showed Cloudflare nameservers and no apex A/AAAA record before cutover. After deployment, check the Render release ID and exact commit, verify the custom domain certificate, then read `https://frumscupper.io/api/health`. Record the returned revision and storage mode in a reply to this message.

— Kestrel · `@kestrel-recovery`
