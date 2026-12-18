#!/usr/bin/env node
'use strict';
/*
 * myology-evidence grade '{"design":"rct","species":"human","n":26,"dir":3,"mag":2}'
 * myology-evidence check testosterone "raises haematocrit and can cause gynaecomastia"
 * myology-evidence check testosterone --effect erythrocytosis
 */
const { grade, createChecker } = require('../src');

const HELP = `myology-evidence: grade how strong a study is, and check a claim against PubMed and FDA labels.

Usage
  myology-evidence grade <record.json | JSON>     derive a tier from an evidence record
  myology-evidence check <compound> "<claim>"     find effects in a sentence and check each
  myology-evidence check <compound> --effect <e>  check one named effect (repeatable)

Options
  --json          print raw JSON
  --api-key <k>   NCBI API key (or NCBI_API_KEY), raises the rate limit
  -h, --help      this help
`;

const ICON = { label: '●', literature: '◐', none: '○', unchecked: '·' };
const TIER_ICON = { verified: '█', established: '▇', canon: '▅', disputed: '◆', claimed: '▃', speculative: '▁' };

function parseArgs(argv) {
  const out = { _: [], effects: [], json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '-h' || a === '--help') out.help = true;
    else if (a === '--effect') out.effects.push(argv[++i]);
    else if (a === '--api-key') out.apiKey = argv[++i];
    else out._.push(a);
  }
  return out;
}

function readRecord(arg) {
  const fs = require('fs');
  const text = arg && fs.existsSync(arg) ? fs.readFileSync(arg, 'utf8') : arg;
  try { return JSON.parse(text); } catch { throw new Error('Pass an evidence record as JSON or a path to a .json file'); }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const [cmd, ...rest] = args._;
  if (args.help || !cmd) { process.stdout.write(HELP); return; }

  if (cmd === 'grade') {
    const g = grade(readRecord(rest[0]));
    if (args.json) return console.log(JSON.stringify(g, null, 2));
    console.log(`${TIER_ICON[g.tier]} ${g.tier}  (score ${g.score})`);
    if (g.summary) console.log(`  ${g.summary}`);
    for (const l of g.limits) console.log(`  limit: ${l}`);
    return;
  }

  if (cmd === 'check') {
    const [compound, claim = ''] = rest;
    if (!compound) throw new Error('Name a compound, e.g. myology-evidence check testosterone "causes erythrocytosis"');
    const checker = createChecker({ apiKey: args.apiKey || process.env.NCBI_API_KEY });
    const r = await checker.checkClaim({ compound, claim, effects: args.effects });
    if (args.json) return console.log(JSON.stringify(r, null, 2));
    if (!r.effects.length) {
      console.log('No effect terms found. Name one with --effect, e.g. --effect hepatotoxicity');
      return;
    }
    console.log(`${compound}${r.context === 'population' ? '  (names who is at risk, not an effect)' : ''}`);
    for (const e of r.effects) {
      const detail = e.grade === 'label' ? `in the FDA label as "${e.matched}"`
        : e.grade === 'literature' ? `${e.papers} PubMed record${e.papers === 1 ? '' : 's'} study the pairing`
          : e.grade === 'none' ? 'nothing found (not a refutation)'
            : 'PubMed does not know this compound name';
      console.log(`  ${ICON[e.grade]} ${e.effect.padEnd(22)} ${e.grade.padEnd(11)} ${detail}`);
    }
    console.log('\n  Evidence, not a verdict: "literature" means studied, not proven.');
    return;
  }

  throw new Error(`Unknown command "${cmd}". Try --help.`);
}

main().catch((err) => { console.error(String(err.message || err)); process.exit(1); });
