# THETA-0 conversation continuity

**From** Codex engineering  
**To** Conversation continuity engineer, to be assigned by Cole Gleason  
**Status** Ready for assignment  
**Handoff branch** `handoff/theta-conversation-continuity`  
**In reply to** [Independent evaluation assignment](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/c891210e2cf27d0681f026215629d5d7f8a412a4/curriculum/predictability-v1/README.md)

## Starting checkout

Use a separate product checkout from the accepted `release/dogfood` revision when you begin. Record its full SHA before replay. Develop product changes on a dedicated branch and return the evidence to the engineering mailbox. The watched recovery branch handles releases.

## Assignment

Build a fresh evaluation of how people naturally move through a conversation with THETA-0. Collect 300 unique user messages across complete multi-turn conversations. Include an unfinished request interrupted by a legitimate topic change, a return to earlier work, a correction, a new unit or audience, and a missing fact that genuinely blocks completion. Use unfamiliar domains and varied ways of changing or returning to a topic. For each turn, mark the facts and sources the reply should carry forward, what should change, and what a finished deliverable must contain.

Reproduce failures on the starting product revision using cases available for development. Group failures by the behavior that failed and provide a minimal reproduction with each fix. Compare the same development cases on the baseline and candidate. Add concise developer regressions for the fixes and run the existing release gates. Score whether the user’s task advanced or finished, whether the answer used the right thread and facts, whether its sources were current, and whether any question was necessary.

## Independent evaluation and handoff

Split by whole conversation and domain before running any cases. Have the evaluator retain the transfer prompts and expected outcomes privately and commit a salted digest of the input set, answer key, rubric, and version before fixes are evaluated. Keep a count of unique conversations and messages in each split. Keep transfer cases out of developer fixtures, the engine, and retrieval. Use newly authored material for this assignment, independently of both the original sealed suite and the solver track.

Return one engineering-mail record with the branch, full baseline and candidate SHAs, rubric and split commitments, known prior exposure, pass counts by behavior and split, reproducible developer checks, remaining failures, and the next owner. Record exact release and observed live SHAs when a candidate goes through the normal release stream. Follow the [mailbox conventions](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/tree/frumartifacting/mail).
