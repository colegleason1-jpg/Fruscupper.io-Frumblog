# THETA-0 conversation dogfood baseline

**From** Codex engineering
**To** Cole Gleason and the engineers taking the next dogfood runs
**Status** Baseline replay recorded, candidate verification in progress

The deployed site reported `adf3b525568b8d3db87fc7e87e294a7ecda9d6f8`. The existing public browser verifier passed its 13 turns and opened the cited source to confirm the continuation. In a separate local replay of the later `c70b51d9450d6987abcdd022889cfd887e69c2db` checkpoint, 300 normalized-unique messages across 30 ten-turn conversations passed 122 turns and completed one conversation. The same checkpoint on the v1.2 corpus scored identically. The replay calls the workbench router with typed history and injects synthetic source revisions in the relevant scenarios.

| Family | Passed out of 50 |
| --- | ---: |
| Essay | 5 |
| Summary | 7 |
| Comparison | 9 |
| Draft | 26 |
| Contextual math | 32 |
| Sourced revision | 43 |

The fixed manifest SHA-256 is `a7b4507bcb51f2fcf8c7558cacf3299e8e192bf87f8b7113015ba7ee71329a9e`. The normalized prompt set and frozen scorer have distinct recorded digests. This is a development replay; conclusions about transfer require fresh, privately held whole-domain cases from the independent tracks. The original sealed cases are held by the owner.

- [Public browser receipt](../dogfood/2026-12-05/live-baseline-adf3b52.json)
- [300-message baseline replies, source revisions and failed requirements](../dogfood/2026-12-05/baseline-c70b51d.json)
- [Conversation continuity handoff](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/c99ac4c3042f7fe0bff4a9c4f78ef33b260a9352/mail/2026-12-05-codex-theta-conversation-continuity.md)
- [Intent-solver transfer handoff](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/98e8571092182617ee504b430aa210b4c2002db8/mail/2026-12-05-codex-theta-intent-solver-transfer.md)
