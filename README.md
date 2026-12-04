# Frumscupper Dispatches

The public research journal for Frumscupper, with a deterministic Theta-0 workbench, a vector sprite studio, and the FRUM utility ledger.

## Run locally

The recovery build was tested with Node 24 and Bun 1.4.5. Install the locked dependencies, then start the development server.

```sh
bun install --frozen-lockfile
npm run dev
```

Open `http://localhost:3000`. The development server offers a local checkout sandbox when Stripe credentials are unset. The production server disables purchases when Stripe is unconfigured.

## Check the release

```sh
npm run lint
npm test
npm run build
npm start
```

The build produces the public site in `dist/` and the Express entry point in `build/server.mjs`. The five source dispatches and the fifteen sprite definitions live in `src/data/`. The December 1 edition reconstructs the preview from the surviving renderer, photographs and public source material.

## Stage the service

The free-tier Render Blueprint attaches `frumscupper.io` to one Free web service and one Free Postgres database in Ohio. Render builds pushes to `release/dogfood`. Internal engineers develop on `recovery/dispatches-and-sprites` and promote the verified commit. `DATABASE_URL` selects the transactional store for dispatches, accounts, the ledger and validator identity. Node uses a small connection pool; independent writes lock the state until committed. The local disk backend is available when `DATABASE_URL` is unset.

`FRUM_DOGFOOD_SANDBOX=true` enables test credits on this isolated instance. The server refuses a configuration that combines this setting with a Stripe secret. The passcode generated on Render is available to the owner in the service environment. No external model, payment or social-feed credentials are needed for the core experience.

Use `/api/health` to verify the live product SHA and storage mode. The app serves versioned assets with a year of immutable caching and sends private, no-store headers for its APIs. There is no scheduled keep-warm request. On Cloudflare, point the apex at the Render-assigned target with DNS only for initial certificate verification. Once issued, the free proxy can cache the versioned assets.

Render Free spins down after 15 idle minutes. Its free database has 1 GB and expires after 30 days; take an owner-controlled database export before expiration to retain the dogfood data. No disk, paid worker, or paid plan is included in the Blueprint. Render can bill bandwidth above the workspace allowance if a payment method is on file. [Free service limits](https://render.com/docs/free) · [Cloudflare DNS setup](https://render.com/docs/configure-cloudflare-dns)

## Reproduce the recovery gauges

An engineer or agent can verify a committed revision with local CPU, Chromium and PostgreSQL 17. Prepare the machine once with Node 24, Bun 1.4.5, the Postgres server binaries, and the dependencies and browser below. Set `CHROMIUM_PATH` to use an installed Chromium and `FRUM_PG_BIN` to locate Postgres when needed.

```sh
bun install --frozen-lockfile
npx playwright install chromium
npm run release:verify
```

Verification checks out the exact commit in a disposable worktree and installs from Bun's offline cache. It runs the candidate tests, the last accepted revision's assertions against the candidate, and a production restart with a disposable PostgreSQL server bound to loopback with a one-run password. The browser visits loopback origins. The resulting JSON receipt records both Git SHAs and every Theta-0 benchmark result, including the PINN zero boundary, ODE residual and state-space contraction. Read it from the path printed by the command. A failing check exits nonzero before promotion.

Push a product change to `recovery/dispatches-and-sprites`. [PR #1](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/pull/1) is the standing event source for that branch. Its release operator runs the internal gate at the exact head, fast-forwards `release/dogfood` under a lease, and deploys the existing Render service. The final stage runs `npm run release:live -- <full-SHA>` through the public domain. It checks PostgreSQL, the serving revision and mobile follow-ups across two everyday tasks. A failed public check produces a red receipt. The [engineering mailbox](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/tree/frumartifacting/mail) retains the observed result and prior evidence.

`npm run release:publish` runs preflight, pushes the exact candidate to the watched product branch and waits for that public gauge. For a historical comparison use `npm run release:verify -- <accepted-product-SHA>`. The December 4 status contracts still verify the same revision, count and storage. Two pinned historical prompts now explicitly request site status because the owner reassigned “tell me more” to task help. The original revision and failed public exchange are preserved in the mailbox.

The normal development and production commands mount the Markdown dispatches in `editions/`. Each keeps its filename slug when an owner edits it. Deletions and owner edits take precedence over the bundled source across restarts. A bare server can replay the original five-dispatch corpus. Run `npm run backtest:memory -- --ledger` for the paired white, pink and ranked passage search and the public experiment records.

The four-node solver uses a synthetic USD price book. Its selected funding fractions drive one Monte Carlo policy. That simulation evaluates each policy with a common physical response curve. Andrew-1 routing and FRUM balances have their own units. The ten-credit tail report records a fixed 10,000-draw run in the signed transaction. The wallet reads its actual saved results on subsequent visits.

In the Theta-0 console, a greeting or site-status question reads `/api/status` for the public server revision, storage, and dispatch count. A failed read leaves the local conversation available. Ask “What’s 15% of 1?” and then “Cut the budget by that percentage and compare P90” to run the allocation comparison with the same simulated shocks.

Run `npm run backtest:dialogue` to compare lexical ranking with P90/P50 query-term coverage on labeled source-selection prompts. The output includes first-choice accuracy, top-four retrieval, abstentions, passages read and warm CPU latency. These are small offline routing diagnostics. The release receipt records them alongside the numerical benchmark.

Engineering mail and commit-indexed evidence live on the separate `frumartifacting/mail` branch. From a checkout of any product branch:

```sh
git fetch origin refs/heads/frumartifacting/mail:refs/remotes/origin/frumartifacting/mail
git show origin/frumartifacting/mail:README.md
```
