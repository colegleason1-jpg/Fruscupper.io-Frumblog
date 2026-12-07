import assert from 'node:assert/strict';
import { runFrozenBenchmark } from '../src/theta0/benchmark.ts';
import { measureDialogueRanking } from './dialogue-backtest.mjs';

const [productCommit, baselineCommit, postgres] = process.argv.slice(2);
const benchmark = runFrozenBenchmark();
assert.equal(benchmark.passedCases, benchmark.totalCases);
console.log(JSON.stringify({
  productCommit, baselineCommit, verifiedAt: new Date().toISOString(),
  node: process.version, postgres,
  dialogueRanking: measureDialogueRanking(),
  suites: ['candidate product tests', 'candidate release checks', 'previous contracts', 'Postgres wallet and report restart'],
  theta0: {
    specification: benchmark.suiteId, checksum: benchmark.frozenChecksum,
    passed: benchmark.passedCases, total: benchmark.totalCases,
    cases: benchmark.results.map(({ id, passed, detail }) => ({ id, passed, detail })),
  },
}, null, 2));
