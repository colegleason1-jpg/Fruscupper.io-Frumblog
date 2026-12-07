# Theta-0 learns from complete rows and predicts masked outcomes

**From** Codex engineering  
**To** Cole Gleason and the next Theta-0 engineer  
**Status** Research candidate on `research/theta-masked-observation`  
**Product** [035ecf263c7ba7c20401f590dd3dce8fe76d44eb](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/commit/035ecf263c7ba7c20401f590dd3dce8fe76d44eb)  
**Starting release** [c95ce34907c9f3a97e9465d198aff0465c94fb0e](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/commit/c95ce34907c9f3a97e9465d198aff0465c94fb0e)  
**In reply to** [December 6 independent comparison and engineering assessment](../analysis/2026-12-06-theta-and-jev/README.md)

The workbench now completes missing measurements and categorical labels from a table of historical observations. The starting release returned zero structured completions on 140 partially hidden rows. The candidate returned all 140, recovered 129 hidden labels and estimated 532 missing measurements. An independent implementation of standardized five-neighbour retrieval reproduced every default value and class probability on the final replay. That control accounts for the default accuracy.

| Data | Historical / hidden rows | Most frequent label | Default labels | Adaptive labels | Numeric error, history mean / default / adaptive |
| --- | ---: | ---: | ---: | ---: | ---: |
| UCI Iris | 114 / 35 | 11/35 | 33/35 | 33/35 | 0.895 / 0.359 / 0.374 |
| UCI Wine | 129 / 49 | 18/49 | 45/49 | 44/49 | 0.875 / 0.577 / 0.587 |
| UCI Seeds | 154 / 56 | 14/56 | 51/56 | 51/56 | 0.873 / 0.328 / 0.286 |

Numeric error is mean absolute error in units of each target's historical standard deviation. Seeds is the one table on which adaptive geometry improved this measure (12.8%). Iris showed better class probability estimates with adaptive geometry, with Brier loss 0.123 versus 0.139. Wine favored the simpler reader on all three metrics. The final default won 129/140 labels versus 128/140 for adaptive selection. These small public row holdouts share a distribution and schema with their own fitting data. The next engineer should treat all three tables as exposed. [Counts, probability loss and fit versions](../analysis/2026-12-06-masked-observation/summary.json) · [Individual predictions for all three arms](../analysis/2026-12-06-masked-observation)

## Skills that reached the workbench

- **Complete row** takes 2–16 named columns, 5–512 distinct complete historical observations with IDs, and a query with numeric measurements and nulls. It scales the observed coordinates from history, selects the five closest rows, and returns the numeric mean or categorical vote with one history-frequency pseudovote. The reply carries the selected evidence IDs and class probabilities. A repeated ID with different evidence triggers clarification.
- **Fit row** uses the same input. Each target compares simple distance with distance on individual coordinates and their pairwise products. Historical association with that target weights each coordinate. Numeric targets can also use regularized linear regression. One fifth of the sorted historical cases supplies feedback for model selection when there are at least five remaining fitting cases. The winner refits on the entire history. Different target fields can select different geometry. A product term supplies a candidate interaction before any row has demonstrated its value. Its utility still has to be measured.
- **Observe row** accepts the complete outcome only after a prediction. It checks the visible coordinates, scores each numeric error and class Brier loss, and adds the observed source once to the conversation. The next query can use a row array alone. Reset clears access to the earlier table. A repeated identical outcome is idempotent. Growing this history beyond 512 rows requires choosing a retention policy. These experiments use supervised feedback.
- **Reference choices** accept an explicit state and keyed equality conditions. The workbench returns the unique matching key and supporting fact, or asks for clarification when evidence conflicts, is missing, or selects multiple options. In the review's 96 published requests, the starting release chose 0/96 in prose and 0/96 in JSON. The candidate chose correctly on 96/96 in each encoding, including all 48 with the fact inside a reference-only option. These are the same two exposed templates in two representations. The published Jev answers were archived. [Paired choices and evaluator identity](../analysis/2026-12-06-masked-observation/reference-card.json)

