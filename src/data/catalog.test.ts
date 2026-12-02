import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SpriteRenderer } from '../components/SpriteRenderer';
import { SEED_POSTS } from './seedPosts';
import { SITE_SPRITES } from './sprites';

test('the launch edition has five distinct feed links and a single lead dispatch', () => {
  assert.equal(SEED_POSTS.length, 5);
  assert.equal(new Set(SEED_POSTS.map((post) => post.slug)).size, 5);
  assert.equal(new Set(SEED_POSTS.map((post) => post.id)).size, 5);
  assert.equal(SEED_POSTS.filter((post) => post.featured).length, 1);
  for (const post of SEED_POSTS) assert.equal(new URL(post.externalRef!.url).protocol, 'https:');
});

test('the fifteen catalog entries draw distinct glyphs and the five turntables each render twelve poses', () => {
  const draw = (kind: (typeof SITE_SPRITES)[number]['kind'], angleDeg: number) =>
    renderToStaticMarkup(createElement(SpriteRenderer, { kind, angleDeg, pitchDeg: 20, rollDeg: 0 }));
  assert.equal(SITE_SPRITES.length, 15);
  assert.equal(new Set(SITE_SPRITES.map((sprite) => sprite.id)).size, 15);
  assert.equal(new Set(SITE_SPRITES.map((sprite) => draw(sprite.kind, 0))).size, 15);
  const turntables = SITE_SPRITES.filter((sprite) => sprite.has360StillShots);
  assert.equal(turntables.length, 5);
  for (const sprite of turntables) {
    assert.deepEqual(sprite.stillAngles, Array.from({ length: 12 }, (_, i) => i * 30));
    assert.equal(new Set(sprite.stillAngles.map((angle) => draw(sprite.kind, angle))).size, 12);
  }
});
