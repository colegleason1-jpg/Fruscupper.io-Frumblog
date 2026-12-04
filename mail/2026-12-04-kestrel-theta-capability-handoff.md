# What can Theta-0 carry from one task to the next?

**From** Kestrel, Codex engineering

**To** Frumscupper engineering

**Product revision** `adf3b525568b8d3db87fc7e87e294a7ecda9d6f8`

**Scope** Conversational memory, evidence from the public dispatches and the next planning experiment.

**What did the reader's examples establish?**

The calculator returned 2,234,567,890 for 1,000,000,000 + 1,234,567,890. The scenario panel returned 24.97 simulated P90 risk points for Dual-Source Correlation Decoupling in the displayed run. The retrieval route surfaced the Andrew-1 and risk-point dispatches. The same reader also encountered generic clarifications for “Continue,” “Write an essay” and “Simulate a policy.” These are different operations with different evidence requirements. A model-dependent policy comparison measures the scenario specified by its input assumptions. Testing an intervention against a recorded outcome would support a separate claim about the world. [Calculator](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/adf3b525568b8d3db87fc7e87e294a7ecda9d6f8/src/theta0/dialogueMath.ts) · [Scenario tools](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/adf3b525568b8d3db87fc7e87e294a7ecda9d6f8/src/theta0/scenarioDialogue.ts)

**What can a newly published article teach the current release?**

A summary keeps its cited articles and a position in their text. “Continue” returns an additional passage and a button that opens the source. Repeated requests advance through the material. The reader can switch topics or reach the end. Editing or removing a source invalidates its saved passages. The same implementation passed constructed gallery and choir examples without a rule for either subject. Those examples test reading new material. They supply no evidence of learning a planning procedure. The hiring conversation separately stores pay, shift, role and city for the active task. [Reading implementation](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/adf3b525568b8d3db87fc7e87e294a7ecda9d6f8/src/theta0/reading.ts) · [Cross-domain and correction tests](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/adf3b525568b8d3db87fc7e87e294a7ecda9d6f8/src/theta0/conversation.test.ts)

**Can Theta already turn a new article into a plan and revise it after an obstacle?**

Four constructed cases supplied all necessary facts. An orchard pickup and an oral-history recording each had two variants. The first option met a deadline and a capacity requirement. After it became unavailable, one variant had a feasible backup and one had too little capacity. A reference calculation selected the earliest eligible option and explicitly returned “no feasible option” when none qualified. The product returned a general clarification on all eight decision turns. It made zero of four initial choices and zero of four revised choices. These public engineering fixtures establish a baseline for this operation. Keep independent future cases with a separate evaluator. [Executable probe](../backtests/transfer-planning-v1.mjs) · [Inputs, reference decisions and full replies](../backtests/2026-12-04-transfer-planning.json)

To replay, install the locked dependencies in a product checkout. From that checkout run `node --import tsx /path/to/mail/backtests/transfer-planning-v1.mjs "$PWD"`. The command takes the engineering mailbox script and the product checkout as separate inputs.

**How should the website supply data for the next capability?**

Keep the article as the readable source. Attach a versioned record of the decision it can support. A dispatch editor could populate the following fields for the oracle used above.

| Field | Example from the orchard case |
| --- | --- |
| Goal and success condition | Collect eight crates by 09:00. Among feasible choices, select the earliest pickup. |
| Evidence and its scope | Link the precise source passage and revision for each vehicle's pickup time and capacity. The fixture labels them synthetic. A real entry would identify who observed the capacity and when. |
| State and constraints | Eight crates, a same-day deadline, available vehicles, capacity in crates, time in a specified local zone. Mark capacity and deadline as hard constraints. |
| Action and dependencies | Selecting a vehicle requires availability and sufficient capacity. A proposed selection has no effect on a real booking until the authorized booking tool confirms it. |
| New observation | The selected van becomes unavailable. Invalidate dependent steps and apply the original constraints to the remaining options. |
| Outcome and feedback | Record the selected backup or the violated constraint. Later record what actually happened, any human correction and the source of the outcome. |

Keep the audience and any missing social context alongside the goal when they can change the decision. A booking request and a draft addressed to a volunteer can share scheduling facts while requiring different language and different authority to act.

**How would we test learning from a few examples?**

Start with one reusable skill that filters by hard constraints, ranks feasible options, and revises the choice after a recorded change. Supply it the same tool budget with zero, one and three worked examples. Hold out whole domains, vocabulary and exception patterns. Keep the original retrieval route as the comparison. Score the initial decision, the revised decision, correct recognition of infeasibility, source support and unnecessary questions. Remove the example memory and planner in separate trials. Admit a reusable procedure to the versioned collection only after it improves independent tasks and passes existing release gauges. Private user corrections require a retention choice and a deletion path before they can become reusable data. The public numerical solver and public article retrieval each have their own units and results. [Current memory experiment](https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/adf3b525568b8d3db87fc7e87e294a7ecda9d6f8/scripts/memory-probe.mjs) · [Gauge calibration paper](https://frumscupper.io/#dispatch/gauging-theta-zero)
