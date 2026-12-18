#!/usr/bin/env node
'use strict';
/*
 * An MCP server for Claude Code, Codex, Cursor or any MCP client.
 * Speaks JSON-RPC over stdio, one message per line. No dependencies.
 *
 *   claude mcp add myology-evidence -- npx -y myology-evidence-mcp
 */
const readline = require('readline');
const { grade, createChecker } = require('../src');
const { version } = require('../package.json');

const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
const schema = require('../schema/evidence-record.schema.json');
const checker = createChecker({ apiKey: process.env.NCBI_API_KEY, email: process.env.NCBI_EMAIL });

const TOOLS = [
  {
    name: 'grade_evidence',
    title: 'Grade an evidence record',
    description: 'Derive an evidence tier (verified, established, canon, claimed, speculative, or disputed) from how a study was built: design, species, sample size, replication, and confidence in direction and magnitude. Returns the tier, the score, the caps that applied, and a one-line summary of the study\'s limits.',
    inputSchema: { ...schema, $schema: undefined, $id: undefined, examples: undefined },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'check_claim',
    title: 'Check a claim against PubMed and FDA labels',
    description: 'Find the adverse-effect terms in a sentence about a compound and check each one: is it in the compound\'s FDA label, is the pairing studied in PubMed, or was nothing found? Returns evidence, not a verdict. Pass effects explicitly when the sentence uses plain words (e.g. "liver damage") rather than clinical ones.',
    inputSchema: {
      type: 'object',
      properties: {
        compound: { type: 'string', description: 'Generic name, e.g. "testosterone", "clenbuterol".' },
        claim: { type: 'string', description: 'The sentence to check.' },
        effects: { type: 'array', items: { type: 'string' }, description: 'Effect terms to check instead of extracting them.' },
      },
      required: ['compound'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
];

async function callTool(name, args = {}) {
  if (name === 'grade_evidence') return grade(args);
  if (name === 'check_claim') {
    if (!args.claim && !(args.effects && args.effects.length)) throw new Error('Give a claim, or a list of effects');
    return checker.checkClaim(args);
  }
  throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
}

function send(msg) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n'); }

async function handle(msg) {
  const { id, method, params = {} } = msg;
  const isRequest = id !== undefined && id !== null;
  try {
    switch (method) {
      case 'initialize': {
        const asked = params.protocolVersion;
        return send({ id, result: {
          protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'myology-evidence', title: 'Myology Evidence', version },
          instructions: 'Grades evidence and checks claims about compounds against PubMed and FDA labels. Results are evidence, not verdicts: say "studied" for literature, never "proven".',
        } });
      }
      case 'ping': return isRequest && send({ id, result: {} });
      case 'tools/list': return send({ id, result: { tools: TOOLS } });
      case 'tools/call': {
        try {
          const out = await callTool(params.name, params.arguments);
          return send({ id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out } });
        } catch (err) {
          if (err.code === -32602) throw err;
          return send({ id, result: { content: [{ type: 'text', text: String(err.message || err) }], isError: true } });
        }
      }
      default:
        if (method && method.startsWith('notifications/')) return undefined;
        if (isRequest) send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (isRequest) send({ id, error: { code: err.code || -32603, message: String(err.message || err) } });
  }
  return undefined;
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: 'Parse error' } }); }
  handle(msg);
});
