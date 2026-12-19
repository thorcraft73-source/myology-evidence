'use strict';
/*
 * Check one claim against the public record.
 *
 * This attaches EVIDENCE to a claim. It does not pronounce the claim true or
 * false, and the difference matters enough to put in every result.
 *
 *   label        the effect appears in the compound's own FDA label (boxed
 *                warning, warnings, adverse reactions, precautions or
 *                contraindications). For a licensed drug this is the authority.
 *   literature   no label hit, but PubMed indexes work on this compound and
 *                this effect together. Someone has studied the pairing. That
 *                is NOT evidence the claim is correct.
 *   none         neither. Absence of indexed literature is not refutation,
 *                but nothing here supports it, so it is worth a human eye.
 *   unchecked    PubMed does not know the compound by this name, so neither
 *                source could be asked. Recorded rather than hidden.
 *
 * Terms are expanded through MeSH and through spelling rules before matching.
 * Without that, four of five true, label-documented effects of testosterone
 * came back unsupported: the label says polycythemia, not erythrocytosis, and
 * edema, not oedema. A checker that flags true statements teaches people to
 * distrust correct claims, which is worse than no checker.
 */

const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
const OPENFDA = 'https://api.fda.gov/drug/label.json';
const LABEL_SECTIONS = ['boxed_warning', 'warnings', 'warnings_and_cautions', 'adverse_reactions',
  'precautions', 'contraindications'];

const GRADES = Object.freeze(['label', 'literature', 'none', 'unchecked']);

/* ---------------------------------------------------------------- spelling */

/** British and clinical spellings to American, mechanically. Not synonyms: spelling. */
function usSpelling(s) {
  return String(s || '').toLowerCase()
    .replace(/\boe/g, 'e').replace(/([a-z])oe/g, '$1e')
    .replace(/\bae/g, 'e').replace(/([a-z])ae([a-z])/g, '$1e$2')
    .replace(/isation\b/g, 'ization').replace(/ise\b/g, 'ize')
    .replace(/yse\b/g, 'yze').replace(/([a-z])our\b/g, '$1or');
}

function variants(t) {
  const a = String(t || '').toLowerCase().trim();
  const b = usSpelling(a);
  return a === b ? [a] : [a, b];
}

/* ------------------------------------------------------- effect extraction */

/* Suffixes that mark a disease, a sign or a lab finding. */
const EFFECT_SUFFIX = /[a-z]{4,}(?:osis|oses|itis|itides|aemia|emia|pathy|pathies|trophy|trophies|plasia|algia|uria|penia|penias|oma|omas|ism|isms|ectasis|megaly|cytosis)(?![a-z])/g;

/* Words with those suffixes that name a process, not a pathology. */
const NOT_A_PATHOLOGY = new Set([
  'mechanism', 'metabolism', 'agonism', 'antagonism', 'organism', 'synergism',
  'polymorphism', 'dimorphism', 'catabolism', 'anabolism', 'hypermetabolism',
  'symbolism', 'parallelism', 'diagnosis', 'prognosis', 'analysis', 'synthesis',
  'emphasis', 'hypothesis', 'basis', 'osmosis', 'homeostasis', 'genesis',
  'prophylaxis', 'anastomosis', 'consensus', 'apoptosis', 'mitosis', 'meiosis',
  'exocytosis', 'endocytosis',
]);

/* A sentence naming who is vulnerable is not a claim about what a drug does. */
const POPULATION = /(patients? with|contraindicated|caution in|history of|predispos|in those with|avoid in|not recommended in|risk factors?|amplified by)/i;

/*
 * Common effects whose names carry none of those suffixes. Kept short on
 * purpose: every word here is one MeSH resolves, so it can be checked.
 */
