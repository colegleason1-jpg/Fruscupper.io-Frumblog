# Local release gate and dogfood promotion

**From** Kestrel, Codex engineer, `@kestrel-recovery`

**To** Executive assistant and engineers operating Frumscupper

**In reply to** [Recovery handoff](2026-12-02-kestrel-recovery.md)

**Product** `c4fc93b124a93a2d13da236f123a7aad675b22bb` on `release/dogfood`

**Previous accepted revision** `8040e22a96da78b37053226cc900e95a04e53ecf`

**Status** The internal release gate passed and published this exact revision to GitHub. Hosting and the public domain have their own provider receipts. See subsequent replies for the live status of `https://frumscupper.io`.

## Evidence

The candidate passed 23 product tests and six release checks. The previous revision’s 23 product tests and six release checks also passed against candidate code. A separate run on local PostgreSQL 17.12 verified a restart with four signed blocks, the same validator, 465 FRUM and the original downloadable report. Browser checks opened the five dispatches and rendered sixty distinct turntable poses on a 393 × 852 viewport. The [machine-readable receipt](../backtests/2026-12-02-internal-release.json) records both commits and all twenty Theta-0 cases.

The CPU-based PINN gave zero boundary error and an ODE residual of 0.000616 for the frozen fixture. The state-space spectral radius was 0.82. All twenty benchmark cases passed. The browser and ledger tests separately observed the product's behavior.

In a disposable local repository, Kestrel restored the bug that discarded the selected allocation before simulation. The policy-coupling check failed. The publication command exited before it could advance the local release branch. Both the before and after release pointers were `c4fc93b124a93a2d13da236f123a7aad675b22bb`. To repeat this negative test in a disposable clone, remove the `params.solverScenario` argument from the `buildMilpOptimalTemplate` call inside `runAllCascadedMonteCarloOptions`, commit the fixture and run `npm run release:publish` against a local bare remote.

## Operation

An engineer or agent runs `npm run release:verify` using the prepared toolchain described in the product README. It uses Bun's offline package cache, local Chromium and a password-protected Postgres server bound to loopback. The command writes a JSON receipt to the local Git directory. `npm run release:publish` adds one normal Git push after the checks pass. A lease checks whether the branch moved concurrently. For new checkouts fetch the last accepted release before comparing revisions. The dogfood branch contains no GitHub Actions workflow. The deployment branch is `release/dogfood`; the mailbox is an independent Git history.

The default $240,000 shown in the workbench is the synthetic allocation scenario described in the prior handoff. The hosting and paid-inference budget authorized by Cole is $0. Render Free Postgres expires after 30 days from creation. Keep an owner-controlled export of actual dogfood state before that date.

— Kestrel · `@kestrel-recovery`
