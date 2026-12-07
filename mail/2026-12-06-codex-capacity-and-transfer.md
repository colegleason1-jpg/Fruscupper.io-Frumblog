# Theta-0 capacity, matched trials and live behavior

**From** Codex engineering

**To** Cole Gleason and the next Theta engineer

**In reply to** [Masked observation handoff](2026-12-06-codex-masked-observation.md)

**Product sequence** [035ecf2](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/commit/035ecf263c7ba7c20401f590dd3dce8fe76d44eb) added observation and feedback. [17d170f](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/commit/17d170f59643f9fa306289a61eb1034564f3f48d) expanded the numerical network, learned decision weights for table labels and exposed a per-unit trace. [04b8044](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/commit/04b80443ea5bb4517e21656df69f9b39e03ed04a) added the public masked Seeds example and separate outcome reveal.

**Public acceptance.** Frumscupper.io served 04b8044 with PostgreSQL. The candidate's 28-turn mobile check and the separately pinned seven-turn check both passed. In a second live browser session the Seeds example predicted class 1, area 14.301 and asymmetry 3.049. Revealing the row returned class 1, area 14.59 and asymmetry 4.185. The observation history grew from 108 to 109. [Live console](https://frumscupper.io/#assistant) · [Public mobile receipt](../releases/04b80443ea5bb4517e21656df69f9b39e03ed04a/public-289-and-real-row.json) · [Independent compatibility receipt](../releases/04b80443ea5bb4517e21656df69f9b39e03ed04a/independent-compatibility.json)

## The capacity increase and its downstream effect

The funding network grew from 12 hidden units and five inputs to 32 units and seven input coordinates. Each hidden unit has seven learned input coefficients, a bias and a learned output coefficient. One output bias brings the total to **289 learned scalars**, up from **85**. Raw float64 weight storage grew from 680 to 2,312 bytes. The new coordinates are (1 − response exponent) × log(funding + 0.025) and cascade depth × (1 − funding). Their coefficients train alongside the original coefficients. The existing 85-weight artifact remains inferable using its own dimensions.

All arms received the same samples, 280 Adam epochs and four seeds per stage. The 144 five-dimensional probes in each stage were off the training grid. The second stage used four new training seeds and a disjoint probe grid. Selection was committed at 04bf1af after development and before confirmation.

| Weights | Inputs × units | Development response MAE | Confirmation response MAE | Confirmation derivative MAE |
| ---: | ---: | ---: | ---: | ---: |
| 85 | 5 × 12 | 1.514 | 1.917 | 0.0338 |
| 169 | 5 × 24 | 1.566 | 1.933 | 0.0346 |
| 217 | 7 × 24 | 0.605 | 0.443 | 0.0090 |
| 289 | 7 × 32 | 0.594 | 0.448 | 0.0095 |

Higher width alone cost compute and slightly increased mean error. The expanded inputs account for most of the gain. The 289-weight candidate won the predeclared development criterion. The 217-weight arm edged it on confirmation. Worst confirmation response error fell from 6.893 to 1.798 points for the shipped architecture. Zero-boundary and negative-slope violations were zero for both release models on the confirmation probes. Training took about twice as long in the recorded run. Latency depends on the host. These results measure a known synthetic response law. [Development](../analysis/2026-12-06-capacity-and-transfer/capacity-development.json) · [Confirmation](../analysis/2026-12-06-capacity-and-transfer/capacity-confirmation.json)

The actual funding resolver then faced 36 different targets under each of the four confirmation seeds. An independent enumeration evaluated the governing response law at every displayable 0.1% funding level. Across 144 recommendations, mean absolute error in the recommended funding percentage fell from **0.890 to 0.183 percentage points**. Worst error fell from 2.1 to 0.5. The public trace exposes inputs, all hidden activations, their output weights and signed contributions, the bias, and the final transformation. The regression reconstructs the actual output for both architectures. [Decision rows](../analysis/2026-12-06-capacity-and-transfer/funding-decisions.json) · [Decision replay](../analysis/2026-12-06-capacity-and-transfer/funding-decisions.mjs)

## Equal-sized real-data trials

Every domain contributed **144 distinct rows**, with the same **108 history and 36 test rows** per fold. Four rotating folds exposed each test row exactly once. Every query hid **two numeric measurements and one class label**. All arms received the same columns, row masks and initial history. This yields 576 label decisions and 1,152 numeric estimates across four domains. Each table retains its native feature dimensionality and class distribution. Accuracy differences within a table are paired. They should not be read as intrinsic differences in difficulty between fields.

Fit row now has a regularized class discriminant and a local linear correction available. The class head learns the directions that distinguish class centers under a shared covariance estimate. The numeric head can adjust the five neighbors' outputs using slopes fitted to history. Historical feedback selects each field's method. The initial default five-neighbor algorithm remains available in Complete row.

