'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { grade, lower } = require('../src');

test('a human RCT with a measured effect is verified', () => {
  const g = grade({ design: 'rct', species: 'human', n: 26, dir: 3, mag: 2, rep: 'single', pmid: '33357007' });
  assert.equal(g.tier, 'verified');
  assert.equal(g.score, 0.95);
  assert.match(g.summary, /randomised trial · in humans · n=26/);
});

test('rodent-only work draws as claimed, however careful', () => {
  assert.equal(grade({ design: 'animal', species: 'mouse', n: 12, dir: 3, mag: 2 }).tier, 'claimed');
});

test('uncertain direction caps at claimed', () => {
  const g = grade({ design: 'meta', species: 'human', dir: 1 });
  assert.equal(g.tier, 'claimed');
  assert.equal(g.limits.length, 1);
});

test('a mechanistic inference never rises above canon', () => {
  assert.ok(['canon', 'claimed', 'speculative'].includes(grade({ design: 'mech', species: 'human', dir: 3 }).tier));
});

test('no magnitude caps a perfect trial at established', () => {
  assert.equal(grade({ design: 'rct', species: 'human', n: 300, dir: 3, mag: 0 }).tier, 'established');
});

test('contested always shows, even over a strong trial', () => {
  assert.equal(grade({ design: 'meta', species: 'human', n: 1000, dir: 3, mag: 3, rep: 'contested' }).tier, 'disputed');
});

test('a decisive human case report escapes the small-n penalty', () => {
  assert.equal(grade({ design: 'case', species: 'human', n: 1, dir: 3, mag: 2 }).tier, 'established');
});

test('six men in a crossover lose ground to sample size', () => {
  const small = grade({ design: 'xover', species: 'human', n: 6, dir: 3, mag: 2 });
  const large = grade({ design: 'xover', species: 'human', n: 60, dir: 3, mag: 2 });
  assert.ok(small.score < large.score);
});

test('an override may lower a tier but never raise it', () => {
  assert.equal(lower('verified', 'claimed'), 'claimed');
  assert.equal(lower('claimed', 'verified'), 'claimed');
});

test('no record, no grade', () => {
  assert.equal(grade(null), null);
});
