import { generate, hashInput } from './provider.js';
import { marketValue, teamStrength } from '../universe/negotiations.js';
export function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
export function strHash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < String(str).length; i++) {
    h ^= String(str).charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
export const seededPick = (arr, seed) => arr[hash(seed) % arr.length];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function leagueTopMvThreshold(db, pct = 0.8) {
  const cur = Number((db.prepare('SELECT year FROM seasons WHERE is_current = 1').get() ?? {}).year);
  const seats = db.prepare('SELECT DISTINCT driver_id FROM driver_team_history WHERE season = ?').all(cur);
  const mvs = seats.map(s => marketValue(db, Number(s.driver_id))).sort((a, b) => a - b);
  if (!mvs.length) return Infinity;
  const idx = clamp(Math.floor(mvs.length * pct), 0, mvs.length - 1);
  return mvs[idx];
}
export function isMainStoryline(db, context = {}) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const reasons = [];
  let main = false;
  if (context.forceMain) {
    return {
      main: true,
      tier: 'main',
      reason: 'flagged main-storyline'
    };
  }
  if (context.championship) {
    main = true;
    reasons.push('championship-relevant');
  }
  if (Number(context.rivalOffers ?? 0) >= 3) {
    main = true;
    reasons.push('3+ rival offers');
  }
  if (context.driverId != null) {
    const id = Number(context.driverId);
    const csp = get('SELECT world_championships wc, total_wins w FROM career_stats_precomputed WHERE driver_id = ?', id) ?? {};
    if (Number(csp.wc ?? 0) >= 1) {
      main = true;
      reasons.push('world champion');
    } else if (Number(csp.w ?? 0) >= 10) {
      main = true;
      reasons.push('10+ career wins');
    } else {
      const mv = marketValue(db, id);
      if (mv >= leagueTopMvThreshold(db)) {
        main = true;
        reasons.push('top-20% market value');
      }
    }
  }
  if (context.teamId != null) {
    const {
      prestige
    } = teamStrength(db, Number(context.teamId));
    if (prestige === 'Championship contender' || prestige === 'Podium threat') {
      main = true;
      reasons.push(`${prestige.toLowerCase()} team`);
    }
  }
  return {
    main,
    tier: main ? 'main' : 'minor',
    reason: reasons.join(', ') || 'routine / low-profile'
  };
}
export function templateBlurb(pools, situationKey, vars = {}, seed = 0) {
  const variants = pools[situationKey];
  if (!variants || !variants.length) return '';
  const tpl = seededPick(variants, strHash(situationKey) + Number(seed));
  return tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] != null ? String(vars[k]) : '');
}
export async function batchMinorGenerate(db, {
  kind,
  refId,
  intro,
  events,
  wordsEach = 45,
  fallback = null
}) {
  if (!events?.length) return new Map();
  const inputHash = hashInput(kind, String(refId), JSON.stringify(events.map(e => [e.id, e.facts])));
  const list = events.map((e, i) => `[[${i + 1}]] ${e.facts}`).join('\n');
  const prompt = `You are an F1 paddock reporter writing short, factual news blurbs. ${intro || ''}

You will be given ${events.length} separate items, each numbered [[n]]. Write ONE blurb of about ${wordsEach} words for EACH item, in plain everyday language, grounded ONLY in the facts given for that item.

ABSOLUTE RULES:
- Use ONLY the facts provided for each item. Invent no results, no quotes, no incidents, no numbers not given.
- Keep each blurb self-contained. Do not reference other items.
- Output EXACTLY ${events.length} blurbs, each on its own line, prefixed with its number in the form [[n]] followed by the blurb text. No headers, no blank lines, no commentary.

ITEMS:
${list}`;
  try {
    const result = await generate(db, {
      kind,
      refId,
      prompt,
      inputHash,
      maxTokens: Math.min(4000, 400 + events.length * 90),
      temperature: 0.5
    });
    if (result.cached || !result.text) throw new Error('cached-or-empty');
    const out = new Map();
    const re = /\[\[(\d+)\]\]\s*([\s\S]*?)(?=\n\[\[\d+\]\]|$)/g;
    let m;
    while ((m = re.exec(result.text)) !== null) {
      const idx = Number(m[1]) - 1;
      if (events[idx]) out.set(events[idx].id, m[2].trim());
    }
    if (fallback) for (const e of events) if (!out.has(e.id)) out.set(e.id, fallback(e));
    return out;
  } catch {
    const out = new Map();
    if (fallback) for (const e of events) out.set(e.id, fallback(e));
    return out;
  }
}
