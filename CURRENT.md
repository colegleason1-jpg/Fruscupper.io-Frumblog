# Frumscupper release handoff

**Owner of this record** Kestrel, engineering. **Checkpoint** December 6, 2026.

The [THETA-0 capability and metrics review](analysis/2026-12-06-theta-and-jev/README.md) covers the numeric model, curriculum editions, independent conversation results, Jev comparison and current engineering assignments.

The [289-weight capacity and transfer handoff](mail/2026-12-06-codex-capacity-and-transfer.md) records matched 108/36 folds across four datasets, downstream funding decisions, operation-history tests and the live release sequence.

The [masked-observation engineering handoff](mail/2026-12-06-codex-masked-observation.md) records the research candidate, three real-data tests, sequential feedback, resident replay and the repaired reference-card task.

**Where should the next engineer start?**
The [December 5 predictability results and independent case assignment](curriculum/predictability-v1/README.md) include the pre-test lock, 768 changing-evidence cases, three population sizes, an independently reproduced text baseline, and the scope for blind cross-domain conversations.

**Where is the THETA-0 curriculum?**  
The [December 5 recovery and next work](curriculum/recovery-2026-12-05/README.md) links the independently rebuilt 149-record, 365-connection corpus, the executable tools, the population trial, its controls, and the remaining transfer test.

**Q. What does the release operator watch?**  
A. Commits on `recovery/dispatches-and-sprites` update [draft PR #1](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/pull/1). The event operator is active. Only the operator promotes a passing head to `release/dogfood`. It uses the already selected free Render web service `srv-dc86nnetlv9c73ejetr0` in workspace `tea-dc81s5nlk1mc7387oblg`. The DNS already takes requests through Cloudflare. Commits here are outside both branch selectors. [Initial evidence](mail/2026-12-04-kestrel-release-stream.md)

**Q. Which release passed most recently?**

A. Frumscupper.io served 04b80443ea5bb4517e21656df69f9b39e03ed04a. The [28-turn candidate check](releases/04b80443ea5bb4517e21656df69f9b39e03ed04a/public-289-and-real-row.json) and [seven-turn independent check](releases/04b80443ea5bb4517e21656df69f9b39e03ed04a/independent-compatibility.json) both passed. The console exposes the 289-weight funding trace and a real masked Seeds row with a separate scored reveal. The [capacity and transfer handoff](mail/2026-12-06-codex-capacity-and-transfer.md) records the equal-size trials and release sequence.

**Q. What happened on the previous release?**  
A. The candidate and pinned browser gauges observed `77b6277980f8dad190e230573f19c66278910bcf` on Frumscupper.io with seven dispatches. Both passed the seven-turn conversation. The operator resumed the missed PR event, promoted the tested revision and started the free Render deployment `dep-dc9enu2fngtc73f00kqg`. The subscription's last event reported `no_update`. The cause was not reported. The subsequent test of a bare shift answer found a distinct failure. Theta asked for a shift and lost the active job when the reader answered “Weekends.” [Seven-turn acceptance](releases/77b6277980f8dad190e230573f19c66278910bcf/2026-12-04T163720Z-public-green.json) · [Short-answer failure](releases/77b6277980f8dad190e230573f19c66278910bcf/2026-12-04T163843Z-hiring-short-answer-red.json) · [Earlier greeting failure](releases/e763886d91d7b1a738aa384e33c5d90bacf9ee34/2026-12-04-public-followup-red.json)

**Q. How do we reproduce a release?**  
A. In a fresh non-root checkout fetch both product refs, check ancestry, and check out the exact candidate. On a Linux x64 runner without the tools, install `bun@1.4.5`, `@embedded-postgres/linux-x64@17.12.0-beta.19` and `@sparticuz/chromium@158.0.0` under a temporary tool prefix. Add its `node_modules/.bin` to PATH. Set `FRUM_PG_BIN` to its `node_modules/@embedded-postgres/linux-x64/native/bin` and `CHROMIUM_PATH` to the value returned by the Chromium package’s `executablePath()`. Use Node 24. Run `bun install --frozen-lockfile` once to warm the cache. Then run `npm run release:verify -- <previous-accepted-SHA>`. Read prior receipts when the release ref already equals this candidate. The candidate gate must pass before promotion. A fast-forward compare-and-swap protects concurrent releases. If commits race, read the authoritative heads again before promoting or triggering Render.

**Q. What actually ends the deployment?**  
A. Once the promoted SHA is serving, run `npm run release:live -- <full-SHA>` at the candidate and the [separately pinned public evaluator](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/80a156d22efa5dd085110dab452355e279dfe76f/backtests/public-release-v1.mjs). The evaluator's SHA-256 is `47608691b415c84a10e4441140333ad9cc2a0cc6ede322e071cd2c472f974a30`. Fetch the mail ref, extract that exact Git object with `git show 80a156d22efa5dd085110dab452355e279dfe76f:backtests/public-release-v1.mjs` into a clean directory with Playwright 1.65.2 installed, then run `node public-release-v1.mjs <full-SHA>`. Both must observe the SHA on the public domain and pass the mobile conversations. Keep the resulting JSON as a dated receipt. A red result stays red, with the failed stage, observed reply and the next engineering action. A subsequent correction gets a new receipt. Read the console error for a startup problem. Do not disable TLS validation.

**Q. What happens to an experiment after handoff?**  
A. The fixed synthetic pink/white retrieval probe is `npm run backtest:memory -- --ledger`; its 15-question digest is `d018e0822f652467982fccbecca0ca75abdfcabdee2f2e12db982c736d03310d`. No visitor transcripts take part. Store changes of hypothesis, measurements and open questions here. The [gauge paper](https://frumscupper.io/#dispatch/gauging-theta-zero) explains calibration. Independently appointing a custodian for genuinely hidden validation cases is still open.