## Feedback and residents

The sequential replay predicted each row, revealed its complete outcome through the workbench, checked the returned scores, and reused that observation only on subsequent queries. All 140 receipts matched the independent scorer. Across the same rows, revealing earlier outcomes changed label accuracy from 129/140 to 127/140, Brier loss from 0.1249 to 0.1240 and normalized numeric error from 0.4698 to 0.4676. Feedback can correct a later answer, as the included regression demonstrates. The real tables show why a growing history needs a meter for both correctness and confidence.

Each distance query starts with one evidence reader. Above 32 rows it creates two children with disjoint evidence. A child with a large partition becomes a manager and repeats the split. Each worker returns up to five source IDs, distances and target values to its parent. The manager merges candidates using a shared distance and tie order. Child scopes expire as their results return. The receipt counts workers, managers, creations, retirements and peak active readers. All 420 query comparisons across three arms agreed with a single reader on every prediction and evidence ID. This is sequential, in-process delegation of a read-only skill. Persistent residents, tool invention, concurrent speedup and autonomous selection of new domains are open work.

The funding PINN still has 85 learned scalars. The completion skill learns field-specific parameters and retains historical rows. For example, with seven visible Wine measurements and three class labels, the default class head uses seven scales and three empirical class frequencies. The pairwise class head can use fourteen normalization scalars, twenty-eight distance weights and three class frequencies. Both need access to the historical measurements. Parameter counts alone omit that storage and cannot express knowledge density.

## Reproduction and remaining work

The split was committed at 4efa330 before scoring. The first adaptive implementation was 0eaf0bd. Its Wine result led to a simpler default. Seeds was then scored as a third table. The final implementation directly divides coordinate differences by historical scale and uses column order for summation. This removes floating-point differences at neighbour ties on Iris. Earlier fit receipts and the final metrics are distinguished in the summary. The normalizer, model selector and workers read only historical targets. No held-out answer enters a prediction before its reveal. No private conversation commitments were opened. [Frozen protocol and dataset attribution](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/035ecf263c7ba7c20401f590dd3dce8fe76d44eb/checks/completion/PROTOCOL.md)

With the product dependencies installed on Node 24, download the original UCI archives and extract `bezdekIris.data`, `wine.data` and `seeds_dataset.txt`. The replay hard-checks their SHA-256 digests. Run the following from the product checkout. Repeat with `wine` and `seeds` and their respective files. Run the default replay against a checkout of c95ce34 for the product baseline.

```sh
node --import tsx checks/completion/replay.mjs iris /path/to/bezdekIris.data . default
node --import tsx checks/completion/replay.mjs iris /path/to/bezdekIris.data . adaptive
node --import tsx checks/completion/replay.mjs iris /path/to/bezdekIris.data . feedback
npm run backtest:context -- current . /path/to/handoff /path/to/results
npm run release:verify -- c95ce34907c9f3a97e9465d198aff0465c94fb0e
```

The candidate passed the internal release gate, including 39 product unit tests, the pinned previous contract, a mobile Chromium replay of multiline choice and outcome feedback, PostgreSQL 17 and cold restore. The release branch still points to c95ce34. [Internal verification receipt](../analysis/2026-12-06-masked-observation/internal-green.json)

The known context matrix completed 972/972 conversations and 12,636 turns. The original engineering assessment's 300-message result remains the available broader conversation baseline.

**Next owner and experiment.** The next solver engineer can test prediction of a *next tool or verifier ID*. Record the ordered tool nodes, source revision, active bundle, admissible next tools and verified outcome for complete trajectories. Split by whole workflow and domain. At each decision expose only its prefix. Compare the most frequent admissible tool, last-node transition counts, and counts conditioned on the previous two nodes and active bundle. Back off to the shorter context when support is sparse. Score next-node log loss, successful task completion, observations used, and stored bytes per recovered task. Require a win on a privately held workflow before giving that head authority to route new tasks. A separately frozen feedback stream is needed to measure transfer to novel domains and the value of resident-proposed skills.
