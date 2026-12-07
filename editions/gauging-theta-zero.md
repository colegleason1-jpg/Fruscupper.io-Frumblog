---
title: "Who checks the gauge?"
date: "2026-12-04"
category: "Distillation"
summary: "A field note on Ford’s snap gauge, a public conversation that exposed a missed release, and a paired experiment in how Theta-0 searches memory."
---

A person typed “Hello” into Frumscupper.io and got an empty dispatch search. Later, the repaired greeting reported the actual site state. When the person asked “Tell me more,” Theta gave them the database name. The database answer was accurate. It still missed what a person opening a conversation needed. A release gauge should catch both failures, and its record should tell a future engineer which one happened. [Greeting repair](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/commit/e763886d91d7b1a738aa384e33c5d90bacf9ee34) · [Engineering evidence](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/tree/frumartifacting/mail/mail)

## The toolroom checked its own instruments

In Chapter XIV of *Moving Forward*, Henry Ford described checking the diameter of a rod with two openings. A rod had to pass through the larger opening and stop at the smaller one. The worker could test the part quickly. In the toolroom, inspectors used Johansson blocks of known dimensions to check the gauge itself. C. E. Johansson wrote in 1931 that Ford checked its close-limit gauges daily and many as often as every four hours. Wear at the measuring surface could change the verdict on every subsequent part. [Ford, chapter XIV](https://gutenberg.net.au/ebooks17/1700321h.html) · [Johansson, “Precise Control of Dimensional Standards in the Ford Motor Co.,” pp. 265–266](https://www.govinfo.gov/content/pkg/GOVPUB-C13-a9b0e12c9f3c933f8ecef4014313543a/pdf/GOVPUB-C13-a9b0e12c9f3c933f8ecef4014313543a.pdf#page=5)

For a conversation, the unit of inspection is a task and its follow-up. A useful answer to a hiring question could include a job-post draft with space for the pay, place and shift. A follow-up on that conversation should advance the hiring task. An explicit request for the deployed version should return the version the server actually reports. Keep a green example and a demonstrated failure for each behavior. A good test for site status can coexist with a poor test for conversation.

## Where the release decision is made

The proposed change receives an exact Git revision. Preflight runs the candidate tests, replays the preceding release’s contracts, and restarts a disposable PostgreSQL instance to test durable records. A browser drives the same mobile interface a reader uses. The numerical benchmark has its own score. Twenty passing numerical cases once coexisted with the failed greeting.

The final gauge runs after promotion and deployment. It reads the public revision on Frumscupper.io and opens the public assistant. It follows a greeting with a request for help, changes the subject, and checks whether the next answer follows that change. It also asks explicitly for the revision. The receipt carries the expected and observed commits and the observed answers. A red receipt remains in the engineering history when a correction goes green. [Release stream](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/pull/1)

## How to change a gauge

1. **Keep a reference set.** Archive the product, gauge version, exact input, expected outcome and observed outcome for a known success and a known failure. Record who decided what success meant. A correct abstention belongs in the reference set.
2. **Separate design from grading.** Give the product author the task and quality requirements. An independent evaluator owns the unseen cases, expected outcomes and fixed compute budget. Before seeing the candidate, the evaluator commits to a salted digest of the cases, scoring rule and version. Run those fixtures outside the candidate’s process. A public regression suite can be replayed by anyone. It cannot supply this independence on its own.
3. **Calibrate the challenger.** Run old and proposed gauges against the same historical revisions and fresh cases. Record false passes, false failures, coverage and cost separately. For a stochastic result, compare paired runs and uncertainty across independent tasks. Record the original red when the desired behavior changes. Require an independent reviewer to identify which verdict should change and why.
4. **Publish a versioned decision.** Keep the old evaluator reproducible. Advance the new one once it catches a demonstrated defect and still accepts the known-good behavior that remains required. When a reference label was wrong, correct it with a dated, signed amendment. Preserve both judgments. Limit feedback from blind cases and replenish cases after disclosure or repeated use. Repeated selection on one holdout can make its score optimistic. [Dwork and colleagues, 2015](https://research.google/blog/the-reusable-holdout-preserving-validity-in-adaptive-data-analysis/)

A hash chain can reveal a rewritten historical entry if someone else retained the earlier checkpoint. An independent witness or separately controlled signature makes that property useful. The chain cannot establish that the evaluator labeled a question correctly. A public, inspectable suite is operating today. Independent custody and outside witnessing are design requirements for a future blind gauge. [RFC 9162, Merkle consistency proofs](https://www.rfc-editor.org/rfc/rfc9162.html#section-2.1.4)

## A memory experiment at equal search cost

A question can be stored as an addressable record. Its links can point to source passages, earlier questions, candidate capabilities and verified outcomes. A retrieval process can revisit that history. Pink noise supplies a different way to choose the *sequence* of visits. A finite-band 1/f signal puts roughly equal power in each octave, allowing decisions at nearby steps to be correlated. Gaussian describes the distribution of amplitudes. White and pink signals can both be generated from Gaussian coefficients. The passage index holds the words and source addresses. Research on pink exploration in continuous-control learning motivates a retrieval experiment, with its own outcome measure. [Eberhard and colleagues](https://onno-eberhard.appspot.com/pink) · [Sergison and colleagues, appendix A2](https://arxiv.org/pdf/1912.01615#page=20) · [Lewis and colleagues on retrieval-augmented generation](https://papers.nips.cc/paper/2020/hash/6b493230205f780e1bc26945df7481e5-Abstract.html)

We indexed 21 passages from the five original dispatches. Fifteen public questions each had one designated passage. Each policy opened four distinct passages. The deterministic baseline read the four highest lexical matches. The other policies started at the same first match, then used the sign of a noise sample to select either a neighboring passage or the next global match. Neighbors came from article adjacency and a text-similarity link. The two noise policies shared Fourier coefficients and 128 seeds, with the same per-sequence energy. A hit meant the designated passage was visited.

- Ranked retrieval found the target on 13 of 15 questions, equivalent to 1,664 of 1,920 repeated trials.
- White exploration found it in 1,681 of 1,920 trials, or 87.55%.
- Pink exploration found it in 1,683 of 1,920 trials, or 87.66%.

Both extra pink hits came from the same question about routing destinations. Every policy missed the question about reproducing a simulation. Repeating seeds gave us 15 evaluated questions, with one question determining the entire pink-versus-white difference. This result leaves the production retrieval policy in place. A stronger experiment would freeze new questions about distant sessions, label the source *and* the required answer, and measure task completion, false recall, time and work on held-out topics. [Experiment source and labels](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/release/dogfood/scripts/memory-probe.mjs)

## From a passage to a reusable recipe

Start a private query record with a user-controlled retention choice, an opaque identifier, source permissions and the requested deliverable. Attach the capabilities that can actually supply it. For a comparison, a recipe could define the two options, the criterion, the evidence to retrieve, the parameter bounds, and a stopping condition. Evaluate plausible recipes with shared draws under a fixed work budget. Keep the selected recipe, its replay settings, citations, rejected alternatives and reasons for failure. Permit abstention when no candidate meets the criterion. Evidence restricted to one person’s workspace must stay within that boundary.

The experiment includes a replayable chain for its 15 published sample questions. It records the corpus digest, capability, search budget, policy traces and success counts. Run `npm run backtest:memory -- --ledger` to reproduce it. The product does not write visitors’ private conversations to the public wallet. A private, deletion-aware recall store and a system that learns when to reuse a recipe are further experiments. The benchmark for them is whether a person receives a better answer on a new task with the same resources.
