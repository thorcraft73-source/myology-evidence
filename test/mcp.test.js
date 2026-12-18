'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const path = require('path');

function session() {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'mcp', 'server.js')]);
  const waiting = new Map();
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
    }
  });
  let next = 1;
  const request = (method, params) => new Promise((resolve) => {
    const id = next++;
    waiting.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  return { request, close: () => child.kill() };
}

test('the MCP server starts, lists its tools and grades a record', async () => {
  const s = session();
  try {
    const init = await s.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.equal(init.result.serverInfo.name, 'myology-evidence');
    const list = await s.request('tools/list', {});
    assert.deepEqual(list.result.tools.map((t) => t.name), ['grade_evidence', 'check_claim']);
    const call = await s.request('tools/call', { name: 'grade_evidence', arguments: { design: 'animal', species: 'rat', dir: 3 } });
    assert.equal(call.result.structuredContent.tier, 'claimed');
    const bad = await s.request('tools/call', { name: 'nope', arguments: {} });
    assert.ok(bad.error);
  } finally {
    s.close();
  }
});
