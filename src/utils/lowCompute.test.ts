import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzePostMetrics,
  applyStateProposal,
  buildStateProposal,
  computeSimHash64,
  findRelatedPosts,
  hammingDistance64,
  StaleProposalError,
} from './lowCompute';
import { SEED_POSTS } from '../data/seedPosts';

test('SimHash64 produces identical hashes for identical text and low Hamming distance for similar text', () => {
  const a = computeSimHash64('Cloudflare Pages static edge deployment for frumscupper.io');
  const b = computeSimHash64('Cloudflare Pages static edge deployment for frumscupper.io');
  const c = computeSimHash64('Cloudflare Pages static deployment on frumscupper.io domain');
  const d = computeSimHash64('Quantum chromodynamics lattice gauge simulation parameters');

  assert.equal(hammingDistance64(a, b), 0);
  assert.ok(hammingDistance64(a, c) < hammingDistance64(a, d));
});

test('findRelatedPosts ranks related dispatches cleanly', () => {
  const related = findRelatedPosts(SEED_POSTS[0], SEED_POSTS, 2);
  assert.equal(related.length, 2);
  assert.ok(related[0].similarityPct >= related[1].similarityPct);
});

test('analyzePostMetrics computes readability grade, simhash hex, and keywords', () => {
  const metrics = analyzePostMetrics(SEED_POSTS[0]);
  assert.equal(metrics.simhashHex.length, 16);
  assert.ok(metrics.readabilityGrade >= 1);
  assert.ok(metrics.topKeywords.length > 0);
});

test('buildStateProposal and applyStateProposal enforce stale-state safety', () => {
  const current = { selectedCategory: 'All', searchQuery: '' };
  const proposal = buildStateProposal('filter Architecture', current);
  assert.ok(proposal !== null);
  assert.equal(proposal.changes[0].proposed, 'Architecture');

  const updated = applyStateProposal(current, proposal);
  assert.equal(updated.selectedCategory, 'Architecture');

  assert.throws(
    () => applyStateProposal({ selectedCategory: 'Distillation', searchQuery: '' }, proposal),
    StaleProposalError
  );
});
