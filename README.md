<p align="center">
  <img src="assets/banner.svg" alt="Myology Evidence: grade the study, not the headline" width="100%">
</p>

<p align="center">
  <b>Evidence tiers and claim checks for pharmacology.</b><br>
  A library, a command line tool and an MCP server. Zero dependencies. Apache-2.0.
</p>

<p align="center">
  <a href="#try-it-with-nothing-to-install">Try it</a> ·
  <a href="#sixty-seconds">Sixty seconds</a> ·
  <a href="#the-tiers">The tiers</a> ·
  <a href="#check-a-claim">Check a claim</a> ·
  <a href="#use-it-from-claude-codex-or-cursor">MCP</a> ·
  <a href="https://myology.fyi">Myology</a>
</p>

---

A rat study and a randomised human trial both get cited as "research shows". This package keeps them apart.

It does two things, and only two:

1. **Grade a study.** Give it how a study was built (design, species, sample size, replication, how sure we are of the direction and the size) and it derives a tier. You never type the tier yourself, so a contradicting paper lowers the badge on its own.
2. **Check a claim.** Give it a compound and a sentence. It finds the effects named in the sentence and asks two public sources about each: the compound's FDA label, and PubMed. It returns what it found. It never returns "true".

## Try it with nothing to install

Myology runs this package as a hosted MCP server. Add it to any AI app that takes MCP connectors and ask it to grade a study or check a claim:

```
https://myology.fyi/mcp
```

- **Claude:** Settings > Connectors > Add custom connector, and paste the address.
- **Claude Code:** `claude mcp add --transport http myology https://myology.fyi/mcp`
- **ChatGPT:** add it as a custom connector in developer mode.

Then ask something like *"Is erythrocytosis a documented effect of testosterone?"* or *"Grade a 12-week crossover in 8 trained men."*

## Sixty seconds

```bash
npx myology-evidence grade '{"design":"rct","species":"human","n":26,"dir":3,"mag":2}'
```
```
▇ established  (score 0.95)
  randomised trial · in humans · n=26
  limit: one study, not yet replicated, capped at established
```

```bash
npx myology-evidence grade '{"design":"animal","species":"mouse","n":12,"dir":3,"mag":2}'
```
```
▃ claimed  (score 0.23)
  animal study · in mouse · n=12
```

Same direction, same confidence. One was done in people.

## The tiers

| tier | what it means | typical evidence |
|---|---|---|
| `verified` | measured in people, with a size, and repeated | replicated human RCT or meta-analysis |
| `established` | sure it happens, less sure how much | a single human RCT, controlled human study, decisive case report |
| `canon` | textbook, not freshly tested | narrative review, mechanistic reasoning at best |
| `claimed` | plausible, not shown in people | rodent or cell work, uncertain direction |
| `speculative` | thin | very small or very indirect |
| `disputed` | good sources disagree | anything marked `contested` |

The score is `design × species × replication × sample size`, then five caps that exist because a high score would mislead:

- **One study, not yet replicated**: capped at `established`. `verified` needs the finding repeated (`rep: "replicated"`) or pooled in a meta-analysis, so a single trial of two dozen people can't outrank a body of work.
- **Unsure of direction** (`dir ≤ 1`): capped at `claimed`.
- **Inference, no study** (`design: "mech"`): capped at `canon`.
- **No magnitude reported** (`mag: 0`): capped at `established`.
- **Sources disagree** (`rep: "contested"`): always `disputed`, applied last so the conflict is never hidden.

The full record is a [JSON Schema](schema/evidence-record.schema.json). Every field is optional. The one that matters most is `bounds`: the dose, duration and conditions a finding holds under. A result at 2 mg/kg in a rat soleus is not the same claim as one at 16 mg a day in a training human.

## Check a claim

```bash
npx myology-evidence check testosterone "can cause erythrocytosis, oedema and hepatitis"
```

| grade | meaning |
|---|---|
| ● `label` | in the compound's FDA label: boxed warning, warnings, adverse reactions, precautions or contraindications |
| ◐ `literature` | not in the label, but PubMed indexes work on this pairing. **Studied, not proven.** |
| ○ `none` | nothing found. Not a refutation, but worth a human look |
| · `unchecked` | PubMed does not know the compound by that name |

Effect names are expanded through MeSH, NLM's own vocabulary, before anything is matched. Without that step a checker gets the most dangerous kind of wrong: testosterone's label says *polycythemia*, not *erythrocytosis*, and *edema*, not *oedema*, so four true side effects out of five came back unsupported. A checker that flags true statements teaches people to ignore it.

Use it in code:

```js
const { grade, createChecker } = require('myology-evidence');

grade({ design: 'xover', species: 'human', n: 6, dir: 2, mag: 1 });
// { tier: 'established', score: 0.67, limits: [], summary: 'crossover · in humans · n=6' }

const checker = createChecker({ apiKey: process.env.NCBI_API_KEY });
await checker.checkClaim({ compound: 'clenbuterol', claim: 'linked to cardiac hypertrophy and tachycardia' });
```

An [NCBI API key](https://www.ncbi.nlm.nih.gov/account/settings/) is free and raises the PubMed limit from 3 to 10 requests a second.

## Use it from Claude, Codex or Cursor

The MCP server gives any agent two tools: `grade_evidence` and `check_claim`.

**Claude Code**, as a plugin:

```
/plugin marketplace add thorcraft73-source/myology-evidence
/plugin install myology-evidence@myology
```

or as a plain MCP server:

```bash
claude mcp add myology-evidence -- npx -y -p myology-evidence myology-evidence-mcp
```

**Codex** (`~/.codex/config.toml`):

```toml
[mcp_servers.myology-evidence]
command = "npx"
args = ["-y", "-p", "myology-evidence", "myology-evidence-mcp"]
```

**Cursor and others** (`mcp.json`):

```json
{ "mcpServers": { "myology-evidence": { "command": "npx", "args": ["-y", "-p", "myology-evidence", "myology-evidence-mcp"] } } }
```

The server tells the agent the same thing this README tells you: say *studied*, never *proven*.

## What this is not

Not medical advice, and not a verdict machine. A `label` grade means a manufacturer had to disclose it. A `literature` grade means someone looked. Neither tells you what will happen to you.

## Built for Myology

This is the grading core of **[Myology](https://myology.fyi)**, a map of how compounds act on the body where every link carries its evidence: 2,900+ sourced claims, each graded this way, across hundreds of compounds. Bloodwork reading, cycle planning and a protocol builder live there too.

This package is the part anyone should be able to run.

## Contributing

Small, real fixes are the best kind. A species that grades wrong, a British spelling that slips through, an effect name the extractor misses. See [CONTRIBUTING.md](CONTRIBUTING.md) and the issues marked **good first issue**.

## License

[Apache-2.0](LICENSE). PubMed and MeSH data come from the U.S. National Library of Medicine; label data from openFDA. Neither endorses this project.