const PLAIN_EFFECTS = [
  'oedema', 'edema', 'gynaecomastia', 'gynecomastia', 'alopecia', 'acne', 'jaundice',
  'insomnia', 'hypertension', 'hypotension', 'tachycardia', 'bradycardia', 'arrhythmia',
  'haematocrit', 'hematocrit', 'infertility', 'depression', 'anxiety', 'seizure', 'stroke',
  'priapism', 'virilization', 'virilisation', 'hirsutism', 'nausea', 'headache', 'fatigue',
];
const PLAIN_RE = new RegExp('\\b(' + PLAIN_EFFECTS.join('|') + ')\\b', 'g');

/** Candidate effect terms in a sentence: by suffix, plus a short list of plain names. */
function effectTerms(text) {
  const low = String(text || '').toLowerCase();
  const found = [...(low.match(EFFECT_SUFFIX) || []), ...(low.match(PLAIN_RE) || [])];
  return [...new Set(found.filter((w) => !NOT_A_PATHOLOGY.has(w)))];
}

/* ------------------------------------------------------------------ client */

/**
 * Make a checker. Pass your own fetch to test offline, an NCBI api_key to
 * raise the rate limit from 3 to 10 requests a second, and an email so NCBI
 * can reach you if your traffic causes trouble.
 */
