import { generate, hashInput, anyProviderConfigured } from '../ai/provider.js';
import { isMainStoryline, batchMinorGenerate, templateBlurb, strHash, seededPick, hash } from '../ai/tiering.js';
import { applyDiscreteEffect } from './perception.js';
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
function weekendFacts(db, weekendId) {
  return get(db, `SELECT rw.id, rw.round_number, rw.weather, rw.race_name, s.year, t.name track
    FROM race_weekends rw JOIN seasons s ON s.id=rw.season_id JOIN tracks t ON t.id=rw.track_id WHERE rw.id=?`, Number(weekendId));
}
function driverResult(db, weekendId, driverId) {
  return get(db, `SELECT sr.finishing_position fp, sr.grid_position gp, sr.dnf, sr.dnf_reason, sr.fastest_lap fl, sr.points, d.name
    FROM session_results sr JOIN drivers d ON d.id=sr.driver_id
    WHERE sr.race_weekend_id=? AND sr.driver_id=? AND sr.session_type='race'`, Number(weekendId), Number(driverId));
}
const PRESSER_TEMPLATES = {
  podium: [{
    q: 'A strong result today — how does it feel?',
    a: 'Really pleased. The car came alive when it mattered and the team nailed the calls. Days like this are why we do it.'
  }],
  points: [{
    q: 'A points finish — satisfied?',
    a: 'We maximised what we had. Not spectacular, but solid, and every point counts in this fight.'
  }],
  dnf: [{
    q: 'Tough afternoon ending in retirement. What happened?',
    a: 'Gutting. We were in decent shape and then it was over. We’ll regroup and come back stronger.'
  }],
  midfield: [{
    q: 'How do you sum up your race?',
    a: 'A grind. We fought hard but the pace just wasn’t quite there today. Plenty to work on.'
  }]
};
function presserSituation(r) {
  if (r.dnf) return 'dnf';
  if (r.fp != null && r.fp <= 3) return 'podium';
  if (r.fp != null && r.fp <= 10) return 'points';
  return 'midfield';
}
export async function generatePressConference(db, weekendId, driverId, {
  force = false
} = {}) {
  const w = weekendFacts(db, weekendId);
  const r = driverResult(db, weekendId, driverId);
  if (!w || !r) throw new Error('No result for that driver at this race');
  const existing = get(db, 'SELECT qa_json FROM press_conferences WHERE race_weekend_id=? AND driver_id=?', Number(weekendId), Number(driverId));
  if (existing && !force) return {
    qa: JSON.parse(existing.qa_json),
    cached: true
  };
  const notable = r.dnf || r.fp != null && r.fp <= 3;
  const {
    main
  } = isMainStoryline(db, {
    driverId,
    kind: 'press',
    forceMain: notable
  });
  let qa,
    ai = false;
  if (main && anyProviderConfigured()) {
    const prompt = `You are simulating a post-race F1 press conference. Produce a JSON array of 3 Q&A objects: [{"q":"question","a":"answer"}]. The driver answers in first person, in character.

ABSOLUTE FACTS — ground every answer in these, invent no other results:
- Driver: ${r.name}; Race: ${w.race_name} (${w.track}, ${w.year}), round ${w.round_number}.
- Result: ${r.dnf ? `retired (${r.dnf_reason || 'DNF'})` : `finished P${r.fp}`}, started P${r.gp ?? '?'}${r.fl ? ', set fastest lap' : ''}, scored ${r.points ?? 0} points.
- Conditions: ${w.weather || 'dry'}.

Questions should be what a real journalist would ask given this result. Output ONLY the JSON array, nothing else.`;
    try {
      const res = await generate(db, {
        kind: 'press_conf',
        refId: Number(weekendId) * 100000 + Number(driverId),
        prompt,
        inputHash: hashInput('press', String(weekendId), String(driverId), String(r.fp), String(r.gp), String(r.dnf), String(r.fl), String(r.points), String(w.weather)),
        force,
        maxTokens: 600,
        temperature: 0.8
      });
      if (!res.cached && res.text) {
        const m = res.text.match(/\[[\s\S]*\]/);
        if (m) {
          qa = JSON.parse(m[0]);
          ai = true;
        }
      } else if (res.cached && existing) {
        return {
          qa: JSON.parse(existing.qa_json),
          cached: true
        };
      }
    } catch {}
  }
  if (!qa) {
    const sit = presserSituation(r);
    const base = PRESSER_TEMPLATES[sit][0];
    qa = [base, {
      q: 'What did you make of the conditions out there?',
      a: `${w.weather === 'wet' ? 'Treacherous in the wet — you earn every position on a day like that.' : 'Track was tricky but that’s the same for everyone.'}`
    }, {
      q: 'Looking ahead to the next round?',
      a: 'We take the learnings, keep our heads down, and go again. This team never stops pushing.'
    }];
  }
  db.prepare(`INSERT INTO press_conferences (race_weekend_id, driver_id, qa_json, generated_by_ai)
    VALUES (?,?,?,?) ON CONFLICT(race_weekend_id, driver_id) DO UPDATE SET qa_json=excluded.qa_json, generated_by_ai=excluded.generated_by_ai`).run(Number(weekendId), Number(driverId), JSON.stringify(qa), ai ? 1 : 0);
  return {
    qa,
    cached: false,
    ai
  };
}
export async function generateForum(db, weekendId, {
  force = false
} = {}) {
  const w = weekendFacts(db, weekendId);
  if (!w) throw new Error('Weekend not found');
  db.prepare('DELETE FROM forum_threads WHERE race_weekend_id = ?').run(Number(weekendId));
  const results = all(db, `SELECT sr.finishing_position fp, sr.grid_position gp, sr.dnf, sr.dnf_reason, sr.fastest_lap fl, d.id driver_id, d.name
    FROM session_results sr JOIN drivers d ON d.id=sr.driver_id
    WHERE sr.race_weekend_id=? AND sr.session_type='race' ORDER BY CASE WHEN sr.finishing_position IS NULL THEN 999 ELSE sr.finishing_position END`, Number(weekendId));
  if (!results.length) return {
    threads: 0
  };
  const winner = results.find(r => r.fp === 1);
  const mover = results.filter(r => !r.dnf && r.gp && r.fp).map(r => ({
    ...r,
    g: r.gp - r.fp
  })).sort((a, b) => b.g - a.g)[0];
  const dnf = results.find(r => r.dnf);
  const fiaExcl = get(db, "SELECT d.name FROM fia_bulletins fb JOIN drivers d ON d.id=fb.driver_id WHERE fb.race_weekend_id=? AND fb.kind='exclusion' LIMIT 1", Number(weekendId));
  const topics = [];
  if (winner) topics.push({
    id: 'win',
    driver_id: winner.driver_id,
    sentiment: 55,
    title: `${winner.name} wins the ${w.race_name}!`,
    facts: `${winner.name} won the ${w.race_name} at ${w.track}. Fans are reacting to the victory.`
  });
  if (mover && mover.g >= 4) topics.push({
    id: 'mover',
    driver_id: mover.driver_id,
    sentiment: 40,
    title: `How good was ${mover.name} today? P${mover.gp}→P${mover.fp}`,
    facts: `${mover.name} climbed from P${mover.gp} to P${mover.fp} at ${w.track}. Fans debate whether it was the drive of the day.`
  });
  if (dnf) topics.push({
    id: 'dnf',
    driver_id: dnf.driver_id,
    sentiment: -25,
    title: `Rough day for ${dnf.name} — out with ${(dnf.dnf_reason || 'DNF').toLowerCase()}`,
    facts: `${dnf.name} retired from the ${w.race_name} (${dnf.dnf_reason || 'DNF'}). Fans sympathise and speculate.`
  });
  if (fiaExcl) topics.push({
    id: 'fia',
    driver_id: null,
    sentiment: -10,
    title: `Stewards controversy: ${fiaExcl.name} disqualified`,
    facts: `${fiaExcl.name} was disqualified after the ${w.race_name}. Fans argue over whether the penalty was fair.`
  });
  if (!topics.length) return {
    threads: 0
  };
  const fallback = e => templateBlurb({
    x: ['Massive talking point this one. The paddock is buzzing and the fanbase is split down the middle. What a race weekend.', 'Endless debate in the comments — some calling it a turning point, others not convinced. Classic motorsport drama.', 'The reaction has been huge. Threads like this are why we love this sport. Onto the next round.']
  }, 'x', {}, strHash(e.id) + Number(weekendId));
  const blurbs = anyProviderConfigured() ? await batchMinorGenerate(db, {
    kind: 'fan_forum',
    refId: Number(weekendId),
    intro: `Each item is a race talking point. Write a short fan-forum opening post (like a subreddit thread body) reacting to it.`,
    events: topics.map(t => ({
      id: t.id,
      facts: t.facts
    })),
    wordsEach: 50,
    fallback
  }) : new Map(topics.map(t => [t.id, fallback(t)]));
  let n = 0;
  for (const t of topics) {
    const body = blurbs.get(t.id) || fallback(t);
    db.prepare(`INSERT INTO forum_threads (race_weekend_id, season, title, body, sentiment, driver_id)
      VALUES (?,?,?,?,?,?)`).run(Number(weekendId), w.year, t.title, body, t.sentiment, t.driver_id);
    if (t.driver_id != null) applyDiscreteEffect(db, t.driver_id, {
      pop: Math.round(t.sentiment / 20),
      reason: 'fan forum reaction',
      season: w.year,
      round: w.round_number,
      weekendId: Number(weekendId)
    });
    n++;
  }
  return {
    threads: n,
    weekend_id: Number(weekendId)
  };
}
export function getForum(db, weekendId) {
  return {
    weekend_id: Number(weekendId),
    threads: all(db, 'SELECT * FROM forum_threads WHERE race_weekend_id = ? ORDER BY id', Number(weekendId))
  };
}
export function getPressConferences(db, weekendId) {
  return {
    weekend_id: Number(weekendId),
    conferences: all(db, `SELECT pc.*, d.name driver FROM press_conferences pc JOIN drivers d ON d.id=pc.driver_id WHERE pc.race_weekend_id=?`, Number(weekendId)).map(c => ({
      ...c,
      qa: JSON.parse(c.qa_json)
    }))
  };
}
