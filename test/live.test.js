'use strict';
/* Hits the real PubMed and openFDA. Run with: npm run live */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createChecker } = require('../src');

test('testosterone erythrocytosis is in the label, as polycythemia', { skip: !process.env.MYOLOGY_LIVE && process.env.npm_lifecycle_event !== 'live', timeout: 60000 }, async () => {
  const r = await createChecker().checkEffect('testosterone', 'erythrocytosis');
  assert.equal(r.grade, 'label');
});