function createChecker(options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('No fetch available: use Node 18 or later, or pass options.fetch');
  const gapMs = options.apiKey ? 110 : 350;
  const tool = options.tool || 'myology-evidence';
  const cache = { mesh: new Map(), label: new Map(), count: new Map() };
  let last = 0;

  async function pace() {
    const wait = Math.max(0, gapMs - (Date.now() - last));
    last = Date.now() + wait;
    if (wait) await new Promise((r) => setTimeout(r, wait));
  }

  async function getText(url, tries = 0) {
    await pace();
    let res;
    try {
      res = await fetchImpl(url, { headers: { 'user-agent': tool } });
      if (res.status === 429 || res.status >= 500) throw new Error(`Evidence service returned HTTP ${res.status}`);
      if (res.status < 400) return await res.text();
    } catch (err) {
      if (tries >= 3) throw err;
      await new Promise((r) => setTimeout(r, 1500 * (tries + 1)));
      return getText(url, tries + 1);
    }
    if (res.status === 404 && url.startsWith(OPENFDA + '?')) {
      const body = JSON.parse(await res.text());
      if (body.error?.code === 'NOT_FOUND' && /no matches found/i.test(body.error.message)) return '{"results":[]}';
    }
    throw new Error(`Evidence service returned HTTP ${res.status}`);
  }

  function eutils(path, params) {
    const q = new URLSearchParams({ ...params, tool });
    if (options.apiKey) q.set('api_key', options.apiKey);
    if (options.email) q.set('email', options.email);
    return EUTILS + path + '?' + q.toString();
  }

  /** NLM's own heading and entry terms for a word, e.g. erythrocytosis -> Polycythemia. */
  async function meshTerms(term) {
    const key = term.toLowerCase();
    if (cache.mesh.has(key)) return cache.mesh.get(key);
    let out = { heading: '', terms: [] };
    const search = await getText(eutils('esearch.fcgi', { db: 'mesh', retmode: 'json', retmax: '1', term }));
    const [id] = JSON.parse(search).esearchresult.idlist;
    if (id) {
      const full = await getText(eutils('efetch.fcgi', { db: 'mesh', rettype: 'full', id }));
      const heading = ((full.match(/^1:\s*(.+)$/m) || [])[1] || '').trim();
      const block = (full.match(/Entry Terms?:\s*([\s\S]*?)(?:\n\s*\n|Previous Indexing|All MeSH Categories|Tree Number)/) || [])[1] || '';
      const terms = block.split('\n').map((x) => x.trim()).filter((x) => x && x.length < 60);
      out = { heading, terms };
    }
    cache.mesh.set(key, out);
    return out;
  }

  async function expand(term) {
    const m = await meshTerms(term);
    const all = [...variants(term), ...(m.heading ? variants(m.heading) : []), ...m.terms.flatMap(variants)];
    return { heading: m.heading, terms: [...new Set(all.filter(Boolean))] };
  }

  /** The warning sections of the compound's FDA labels, lower-cased, or '' when there is none. */
  async function labelText(compound) {
    const key = compound.toLowerCase();
    if (cache.label.has(key)) return cache.label.get(key);
    const q = new URLSearchParams({ search: `openfda.generic_name:"${compound}"`, limit: '3' });
    if (options.fdaApiKey) q.set('api_key', options.fdaApiKey);
    const raw = await getText(OPENFDA + '?' + q.toString());
    let text = '';
    for (const r of JSON.parse(raw).results) {
      for (const f of LABEL_SECTIONS) if (r[f]) text += ' ' + r[f].join(' ');
    }
    text = text.toLowerCase();
    cache.label.set(key, text);
    return text;
  }

  /** How many PubMed records match a query. */
  async function pubmedCount(query) {
    if (cache.count.has(query)) return cache.count.get(query);
    const raw = await getText(eutils('esearch.fcgi', { db: 'pubmed', retmode: 'json', retmax: '0', term: query }));
    const count = JSON.parse(raw).esearchresult.count;
    if (!/^\d+$/.test(String(count))) throw new Error('Invalid PubMed count');
    const n = Number(count);
    cache.count.set(query, n);
    return n;
  }

  /**
   * Check whether one effect of one compound is documented.
   * @returns {Promise<{compound, effect, grade, papers, matched, pubmedUrl, labelSearched}>}
   */
  async function checkEffect(compound, effect) {
    compound = String(compound || '').trim();
    effect = String(effect || '').trim();
    if (!compound || !effect) throw new Error('Both a compound and an effect are needed');
    const { heading, terms } = await expand(effect);
    const query = `"${compound}" AND "${heading || effect}"`;
    const pubmedUrl = (term) => 'https://pubmed.ncbi.nlm.nih.gov/?term=' + encodeURIComponent(term);
    const base = { compound, effect, meshHeading: heading || null, pubmedUrl: pubmedUrl(query) };

    const known = await pubmedCount(`"${compound}"`);
    if (!known) return { ...base, grade: 'unchecked', papers: 0, matched: null, labelSearched: false };

    const label = await labelText(compound);
    const normalize = (text) => text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const words = ' ' + normalize(label) + ' ';
    const hit = terms.find((term) => {
      const phrase = normalize(term);
      return phrase && words.includes(' ' + phrase + ' ');
    });
    if (hit) return { ...base, grade: 'label', papers: null, matched: hit, labelSearched: true };

    // Ask with the MeSH heading first, then the term as written.
    let papers = await pubmedCount(query);
    if (!papers && heading && heading.toLowerCase() !== effect.toLowerCase()) {
      const fallback = `"${compound}" AND "${effect}"`;
      papers = await pubmedCount(fallback);
      base.pubmedUrl = pubmedUrl(fallback);
    }
    return { ...base, grade: papers > 0 ? 'literature' : 'none', papers, matched: null, labelSearched: !!label };
  }

  /**
   * Check a sentence about a compound. Effects are named explicitly or found
   * in the text by their suffixes (hepatitis, erythrocytosis, gynaecomastia...).
   */
  async function checkClaim({ compound, claim = '', effects } = {}, maxEffects = 12) {
    const list = (Array.isArray(effects) && effects.length ? effects : effectTerms(claim)).slice(0, maxEffects);
    const population = POPULATION.test(claim);
    const results = [];
    for (const e of list) results.push(await checkEffect(compound, e));
    const order = (g) => GRADES.indexOf(g);
    results.sort((a, b) => order(a.grade) - order(b.grade));
    return {
      compound,
      claim,
      context: population ? 'population' : 'effect',
      strongest: results.length ? results[0].grade : null,
      effects: results,
      caveat: 'Grades attach evidence to a claim. "literature" means the pairing has been studied, ' +
        'not that the claim is correct. "none" means nothing was found, which is not refutation.',
    };
  }

  return { checkClaim, checkEffect, meshTerms, labelText, pubmedCount };
}

module.exports = { GRADES, createChecker, effectTerms, usSpelling, variants };