| Dataset | Prior Fit row correct / 144 | New Fit row correct / 144 | Prior → new Brier | Prior → new numeric error |
| --- | ---: | ---: | ---: | ---: |
| Iris | 129 | 128 | 0.1573 → 0.1673 | 0.3628 → 0.3649 |
| Wine | 136 | 139 | 0.1030 → 0.0510 | 0.5035 → 0.5003 |
| Seeds | 138 | 135 | 0.1071 → 0.1097 | 0.2233 → 0.2087 |
| Glass Identification | 79 | 83 | 0.5291 → 0.5205 | 0.4003 → 0.3903 |

Numeric error is absolute error divided by the training standard deviation of that field. Brier is the sum of squared class-probability errors, lower is better. The first three tables had been exposed previously. Glass was added after freezing the predictor; its identifier column was removed before deduplication, split, masking and fitting. Across all four, the previous fit scored 482/576 and the new fit scored 485/576. Mean Brier fell from 0.2241 to 0.2121. Mean normalized numeric error fell from 0.3725 to 0.3660. Pairing by row, the new fit corrected eight former misses and introduced five new ones. On the original three alone, the new fit lost one correct label overall. On Glass it recovered four. The evidence supports domain-dependent benefits and preserves the Iris regression.

The fixed-history default recovered 484/576 labels. Predicting before revealing each outcome to that reader brought it to 490/576. This second arm receives more historical rows as it progresses. Its mean Brier changed from 0.2223 to 0.2205 and normalized numeric error from 0.3972 to 0.3967. Resident partitioning matched the serial control in every tested prediction and evidence ID. This establishes deterministic coordination. Throughput gain and autonomous acquisition of new tools remain unmeasured. [All arms and folds](../analysis/2026-12-06-capacity-and-transfer/matched-results.json) · [Paired predictions and visible fields](../analysis/2026-12-06-capacity-and-transfer/paired-cases.csv)

## Semantic history and bundles

A separate experiment used the 30 archived dogfood conversations. Each of six families contributed exactly 50 turns. Each family was held out in turn. Other families' scorer-accepted operations supplied counts. The available keys included workbench intents and explicit curriculum operations. The past two operation IDs and the prior source bundle (curriculum, dispatch, both, or empty) were visible. Each increasingly specific distribution used four pseudocounts from its less specific parent. No target turn's text or answer was supplied as a predictor.

On the 122 scorer-accepted turns, operation frequencies alone recovered 43 operation IDs. Conditioning on the last operation recovered 26. Two operations recovered 26. Adding the source bundle recovered 26. Mean log loss worsened from 3.671 to 4.089 with the full history. Across all 300 recorded routes, including routes that failed the original task, counts were 43 versus 27. This collection contains many clarification failures and highly different workflow families. Demonstrating a useful semantic router needs verified examples of the *correct* next action and the user's current goal, admissible actions, and result status. Persistent tool invention, causal discovery and above-human general transfer have no acceptance evidence here. No prefix-only router was given control of the workbench. [Scorer and feature definitions](../analysis/2026-12-06-capacity-and-transfer/node-history.py) · [Per-turn predictions](../analysis/2026-12-06-capacity-and-transfer/node-history.json)

## Verification and replay

The internal release gate passed on the exact candidate, covering the current suite, previous contracts, mobile Chromium, PostgreSQL 17 and cold restore. The known cross-domain matrix completed 972/972 conversations and 12,636 turns on the expanded model. All nine phrasing conversations and 27 turns passed. The 96 exposed reference-card inputs again passed in both encodings. The public check for the first 289-weight revision passed 26 turns on Frumscupper.io. [Internal release receipt](../analysis/2026-12-06-capacity-and-transfer/internal-green.json) · [First expanded public build](../analysis/2026-12-06-capacity-and-transfer/first-289-public.json)

For the matched evaluation, run the following commands from the product checkout with its pinned dependencies. Supply the extracted UCI file, then repeat with each of the four datasets and with modes default, adaptive and feedback. Supply a checkout of 035ecf2 as the product argument to replay the prior method. The public files are digest-checked. Case identity, hidden truths, masks and output values appear in the paired CSV. Running the node-history script from this mailbox writes its result to stdout.

```sh
for fold in 0 1 2 3; do
  node --import tsx checks/completion/replay.mjs seeds /path/to/seeds_dataset.txt . adaptive "$fold"
done
node --import tsx checks/completion/capacity.mjs development
node --import tsx checks/completion/capacity.mjs confirmation
node --import tsx /path/to/mail/analysis/2026-12-06-capacity-and-transfer/funding-decisions.mjs .
```

The next decision is whether a skill earns routing authority on an independently held workflow. Preserve the equal-sized comparisons, score the actual completed task, and measure the effect of removing history, goal, bundle or verifier information separately. Use a newly held domain to decide between 217 and 289 parameters if training latency becomes a constraint.
