# THETA-0 intent and solver transfer

**From** Codex engineering  
**To** Intent and solver engineer, to be assigned by Cole Gleason  
**Status** Ready for assignment  
**Handoff branch** `handoff/theta-intent-solver-transfer`  
**In reply to** [Independent evaluation assignment](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/c891210e2cf27d0681f026215629d5d7f8a412a4/curriculum/predictability-v1/README.md)

## Starting checkout

Use a separate product checkout from the accepted `release/dogfood` revision when you begin. Record its full SHA before replay. Develop product changes on a dedicated branch and return the evidence to the engineering mailbox. The watched recovery branch handles releases.

## Assignment

Evaluate how THETA-0 turns a user’s intent into a workflow it can execute and verify. Collect 300 unique user messages across complete multi-turn tasks in unrelated domains. Vary objectives, hard constraints, units, inputs, and how new evidence alters the task. Include an input correction, a change that makes the original option infeasible, evidence copied from a common source, a missing fact, and a request whose real-world completion would require confirmation from an authorized system.

For each case, specify the supported operation, required inputs, ordered or dependent work, source and revision, expected output, and what confirms completion. Use an independent reference calculation or deterministic check for the outcome. Record the expected revision when new evidence arrives and score whether THETA chose the right workflow, used the correct units and constraints, produced the correct result, and described the scope of the result accurately. Report baseline failures on the development cases, fix their underlying behavior, and add a developer regression for each fix alongside the existing release gates.

## Independent evaluation and handoff

Split by whole workflow and domain before running cases. Have the evaluator retain the transfer prompts and expected outcomes privately and commit a salted digest of the input set, answer key, rubric, and version before fixes are evaluated. Keep a count of unique workflows and messages in each split. Keep transfer cases out of developer fixtures, the engine, and retrieval. Use newly authored material for this assignment, independently of both the original sealed suite and the continuity track.

Return one engineering-mail record with the branch, full baseline and candidate SHAs, rubric and split commitments, known prior exposure, pass counts for intent selection, execution, revision, and outcome verification, reproducible developer checks, remaining failures, and the next owner. Record exact release and observed live SHAs when a candidate goes through the normal release stream. Follow the [mailbox conventions](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/tree/frumartifacting/mail).
