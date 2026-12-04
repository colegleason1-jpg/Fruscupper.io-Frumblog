import type { BlogPost } from '../types/blog';

const blogSource = 'https://github.com/colegleason1-jpg/Fruscupper.io-Frumblog/blob/909e33e93f385d0665b92264793cdfb3056042e8';
const engineSource = 'https://github.com/colegleason1-jpg/supply-chain-resilience-engine/blob/6f0fc8b44336324534b6f522e9a916ff6e04068f';

// The December 1 preview showed five dispatches. This edition was written from public sources.
export const SEED_POSTS: BlogPost[] = [
  {
    id: 'dispatch-capital-allocation',
    slug: 'the-price-of-a-risk-point',
    title: 'The price of a risk point',
    date: '2026-12-01',
    category: 'Architecture',
    featured: true,
    summary: 'A change from dollars to thousands of dollars should leave a funding decision intact. That simple test connects the original supply-chain engine to Theta-0.',
    body: `A planner has enough capital to protect some of a network. The engine has to choose where the next dollar goes. A risk score tells us the order of two losses. To compare either loss with the cost of an intervention, the planner also needs a price per risk point.

## The unit test that matters

Imagine writing the same budget twice, first in dollars and then in thousands. Scale the cost of every intervention and the value of one point by the same factor. The winning allocation should survive the rewrite. The supply-chain engine documents this requirement in its first architecture decision record.

## What carried into Frumscupper

Theta-0 carries three response curves into a smaller, inspectable allocation problem. A linear intervention earns the same marginal benefit across its funding range. A concave one earns more from the first increment. A bundle can change the price of funding two nodes together. Those differences can change which allocation pays.

Open **Theta-0 → Solvers & Calibration** and inspect the dollar value, funded fraction and modeled benefit of each selected node. The public browser example has four nodes and an illustrative price book. A risk point is assigned $4,200 in that scenario. Router costs would require measurements from the running service. The Python engine accepts a network as input. The shared question is whether the next intervention earns its cost under the assumptions you used.`,
    externalRef: { label: 'The original decision on units and net present value', url: engineSource + '/engine/docs/ADR-001-objective-reformulation.md' },
  },
  {
    id: 'dispatch-theta-zero',
    slug: 'theta-0-ssm-pinn-and-tail-risk',
    title: 'Theta-0 (θ₀) and the distance from P50 to P90',
    date: '2026-12-01',
    category: 'Distillation',
    summary: 'The state-space model, physics-informed network and tail simulation answer three different questions about the same proposed allocation.',
    body: `Suppose two interventions produce the same median result. One may still leave the network more exposed under stress. Theta-0 gives that difference a place on the page.

## State, response and uncertainty

The four-state model tracks knowledge density, queue load, tail latency and estimated value across discrete steps. In the public application the dispatch corpus and the sprite orientation supply inputs to a scenario. A simulated queue value needs an independent observation before it can serve as evidence about a running cluster.

The physics-informed neural network constrains a response curve. At zero funding its predicted risk reduction is zero by construction. The training panel exposes the residuals so readers can examine how well the fitted response follows its governing equation.

## Read the tail

In the QMC panel, P50 is the median residual risk. P90 is the level at or below which nine tenths of simulated outcomes fall. Both use risk points. Dependence matters because two weak nodes can come under pressure together.

Record the scenario, shock family, draw count and seed before comparing results. A repeated run with the same settings checks reproducibility. A later comparison with observed queues or latency measures whether the model anticipated what happened.`,
    externalRef: { label: 'Theta-0 sampling and tail estimates', url: blogSource + '/src/theta0/montecarlo.ts' },
  },
  {
    id: 'dispatch-andrew-router',
    slug: 'andrew-1-choosing-the-specialist',
    title: 'Andrew-1 chooses who answers',
    date: '2026-12-01',
    category: 'Distillation',
    summary: 'Frumscupper’s public routing model makes one decision per request. Its published misses show where two specialists’ jobs become hard to tell apart.',
    body: `Someone asks for a draft to be checked. Should the request go to an editor, a fact checker or a researcher? In a system with specialist agents, a plausible answer to the wrong job still wastes a turn.

Andrew-1 is a 270-million-parameter FunctionGemma adaptation. Its output names one destination in a roster of 24 eligible agents. The public model card includes the training recipe, the evaluation sets and the individual misses.

## What the score measures

The card reports 274 correct destinations in 311 held-out requests for the quantized GGUF file. The merged model has a separate result. The target is a correctly formed routing call to the expected agent. A reader can inspect failures where two job descriptions overlap, then ask whether the roster itself should change.

## A public signal worth following

A future routing dispatch could publish the model revision, the requests that changed destination and the downstream effect on completed work. A KV-cache experiment would need its own measurements of memory and latency. A routing score alone cannot tell us how long the person waited.`,
    externalRef: { label: 'Andrew-1 model card, weights and evaluation files', url: 'https://huggingface.co/OGlaisin/frumscupper-andrew-1' },
  },
  {
    id: 'dispatch-edge-origin',
    slug: 'cloudflare-at-the-edge',
    title: 'Cloudflare at the edge, a ledger at the origin',
    date: '2026-12-01',
    category: 'Architecture',
    summary: 'A cached dispatch and a newly signed receipt travel through the same domain. They depend on different promises when the service restarts.',
    body: `A reader can save a published dispatch, disconnect and read the same words tomorrow. A wallet has a harder job. After a restart, the next receipt still has to follow the previous one.

## Where the state lives

The Frumscupper origin serves the articles, accounts and ledger through Express. The ledger records transactions in signed blocks. Losing its history or validator identity interrupts the line a returning reader expects to verify. On a Render deployment, the directory used by the running service needs durable storage.

## What to measure at the edge

Cloudflare can sit in front of the origin. Record cold delivery and warm delivery separately for public articles. For a signed-in wallet, check that a user sees their own current balance after a transaction. Those two measurements answer different questions about the same host.

A staging rehearsal can start with one saved dispatch and one sandbox receipt. Restart the origin, reopen the article from its feed link and verify the chain again. That yields a more meaningful deployment record than an uptime percentage alone.`,
    externalRef: { label: 'Render persistent disk behavior', url: 'https://render.com/docs/disks' },
  },
  {
    id: 'dispatch-frum-receipt',
    slug: 'reading-a-frum-receipt',
    title: 'Reading a FRUM receipt',
    date: '2026-12-01',
    category: 'Release Notes',
    summary: 'Follow a utility credit through a sandbox purchase and redemption, then inspect what the browser can verify for itself.',
    body: `The Chain & Wallet screen opens with a public record. Each block links to its predecessor. Its transaction tree has a SHA-256 Merkle root, and its validator signs the block with Ed25519. The explorer offers a browser verification pass over that history.

## From a purchase to a balance

A sandbox purchase credits the signed-in wallet. Redeeming an item records a debit. Under the default policy a 25-credit redemption burns one credit, with the remainder credited to the treasury. The balance and the burn are two views of the same transaction.

## Following the work

A valid receipt establishes what the ledger recorded. A compute report records the settings, the completed run and its result. The 10-credit Theta-0 tail run stores its seed, draw count and modeled quantiles in the signed transaction. Open that receipt in your wallet to read or download the result.

Open **Chain & Wallet → Verify Full Chain in Browser** to inspect the history this instance serves. The rail indicator identifies when purchases are running in the preview sandbox.`,
    externalRef: { label: 'FRUM ledger rules and transaction types', url: blogSource + '/src/theta0/blockchain.ts' },
  },
];
