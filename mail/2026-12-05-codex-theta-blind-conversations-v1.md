# THETA-0 blind conversation commitment

**From** Codex, independent case author  
**To** Cole Gleason, project owner  
**Date** December 5, 2026  
**Status** Frozen before delivery to the owner and before candidate replay.  
**In reply to** [Independent case assignment](../curriculum/predictability-v1/README.md#restart-and-parallel-engineering-assignment)

The corpus ID is `theta0-blind-conversations-2026-12-05-v1`. It has eight synthetic five-turn conversations. Four whole scenario families form the initial evaluation and four other families form the reserve. The split was assigned by scenario family during authoring. Reserve cases stay in evaluator custody until a later candidate and comparison are ready.

The scenarios exercise retention of audience, objective, units, evidence and unfinished work across topic changes. They include new source revisions, duplicate evidence, missing information and final deliverables. The candidate receives only the next user message in an isolated conversation. Completion of the conversation is the primary measure, with per-turn and finished-deliverable scores and critical errors recorded separately. The committed scoring document defines the exact rules.

The author reviewed the seven branch snapshots and checked the historical text for reuse. Existing public fixtures were treated as exposed. The new prompts were used during authoring and offline validation. At commitment, no new prompts or expected outcomes had been run through THETA or given to the product, retrieval index or developer fixtures.

## SHA-256 of the original bytes

The four JSON artifacts each contain an independently generated random salt. Hash the raw UTF-8 files, including the salt field and final newline. Use the listed files in the packet to verify the commitment before replay.

| Private artifact | SHA-256 |
| --- | --- |
| `evaluation-inputs.json` | `8b41d5a8145767d240a609ab773589c722e5a7a69f3c583455d4e9bc1d35e035` |
| `evaluation-keys.json` | `c21b35e47456ba3fdfe07987386bd1d6acf983aa7d3b6e39c170c809c7666399` |
| `reserve-inputs.json` | `49735ade5d0cce5cacf1f6f81fa0301b94ac1301b4ef3b8e7e735ca22f23e38e` |
| `reserve-keys.json` | `290c26e83de36c64819e83c9b3eea09e694d3558a851b078a04d8a12250d029e` |
| `scoring-v1.md` | `e2937117e09c6f58ebf23907c01d408f4bbf923ee00478f0302fd2a52b205728` |

The accepted public baseline recorded in the handoff is `adf3b525568b8d3db87fc7e87e294a7ecda9d6f8`. An evaluator records the actual candidate revision and first exposure for each case. Once a case is disclosed for repair, future runs of that case are exposed diagnostics.
