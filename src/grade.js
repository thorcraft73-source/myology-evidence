'use strict';
/*
 * Grade an evidence record.
 *
 * A tier is derived from how the study was built, never asserted by hand.
 * Adding a contradicting study lowers the badge by itself; nobody has to
 * remember to do it. This is the same scoring Myology runs on its graph.
 *
 *   score = design x species x replication x sample size (x case-report boost)
 *
 * Then capped, in this order:
 *   one study, unreplicated  caps at "established" (verified needs replication or a meta-analysis)
 *   dir <= 1            caps at "claimed"     (unsure of direction)
 *   design "mech"       caps at "canon"       (inference, no study)
 *   mag  === 0          caps at "established" (sure it happens, not how much)
 *   rep  "contested"    forces "disputed"     (applied last, always visible)
 */

/** Tiers from weakest to strongest. */
const TIERS = Object.freeze(['speculative', 'claimed', 'disputed', 'canon', 'established', 'verified']);

/** How much a study design can carry on its own. These only have to order designs sensibly. */
const DESIGN = Object.freeze({
  meta: 1.0,     // systematic review or meta-analysis
  rct: 0.95,     // randomised controlled trial
  xover: 0.8,    // crossover or within-subject
  ctrl: 0.72,    // controlled, not randomised
  obs: 0.55,     // observational or cohort
  case: 0.35,    // case report; can still be decisive, see caseBoost
  animal: 0.45,
  invitro: 0.3,
  review: 0.6,   // narrative review: inherits, does not establish
  mech: 0.25,    // mechanistic inference, no study
});

/*
 * How often a finding in this species has failed to transfer to people.
 * Not a ranking by zoological distance. An unlisted species falls to 0.6,
 * the default for "not stated", so every species used in practice is listed
 * rather than left to flatter itself above the rat.
 */
const SPECIES = Object.freeze({
  human: 1.0, primate: 0.8, dog: 0.62, sheep: 0.6, lamb: 0.6,
  rat: 0.55, mouse: 0.55, rabbit: 0.55, rodent: 0.55, horse: 0.55,
  bovine: 0.55, calf: 0.55, porcine: 0.55, pig: 0.55,
  chick: 0.45, zebrafish: 0.45, fish: 0.45,
  cell: 0.4,
});

const REPLICATION = Object.freeze({ replicated: 1.15, single: 1.0, contested: 0.55 });

const DESIGN_LABEL = Object.freeze({
  meta: 'meta-analysis', rct: 'randomised trial', xover: 'crossover',
  ctrl: 'controlled study', obs: 'observational', case: 'case report',
  animal: 'animal study', invitro: 'in vitro', review: 'review', mech: 'mechanistic inference',
});

function sampleWeight(n) {
  if (n === undefined || n === null) return 1.0; // unknown n does not penalise
  if (n >= 200) return 1.12;
  if (n >= 60) return 1.06;
  if (n >= 20) return 1.0;
  if (n >= 10) return 0.92;
  if (n >= 6) return 0.84;
  return 0.74;
}

/*
 * A single human case report can settle direction when the case IS the
 * experiment: a germline null with the phenotype in front of you.
 */
function caseBoost(ev) {
  return ev.design === 'case' && ev.species === 'human' && ev.dir >= 3 ? 1.9 : 1.0;
}

/** Raw score before caps, or null when there is no record. */
function score(ev) {
  if (!ev) return null;
  const d = DESIGN[ev.design] ?? 0.5;
  const s = SPECIES[ev.species] ?? 0.6;
  const r = REPLICATION[ev.rep] ?? 1.0;
  // n=1 is the design of a case report, and the design weight already prices it.
  const nw = ev.design === 'case' ? 1.0 : sampleWeight(ev.n);
  return d * s * r * nw * caseBoost(ev);
}

const rank = (tier) => TIERS.indexOf(tier);
const capAt = (tier, ceiling) => (rank(tier) > rank(ceiling) ? ceiling : tier);

/**
 * Grade one evidence record.
 * @param {object} ev  an evidence record (see schema/evidence-record.schema.json)
 * @returns {{tier: string, score: number, limits: string[], summary: string} | null}
 */
function grade(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const raw = score(ev);
  let tier;
  if (raw >= 0.78) tier = 'verified';
  else if (raw >= 0.52) tier = 'established';
  else if (raw >= 0.34) tier = 'canon';
  else if (raw >= 0.2) tier = 'claimed';
  else tier = 'speculative';

  const limits = [];
  // One trial of two dozen people is not the last word, however well it was
  // run. "verified" needs the finding repeated, or pooled in a meta-analysis.
  if (tier === 'verified' && ev.design !== 'meta' && ev.rep !== 'replicated') {
    tier = 'established';
    limits.push('one study, not yet replicated, capped at established');
  }
  if (ev.dir !== undefined && ev.dir <= 1 && rank(tier) > rank('claimed')) {
    tier = 'claimed';
    limits.push('direction uncertain (dir <= 1), capped at claimed');
  }
  if (ev.design === 'mech' && rank(tier) > rank('canon')) {
    tier = 'canon';
    limits.push('mechanistic inference, capped at canon');
  }
  if (ev.mag === 0 && rank(tier) > rank('established')) {
    tier = 'established';
    limits.push('no magnitude reported, capped at established');
  }
  if (ev.rep === 'contested') {
    tier = 'disputed';
    limits.push('sources disagree, shown as disputed');
  }
  return { tier, score: Math.round(raw * 100) / 100, limits, summary: summarise(ev) };
}

/** One readable line that states the limits of a study, not its strengths. */
function summarise(ev) {
  if (!ev) return '';
  const bits = [];
  if (ev.design) bits.push(DESIGN_LABEL[ev.design] || ev.design);
  if (ev.species === 'human') bits.push('in humans');
  else if (ev.species) bits.push('in ' + ev.species);
  if (ev.n) bits.push('n=' + ev.n);
  if (ev.pop) bits.push(ev.pop);
  if (Array.isArray(ev.bounds) && ev.bounds.length) bits.push(ev.bounds.join(', '));
  if (ev.rep && ev.rep !== 'single') bits.push(ev.rep);
  if (ev.pmid) bits.push('PMID ' + ev.pmid);
  return bits.join(' · ');
}

/** The lower of two tiers. A manual override may restrain a grade, never raise it. */
function lower(a, b) {
  const ia = rank(a), ib = rank(b);
  if (ia < 0) return b;
  if (ib < 0) return a;
  return ia <= ib ? a : b;
}

module.exports = { TIERS, DESIGN, SPECIES, REPLICATION, grade, score, summarise, lower };
