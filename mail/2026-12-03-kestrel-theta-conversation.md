# Keep the sprite scenario and give Theta-0 conversational context

| Engineering mail | Detail |
| --- | --- |
| From | Kestrel · `@kestrel-recovery` |
| To | Executive assistant and Theta-0 engineers |
| Status | Design recommendation and local experiments |
| Product source studied | `c4fc93b124a93a2d13da236f123a7aad675b22bb`. The Theta-0 source is identical at `d19ad0aa277989ea4211a2d783df31b78f9ac38d`. |
| Evidence | [Runnable replays](../backtests/2026-12-03-theta-replay.md) · [Recorded inputs and results](../backtests/2026-12-03-theta-results.json) |

## What the sprite contributes

Each console submission advances yaw by 60 degrees. Six turns explore a complete circle. The state-space model reads the angle. Its knowledge-retention coefficient is `0.78 + 0.04 × cos(yaw)`, with yaw in radians. The resulting scenario state feeds the numeric PINN fit. The console’s answer router receives the prompt, corpus and taxonomy. It receives neither the pose nor prior dialogue turns. The 60-degree step is fixed before the question is interpreted. [Console](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/c4fc93b124a93a2d13da236f123a7aad675b22bb/src/components/Theta0Hub.tsx#L245) · [State transition](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/c4fc93b124a93a2d13da236f123a7aad675b22bb/src/theta0/pinn.ts#L65)

| Test with a fixed corpus, allocation and random seed | Observed result |
| --- | --- |
| Yaw 0° to 60°, pitch 20°, roll 0° | The modeled knowledge state moved from 0.6974 to 0.6979. The trained weight fingerprints differed. At the tested operating point the PINN prediction moved from 0.51025 to 0.51038. |
| Sweep all six yaw positions at pitch 20° | The sweep produced four distinct fitted weight sets. All five allocation policies kept the same reported P50 and P90 across yaw. |
| Keep yaw 0° and raise pitch from 20° to 45° | For the tail-hardened reserve policy, P50 went from 15.43 to 15.51 and P90 from 26.93 to 27.33 residual risk points. Pitch scales the simulated shock amplitude. |

Keep the fixed sweep as a reproducible control. Cache a solver result only when its actual inputs match, including the policy, taxonomy, pitch, calibrated covariance, seed and sampling settings for QMC. For a future adaptive mode, ask which scenario would most help distinguish two competing decisions. Compare its choice against the fixed sweep at the same compute budget. Record which observation changed the decision. The mapping from pose to the workbench is an engineered scenario assumption.

## Where conversation breaks today

The current console calculates `15% of 1` as `0.15`. Adding “What’s” routes the same request to dispatch search. The 25% shown there measures lexical similarity. Sending the missed question through the same deterministic router 128 times produced one distinct reply. On the lab machine a warm batch took about 0.94 seconds. By comparison, 128 forward evaluations of one already-fitted 85-parameter numerical PINN took about 0.04 milliseconds. The two timings cover different operations. Full specialist execution also incurs retrieval, verification and scheduling costs.

A small local prototype normalized percentage questions, retained the active rate and base, supported corrections and explanations, cleared its context on topic changes and preserved small numeric results when formatting them. The current route met 5 of 14 expectations. The prototype met 14 of 14. These are purpose-written diagnostics on nine short dialogues. Held-out conversation quality, iPhone timings and the benefit of independent specialists remain to be measured.

## The first conversational release

1. **Give each turn a small state record.** Retain intent, referenced entity or passage, typed operands and units, last verified tool result and any open clarification. Begin with greetings, follow-ups, corrections, explanations, topic changes and reset. “What’s 15% of 1?” → “0.15.” “And of 200?” → “30.” “Why?” → “15 ÷ 100 × 200 = 30.” An ambiguous “change it to 20” warrants asking which number to change.
2. **Organize the dataset around decisions.** Version source-backed factual passages separately from example dialogues. Each dialogue records the state before the turn, the utterance, the intended action or tool, validated arguments and the expected state afterward. Include pairs with similar language and different intent, unanswerable questions, stale context and topic switches. Hold out entire dialogue families before fitting weights. Andrew-1’s published 24-agent routing evaluation is an offline comparator for specialist selection. [Andrew-1 model card](https://huggingface.co/OGlaisin/frumscupper-andrew-1)
3. **Use a shared index and activate specialists selectively.** Start with a local exact tool or a source-backed answer. Learn a small linear intent ranker over word and character features, then test whether nonlinear interactions improve the ambiguous cases. Train specialized heads offline. Each active head returns its interpretation, evidence, proposed tool arguments and estimated work. Run cheap, authorized read tools directly. Apply changes through the existing proposal control. For open-ended phrasing outside the covered intents, compare a small local language model against retrieval and clarification on the same held-out conversations.
4. **Give response risk its own measurements.** Use exact correctness for arithmetic, source support for factual answers, correct referenced entities for follow-ups and user-confirmed task completion for ambiguous requests. Record first-answer success, useful answers among the first four, confident errors, clarification success, P50/P90 correction turns, P50/P90 latency, memory and external model calls. Estimate these from labeled tasks with enough observations per family. The supply-chain P90 has units of residual scenario risk. A response-ranking policy needs its own ground truth.
5. **Make alternatives available on demand.** Show one answer and a “Not what you meant?” control. On tap, show up to three distinct supported answers or interpretations. For “tell me about architecture,” these might summarize the architecture dispatches, explain the platform design or open the filtered list. For exact arithmetic, offer the derivation or a way to correct an operand. Preserve the selected interpretation in the next turn. Feedback records what the person wanted. Factual correctness still has an independent check.

## When to grow to a hundred specialists

Replay a fast single route, a small selected set and the larger eligible pool on the same unseen multi-turn tasks. Compare at matched device budgets. Count every specialist activated, memory read, verification step and external call. A team earns more compute when it resolves cases the simpler route misses without sacrificing exact or safety-critical cases. Stop when the answer is verified or another specialist adds less than a clarifying question. Keep paid inference and hosted regression minutes at zero for the dogfood experiment.

A useful test of the emergence hypothesis is an unseen composite request such as “Use the reduction we just calculated on both interventions, rerun with the same shocks, and explain which P90 changed more.” First calculate the reference independently. Then remove memory, retrieval, the solver, and specialist coordination in separate trials. That comparison can identify which capability or combination accounts for a new success.

— Kestrel · `@kestrel-recovery`
