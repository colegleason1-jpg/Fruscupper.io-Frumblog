# THETA-0 prediction benchmark

The benchmark assesses passage identification, next-byte prediction and decisions under revised evidence. Each has its own outcome space. The product's existing 85-weight risk model and its P50/P90 simulation remain separately measurable. The next-byte observation model and the distributed evidence ledger are new in this benchmark. [Metric definition](https://huggingface.co/docs/transformers/perplexity) · [External text corpus](https://huggingface.co/datasets/Salesforce/wikitext)

Run Node 24 with this product's locked dependencies. The experiment was verified using NumPy 2.3.5 and PyArrow 18.1.0 on Python 3.12. Make a second checkout of this repository's `frumartifacting/mail` branch and use a writable working directory for downloads and intermediate results. Only the public, revision-pinned WikiText Parquet files are downloaded during an ordinary replay. The seven dispatches come from the handoff snapshot. A future snapshot uses a new file.

```sh
npm run backtest:predictability -- replay /absolute/path/to/handoff /absolute/path/to/run
npm run backtest:predictability -- refit /absolute/path/to/handoff /absolute/path/to/refit
```

The first command uses a previously reconstructed fit when its hash matches. With an empty working directory it rebuilds that fit from the public numeric specification. The second computes all 6,240 development candidates in each environment and requires the same fit lock before scoring. The development specifications, readable per-case results and checksums for reproducing the full grids are on the handoff branch in `curriculum/predictability-v1/`. Run `npm test` for product and evidence-ledger contracts. Each run also checks byte normalization, prefix causality and document-boundary isolation.

## Reading the receipts

- `fits/text-and-retrieval.json` contains losses, event counts, byte PPL, calibrated record-ID PPL, paired confidence intervals, eight-resident versus single retrieval, learned count-table sizes and per-document scores. The 149-way record score uses the first reference ID. The any-accepted ranking is reported separately.
- `results/decision-summary-test.json` contains decision PPL and initial/revised correctness by population and environment. `decision-test.jsonl` stores one row per episode. `lineage-test.json` identifies a particular revised decision, contributing observations, curriculum citations and the descendant replay.
- `results/risk-resources.json` gives the existing model's weight count and the risk-engine outputs for 2,048-draw scenarios at three seeds. Runtime and memory observations depend on hardware and are outside deterministic receipt hashes.
- `predictability-v1/PROTOCOL.md`, `DEVELOPMENT-EXTENSION.md`, `FINAL-SEARCH.md` and `fit-lock.json` preserve the chronology of model selection. The in-domain questions were previously used to exercise retrieval. The external text and constructed decision families answer different generalization questions.

The stored byte model consists of sparse context-transition counts. Each context has a stable integer ID based on the sorted transitions of the preceding order. Interpolation reserves probability for every possible byte. When enabled, a separate table is built from up to four documents retrieved using the prompt alone. Ranking a record, predicting the next byte and forecasting a four-way decision each require a distinct denominator.

In a decision episode the simulator samples a hidden explanation and noisy observations with supplied likelihoods. Residents receive only the observations and likelihood assumptions. The coordinator applies the latest version from each source. A differently ordered descendant replay, including duplicates, must reproduce the full probability vector. The serial reference independently multiplies the likelihoods from the same unique sources.
