# Contributing

Thanks for looking. The best contributions here are small and real.

## Good first contributions

- **A species that grades wrong.** If a model organism is missing from `SPECIES` in `src/grade.js`, it falls to the "not stated" default of 0.6, which is *above* the rat. Add it next to the closest match and say why in the pull request.
- **A spelling that slips through.** `usSpelling` in `src/check.js` turns British and clinical spellings into American ones. If one gets past it, add a test first, then the rule.
- **An effect the extractor misses.** Plain effect names with no clinical suffix live in `PLAIN_EFFECTS`. Only add words MeSH resolves, so they can be checked.
- **A false "none".** If a claim you know is documented comes back `none`, open an issue with the compound, the effect and where it is documented. These are the most valuable reports we get.

Look for issues labelled **good first issue**.

## How

```bash
git clone https://github.com/thorcraft73-source/myology-evidence
cd myology-evidence
npm test          # offline, no network needed
npm run live      # one real PubMed and openFDA check
```

There are no dependencies to install. Node 18 or later.

1. Open an issue first for anything bigger than a one-file fix, so nobody builds the same thing twice.
2. Add or change a test with every behaviour change.
3. Keep the voice of the results honest: the checker reports evidence, never verdicts. Wording like "proven", "confirmed" or "safe" will not be merged.

## The two rules the scoring keeps

- **A tier is derived, never asserted.** Nothing should let a caller type `verified`.
- **Caps only lower.** A cap or an override may restrain a grade and never raise it, and `contested` is applied last so disagreement always shows.

By contributing you agree your work is licensed under Apache-2.0, like the rest of the project.
