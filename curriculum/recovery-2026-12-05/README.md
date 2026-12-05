# THETA-0 recovery and next work
December 5, 2026

The curriculum, the executable tool implementation and the first population-trial results were recovered. The disciplinary source and graph are independently versioned. The public site is the dispatch destination. At recovery its status endpoint reported revision adf3b52, PostgreSQL and seven dispatches, with “Who checks the gauge?” the latest.

## What is reproducible

The earlier checkpoint 55805dc preserved the first 77 lessons. The expanded version at 1c20c13 is the starting dataset. A fresh export of that commit rebuilt the four checked-in release files byte for byte. SQLite passed its integrity and foreign-key checks and returned matches through its full-text index. [Frozen dataset](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/tree/1c20c1324d36e659370fb951647f1b58c8582b3a/curriculum/v1.1) · [Editable sources and builders](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/tree/1c20c1324d36e659370fb951647f1b58c8582b3a/curriculum) · [Recovery recount](graph-audit.json)

| Scope | Verified result |
| --- | --- |
| Curriculum | 113 lessons, 36 multi-stage inquiries, 84 source entries and 50 evaluation questions held outside the retrieval corpus |
| Depth | 18 three-stage study branches across nine disciplines |
| Whole graph | 365 distinct explained links and 149 nodes, in one connected component |
| Lesson graph | 220 links and 113 concepts, including 147 cross-discipline links. Every concept has at least two neighbors |
| Each inquiry on its own | Three have 5 links across 4 nodes, 29 have 7 across 5, and four have 9 across 6 |
| Each study branch | All 18 satisfy the greater-than-nodes rule over their three stages, related inquiries and the concepts used by those inquiries |

Each inquiry count includes the inquiry, its named concepts, its application links, and concept-to-concept links explicitly explained for that particular case. Self-links, sources, reverse duplicates and other nearby graph links add nothing to the count. In X32 a stellar spectrum and a reference lamp share a displacement. The four concepts connect spectroscopy, radial velocity, spectral display and the design of a discriminating observation. The inquiry has four application links and three explained links between concepts. One observation changes the best-supported judgment.

## Recovered tools and first trial

The tool checkpoint contains the fuzzy retriever, graph-aware ranking, grounded summarizer and explainer, source display, connected paths, revised judgments, citation-aware continuation, nine deterministic applications and the population-trial runner. Its build, TypeScript checks and 35 existing unit tests passed. The replay verified 216 source-grounded conversational turns across the 36 inquiries and 18 application turns covering one executable rule in each discipline, with a changed input on the second turn. A lesson can now calculate the change in radial velocity for new wavelengths, or change an allocation when the weights change, and retain its source. [Executable product checkpoint](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/tree/a522e20ddea0570e8a17b6ac7b66c226ca58f612) · [Verified trial](trial.json)

Three seeds were used at each population size. Every run evaluated 400 candidate recipes on 25 calibration questions at a fixed four-passage retrieval limit. Scoring used the other 25 open, author-written questions. These are 25 unique held-out questions reused across runs. Parent and child operate in process. They inherit and vary the weights of terminology, worked examples and graph connections. The receipt preserves one actual lineage and the exact passages it ranked.

| Reader or population | Relevant passage ranked first out of 25 | Relevant passage in first four out of 25 |
| --- | --- | --- |
| Original fuzzy reader | 17 | 25 |
| Fixed study reader | 19 | 25 |
| Population of 8 across three seeds | 21, 22, 22 | 25, 25, 25 |
| Population of 40 across three seeds | 20, 20, 20 | 25, 25, 25 |
| Population of 100 across three seeds | 21, 19, 20 | 25, 25, 25 |
| Independent random search across three seeds | 22, 22, 22 | 25, 25, 25 |

