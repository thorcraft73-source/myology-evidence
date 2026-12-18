'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createChecker, effectTerms, usSpelling } = require('../src');

test('British spellings become American, mechanically', () => {
  assert.equal(usSpelling('oedema'), 'edema');
  assert.equal(usSpelling('gynaecomastia'), 'gynecomastia');
  assert.equal(usSpelling('haematocrit'), 'hematocrit');
});

test('effects are found by morphology, processes are left out', () => {
  const t = effectTerms('Raises erythrocytosis risk and hepatitis; mechanism unclear, metabolism hepatic.');
  assert.deepEqual(t.sort(), ['erythrocytosis', 'hepatitis']);
});

test('plain effect names without a clinical suffix are found too', () => {
  assert.deepEqual(effectTerms('erythrocytosis, oedema, hepatitis').sort(), ['erythrocytosis', 'hepatitis', 'oedema']);
});

/* A fake NCBI and openFDA, so the test needs no network. */
function fakeFetch() {
  const json = (o) => ({ status: 200, text: async () => JSON.stringify(o) });
  return async (url) => {
    const u = new URL(url);
    const term = u.searchParams.get('term') || '';
    if (u.pathname.endsWith('esearch.fcgi') && u.searchParams.get('db') === 'mesh') {
      return json({ esearchresult: { idlist: term === 'erythrocytosis' ? ['68011086'] : [] } });
    }
    if (u.pathname.endsWith('efetch.fcgi')) {
      return { status: 200, text: async () => '1: Polycythemia\n\nEntry Terms:\n  Erythrocytosis\n  Polycythemias\n\nTree Number(s): C15' };
    }
    if (u.pathname.endsWith('esearch.fcgi')) {
      const counts = { '"testosterone"': 90000, '"testosterone" AND "hepatitis"': 41 };
      return json({ esearchresult: { count: String(counts[term] || 0) } });
    }
    if (u.hostname === 'api.fda.gov') {
      return json({ results: [{ warnings: ['Increases in hematocrit and polycythemia may occur.'] }] });
    }
    return { status: 404, text: async () => '' };
  };
}

test('an effect in the label is graded label, through its MeSH heading', async () => {
  const c = createChecker({ fetch: fakeFetch() });
  const r = await c.checkEffect('testosterone', 'erythrocytosis');
  assert.equal(r.grade, 'label');
  assert.equal(r.matched, 'polycythemia');
});

test('studied but not labelled is literature, with a count', async () => {
  const c = createChecker({ fetch: fakeFetch() });
  const r = await c.checkEffect('testosterone', 'hepatitis');
  assert.equal(r.grade, 'literature');
  assert.equal(r.papers, 41);
});

test('an unknown compound is unchecked, not unsupported', async () => {
  const c = createChecker({ fetch: fakeFetch() });
  const r = await c.checkEffect('notarealcompound', 'hepatitis');
  assert.equal(r.grade, 'unchecked');
});

test('a claim is split into effects, strongest first, with the caveat', async () => {
  const c = createChecker({ fetch: fakeFetch() });
  const r = await c.checkClaim({ compound: 'testosterone', claim: 'Can cause hepatitis and erythrocytosis.' });
  assert.deepEqual(r.effects.map((e) => e.grade), ['label', 'literature']);
  assert.equal(r.strongest, 'label');
  assert.match(r.caveat, /not that the claim is correct/);
});

test('a sentence about who is at risk is marked as population', async () => {
  const c = createChecker({ fetch: fakeFetch() });
  const r = await c.checkClaim({ compound: 'testosterone', claim: 'Avoid in patients with polycythemia.' });
  assert.equal(r.context, 'population');
});
