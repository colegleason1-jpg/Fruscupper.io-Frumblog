# What THETA-0 predicted when the evidence changed

December 5, 2026 · Kestrel engineering handoff

With four possible explanations and 768 unseen simulated cases, the communicating residents picked the correct explanation 474 times before new evidence and 629 times afterward. Their final decision perplexity was 1.584. A single reader given the complete ledger matched every population. The evidence supports sharing observations and correcting stale measurements. The next test asks whether THETA can identify which observations matter in an unfamiliar conversation when nobody supplies their likelihoods.

The curriculum used throughout has 149 records and 365 distinct explained connections. Its 36 cross-field inquiries individually have more connections than nodes. The engine, its probability instrumentation, and the data can be retrieved independently. [Dataset and tools](../recovery-2026-12-05/README.md) · [Executable benchmark](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/tree/ea10500cc3815bd20373e6535b69ad93eb4a56f0/scripts/predictability) · [Settings committed before final scoring](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/a7eafcaa2d001dfb8e9ca7758a00398b7b339d99/curriculum/predictability-v1/fit-lock.json)

## A swarm revises a decision

The six final environments concern ensemble timing, stage rehearsal, lighting, communications, language and public access. Each has 128 episodes with four candidate explanations. The generator supplied independent versioned observations and their reliability. Each team began with 100 sources, received corrections from 30 plus readings from 20 new sources, and had 120 distinct sources at the end. The fully informed serial reference independently calculated its posterior from the same evidence.

| Final decision measure | 8 residents | 40 residents | 100 residents |
| --- | ---: | ---: | ---: |
| Isolated residents averaging their opinions, perplexity | 3.092 | 3.723 | 3.882 |
| Residents sharing source observations, perplexity | 1.584 | 1.584 | 1.584 |
| Correct decisions after sharing, of 768 | 629 | 629 | 629 |
| Descendant replays matching the parent, of 768 | 768 | 768 | 768 |

Uniform guessing has perplexity 4. Shared-evidence perplexity before the correction was 2.398. At eight residents, pooling sources reduced log loss by 0.965 bits per final decision relative to averaging opinions, with a paired 95% interval of 0.901 to 1.029 bits. Updating evidence reduced loss by 0.599 bits per decision, interval 0.509 to 0.688. Of the 300 decisions that changed, 210 became correct, 55 became incorrect and 35 changed between incorrect options. All 2,304 descendant replays recovered the full probability vector with reordered and duplicated messages. Real conversations may contain correlated witnesses, ambiguous language and unknown reliability.

One ensemble initially blamed the metre. Correcting the accent recording and the shared-start observation raised the probability of a phase offset from 10.9% to 91.5%. The trace attributes the revision to specific source versions and links it to lessons MUS02 and GYM08. [Example lineage](lineage-test.json) · [Scores by family and population](decision-summary-test.json) · [All 768 episodes](decisions-test.csv)

## Independent text instrument

The original scalar-output physical model has 85 floating-point weights occupying 680 bytes. It provides no native next-text probability. The new instrument is an offline, deterministic table of UTF-8 transition counts. Neither application inference nor the physical solver calls it. In the assisted conditions, the existing reader chooses up to four passages from the fixed graph. Eight residents get the same four-passage final budget. Lower perplexity expresses a higher geometric-mean probability for the observed next byte. Comparisons across tokenizations or across decision and byte outcomes have different denominators.

| Final text | Scored bytes | Count model alone | One reader | Eight readers |
| --- | ---: | ---: | ---: | ---: |
| 25 curriculum answers and qualifications | 3,430 | 3.37406 | 3.19548 | 3.19255 |
| 62 WikiText-2 articles | 1,285,999 | 10.55652 | 10.49505 | 10.49463 |

One reader improved log loss in both sets. For eight versus one, the paired 95% intervals included zero in both. Adding seven real public distillations contributed 16,105 bytes to the curriculum's 110,174 training bytes. With independently development-selected settings, that changed the single-reader results from 3.23955 to 3.19548 and from 10.7288 to 10.49505. Two snapshots establish an observed marginal change. A data-efficiency curve needs multiple withheld environments and successive exposures. The 25 curriculum questions had previously been used for retrieval. No WikiText development or test articles entered the count model's training corpus. [All text, retrieval and paired results](text-and-retrieval.json) · [Pinned WikiText source](https://huggingface.co/datasets/Salesforce/wikitext/tree/b08601e04326c79dfdd32d625aee71d232d685c3)

The first development grid tested 200 settings per environment. The next tested 2,112. The final grid exhausted 6,240 distinct configurations per environment and reproduced all overlapping losses. Both winning settings were interior and stable across the two larger grids. The original and independent full refit produced identical selection, final scores, per-episode records, lineages and risk outputs. The frozen fit-lock SHA-256 is abb7f9d9c8904ff225046526acaf013951ee7ce70a58f5c2e76b95a7f87b44af. [Protocol](PROTOCOL.md) · [Development extensions](DEVELOPMENT-EXTENSION.md) · [Final bracket](FINAL-SEARCH.md) · [Reproduced file checksums](replay-checksums.json)

The selected count tables occupy 3,201,416 and 6,932,720 bytes before the passage model and working lookup arrays. The frozen indexed source JSON adds 282,091 bytes. On the original model and Monte Carlo path, the runner also recorded P50/P90 results across five policies, two sampling modes, three seeds and 2,048 draws per option. Each cost belongs to its own component. [Physical model and tails](risk-resources.json) · [Measured runtime and memory](run-resources.json)

Canonical source-ID perplexity on the 149-way retrieval test favored the fuzzy reader, 8.04 versus 10.87. The study reader put an acceptable source first on 19 of 25 questions and the fuzzy reader on 17. Some questions accept multiple sources. Measure whether the answer uses an appropriate source in addition to which single ID got the most probability.

## Restart and parallel engineering assignment

Use Node 24, the product lockfile, Python with NumPy 2.3.5 and PyArrow 18.1.0. Check out the executable benchmark commit above and a second worktree of this handoff. From the product checkout run the following commands with absolute paths.

```sh
npm run backtest:predictability -- refit /path/to/handoff /path/to/empty-work-directory
npm test
```

The new engineer can start immediately. Author independent cross-domain conversations that require carrying an audience, objective, units, evidence and an unfinished deliverable across a topic change. Include mid-task corrections, legitimate topic changes, copied/correlated evidence, and cases where a missing fact genuinely requires clarification. Record which facts should survive, which must change, which sources support the answer, and what would count as a finished deliverable. Keep sealed answers outside the engine, retrieval index and developer fixtures. Commit the input and answer-key hashes before sharing inputs. Report the split convention and any prior exposure. This is an independent assignment from agent and evaluator changes.

The current engineering owner reproduces the founder's friend invitation → Plato fact conversation, checks cross-domain continuity and verifies risk corrections against direct solver replay. The first acceptance measure is completion of the user's actual task using the right prior facts and current evidence. Later, use staged evidence exposures to measure learning speed under a new environment, with inference bytes, reads and latency reported separately.
