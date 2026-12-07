# Partial observation evaluation

Compare the accepted workbench c95ce34907c9f3a97e9465d198aff0465c94fb0e with its candidate on two public UCI tables. Use Iris (bezdekIris.data) for development and Wine (wine.data) for transfer. Freeze the algorithm before scoring Wine. Each table supplies its own complete history. This tests transfer of the fitting procedure to a second table. Neither table is a privately administered exam.

Group identical complete observations by hashing the trimmed source line with SHA-256. Use a group once. Put groups with first digest byte below 64 in the test partition. Use the remainder as history. For each test row rank feature indices by SHA-256 of the row digest plus "/" plus the index. Hide the class and the last half (rounded down) of numeric coordinates. Supply only the visible coordinates, numeric column names, training examples and null masks to the workbench. Use opaque history IDs. Read the complete test row only in the scorer when computing the targets. The published split and deterministic masks allow exact replay.

Report class top-one accuracy and multiclass Brier loss (sum over classes), and mean absolute numeric error divided by each target's history standard deviation. Compare the history mean/class frequencies and a standardized Euclidean five-neighbour reader given all evidence. Use five neighbours and one history-frequency pseudovote for probability estimates. Compare serial and recursive evidence scans with equal data and settings, counting exact decision/evidence mismatches. Report failure cases even if aggregate errors decrease. Added geometry earns a claim only on metrics where it beats the simpler control. Run existing regression checks separately.

Iris, R. A. Fisher, UCI Machine Learning Repository, [doi:10.24432/C56C76](https://doi.org/10.24432/C56C76). Wine, S. Aeberhard and M. Forina, UCI Machine Learning Repository, [doi:10.24432/C5PC7J](https://doi.org/10.24432/C5PC7J). Both are available under CC BY 4.0. The replay reads the original UCI data files.

## Decision after the first transfer

The frozen adaptive version 0eaf0bd tied the five-neighbour control on Iris label accuracy and lost one label on Wine. Both tables favored the control for numeric MAE. Use the simpler reader by default and retain adaptive geometry as an explicit experiment. Replay both revisions on their original rows and apply the same split, class mask, numeric mask and scoring to one new table, Seeds (Charytanowicz et al., UCI, [doi:10.24432/S5H30K](https://doi.org/10.24432/S5H30K), CC BY 4.0). Freeze the new default before evaluating Seeds. Report all three tables even if the simpler choice loses on Seeds.

## Sequential feedback replay

With prediction code fixed at d4ff301, sort each table's masked test rows by their source digest. Compare the default workbench using the original history with a second workbench that receives the true outcome only after each prediction. The feedback arm starts with the same history, supplies the complete first packet once, then uses row-only queries and Observe row receipts. Verify every receipt against the answer key, including the expanded history size. Keep the original training scales for scoring throughout. The test rows and their static metrics are now known to the engineer. This is an engineering replay on public cases. A prospective independently held stream is a separate transfer test.

## Matched-size capacity trial

Sort distinct source lines by their SHA-256 digest and keep the first 144 in each table. Allocate contiguous groups of 36 to four test folds. Each group is tested once with the other 108 rows for history. Each test query hides two numeric coordinates (last two by the existing per-row mask ordering) and the class. Score all 432 rows, 864 measurements and every fold, including failures. Compare the prior candidate and updated Fit row using identical histories, the fixed five-neighbor reader, and the sequential Complete/Observe arm. Datasets and previous test outcomes are public and exposed. These are matched engineering replays. The remaining rows are unused.

Evaluate the funding PINN separately against its documented synthetic response law using a 5-dimensional low-discrepancy grid of 144 off-training points. Compare 12×5, 24×5, 24×7 and 32×7 networks at the same training budget of 280 epochs. The two extra inputs model the interaction of funding with response exponent and cascade depth. Use seeds 20261201–20261204 for development and freeze the choice before running seeds 20261205–20261208 on a second disjoint grid. Select by mean absolute response error, report slope error, worst error, parameter count and training time. Check monotonicity, boundary and model regressions before promotion.

With the predictor frozen at 17d170f, replay UCI Glass Identification (B. German, doi:10.24432/C5WW2P, CC BY 4.0) under the same 144/108/36 protocol. Strip the source identifier before deduplication, hashing and fitting. Compare against 035ecf2 and report all metrics.

The public Seeds example uses the first test row by digest in fold one and the same 108 historical rows. The separately loaded outcome is revealed on request.
