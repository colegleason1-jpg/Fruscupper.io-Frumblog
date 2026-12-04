import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateReadingTime,
  filterPosts,
  parseFrontmatterMarkdown,
  parseInlineFormatting,
  renderMarkdownToBlocks,
  serializePostToMarkdown,
  slugifyTitle,
} from './markdown';
import type { BlogPost } from '../types/blog';

test('slugifyTitle normalizes titles cleanly', () => {
  assert.equal(slugifyTitle('Distilling Sparse Mixture Models!'), 'distilling-sparse-mixture-models');
  assert.equal(slugifyTitle('   '), 'untitled-dispatch');
});

test('estimateReadingTime computes at least 1 minute and scales with word count', () => {
  assert.equal(estimateReadingTime('short note'), 1);
  const longText = Array.from({ length: 450 }, () => 'token').join(' ');
  assert.equal(estimateReadingTime(longText), 3);
});

test('parseFrontmatterMarkdown extracts YAML frontmatter and body', () => {
  const raw = `---
title: "Zero-Cost Edge Inference"
date: "2026-12-01"
category: "Architecture"
summary: "Notes from shipping frumscupper.io."
---

## Overview

Running static distillation notes.`;

  const parsed = parseFrontmatterMarkdown(raw, '2026-01-01');
  assert.equal(parsed.title, 'Zero-Cost Edge Inference');
  assert.equal(parsed.date, '2026-12-01');
  assert.equal(parsed.category, 'Architecture');
  assert.equal(parsed.summary, 'Notes from shipping frumscupper.io.');
  assert.ok(parsed.body.startsWith('## Overview'));
});

test('parseFrontmatterMarkdown falls back to first H1 when frontmatter is absent', () => {
  const raw = `# Private HF Checkpoints\n\nSummarizing benchmark deltas without exposing private weights.`;
  const parsed = parseFrontmatterMarkdown(raw, '2026-12-01');
  assert.equal(parsed.title, 'Private HF Checkpoints');
  assert.equal(parsed.date, '2026-12-01');
  assert.equal(parsed.category, 'Distillation');
  assert.ok(parsed.summary.includes('Summarizing benchmark deltas'));
});

test('renderMarkdownToBlocks parses headings, code blocks, quotes, and lists', () => {
  const md = `## Section One

A paragraph with **bold** text.

> Key insight here.

- First item
- Second item

\`\`\`ts
const edge = true;
\`\`\``;

  const blocks = renderMarkdownToBlocks(md);
  assert.equal(blocks[0].type, 'h2');
  assert.equal(blocks[1].type, 'p');
  assert.equal(blocks[2].type, 'blockquote');
  assert.equal(blocks[3].type, 'ul');
  assert.equal(blocks[4].type, 'code');
  if (blocks[4].type === 'code') {
    assert.equal(blocks[4].language, 'ts');
    assert.equal(blocks[4].code, 'const edge = true;');
  }
  assert.deepEqual(renderMarkdownToBlocks('#### Rehearsal notes\n#choir meets on Thursdays.'), [
    { type: 'h3', text: 'Rehearsal notes' },
    { type: 'p', text: '#choir meets on Thursdays.' },
  ]);
});

test('parseInlineFormatting rejects unsafe javascript: links', () => {
  const tokens = parseInlineFormatting('Click [here](javascript:alert(1)) or [docs](https://frumscupper.com)');
  const linkTokens = tokens.filter((t) => t.type === 'link');
  assert.equal(linkTokens.length, 1);
  if (linkTokens[0].type === 'link') {
    assert.equal(linkTokens[0].href, 'https://frumscupper.com');
  }
});

test('serializePostToMarkdown round-trips cleanly', () => {
  const post: BlogPost = {
    id: '1',
    slug: 'test-post',
    title: 'Test Post',
    date: '2026-12-01',
    category: 'Release Notes',
    summary: 'Short summary',
    body: 'Hello **world**.',
  };
  const serialized = serializePostToMarkdown(post);
  const parsed = parseFrontmatterMarkdown(serialized);
  assert.equal(parsed.title, post.title);
  assert.equal(parsed.category, post.category);
  assert.equal(parsed.body, post.body);
});

test('filterPosts matches category and search query', () => {
  const posts: BlogPost[] = [
    {
      id: '1',
      slug: 'a',
      title: 'Distillation Pipeline',
      date: '2026-12-01',
      category: 'Distillation',
      summary: 'HF weights summary',
      body: 'Body text',
    },
    {
      id: '2',
      slug: 'b',
      title: 'Cloudflare Routing',
      date: '2026-11-28',
      category: 'Architecture',
      summary: 'DNS setup for .io',
      body: 'Zero cost edge hosting',
    },
  ];

  assert.equal(filterPosts(posts, 'All', '').length, 2);
  assert.equal(filterPosts(posts, 'Architecture', '').length, 1);
  assert.equal(filterPosts(posts, 'All', 'cloudflare').length, 1);
  assert.equal(filterPosts(posts, 'Distillation', 'cloudflare').length, 0);
});