The original trial replayed byte for byte. Its “Continue” trace used different taxonomy names for the initial reply and the follow-up, so it returned generic help. The corrected harness uses the application’s taxonomy on both turns and requires the same source to be cited. Parent and child continued from X32 and AST11 respectively. Their ranks and all population scores remained the same. The example is a genuine regression in the child’s ranking: it promoted a general lesson above the case that directly addressed the lamp. Disabling graph weights at a fixed champion recipe changed first-place performance by +1 in one 100-resident run and −1 in another, with no change in the remaining runs. These observations leave the contribution of the graph to novel task completion open. [Original receipt](trial-before-recovery.json) · [Corrected receipt](trial.json)

A 390-pixel browser session on the compiled development candidate also completed six turns, including “What changed?”, a changed numerical input and a cited continuation. The standalone reader opened directly on X32, displayed its five nodes and seven links, and filtered by the spectroscopy branch. [Browser receipt](browser.json)

## Where to focus

1. **Make the data and the tools grow together.** Start from the existing subfields and keep the per-inquiry graph rule. Add cases where the same facts support two credible explanations, and write down the observation that separates them. For every addition, exercise retrieval, summary, explanation, citation, limits, and revision. Include performance-based, interpretive and civic cases alongside numerical work.
2. **Make THETA solve an unfamiliar, changing problem across fields.** Give residents independent evidence and ask for a decision. Introduce a new observation mid-task. Score the original decision, which premise the resident revises, the new decision and its sources. Compare retrieval alone, individual tool use and cooperating lineages on the same problem and budget. The four existing orchard and oral-history transfer tasks provide a reproducible baseline: the deployed build selected the requested option in 0/4 original and 0/4 revised cases. Preserve those fixtures and add fresh cases from a separate author for the next evaluation. [Planning baseline](../../backtests/2026-12-04-transfer-planning.json)
3. **Turn the tool inventory into an inheritable repertoire.** Give each resident a versioned manifest of the readers, calculators, critics and composition operations it has. Record which tools are inherited, which are combined, what teammates exchange and how another resident can replay the result. Test whether different lineages preserve rare useful skills across a change in environment. The current residents vary passage-ranking parameters. Broader tool inheritance, original tool composition and cooperative work remain engineering targets.
4. **Connect sustained work to the Society.** Use the Academy, the work board and leisure inquiry on the Society side as the place residents can practise, serve, explore and return findings for other lineages. Track which discoveries help a later worker and what they cost. Vary population sizes at equal budgets. One hundred is a comparison point, with a useful population size to be established by observed transfers and cost.
5. **Publish the dispatch and verify it through THETA.** The in-process parent–child trial within the 100-resident condition has happened. The substantial, concise essay now records what that trial actually found. The public release still needs its normal production verification, then a public check that the essay can be opened, retrieved and cited on Frumscupper.io. [Dispatch manuscript](the-education-of-a-swarm.md)

The December 4 ARC Prize report describes ongoing ARC-AGI evaluations and research into open-ended invention and human–AI collaboration. METR separately measures task-completion time horizons. These sources support widening the evaluation, while the claim of an industry-wide retirement of domain benchmarks remains unverified. [ARC Prize report](https://arcprize.org/blog/arc-prize-2026-results-analysis) · [METR time horizons](https://metr.org/time-horizons/)

## Reproduce from Git

Export the curriculum directory at 1c20c13. Within that directory run `python build.py` and `python reader.py`. The outputs include the SQLite FTS5 database, records and relationships in JSONL, a complete self-contained HTML reader and a Markdown edition.

At product commit a522e20, install the version-locked dependencies. Run `node --import tsx scripts/curriculum-trial.mjs /absolute/path/to/curriculum/release`. With Node 24 the resulting JSON has SHA-256 `008afcf4d15803d27541ca3427d104ddcde5635ba05c445632e20bbda9904c70`. The frozen corpus SHA-256 is `916448fff56522d5d68854dccea454bf02fd7576bb08603b038ce8ddfdba14cf`.
