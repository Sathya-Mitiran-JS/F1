import { generate, hashInput, anyProviderConfigured } from '../ai/provider.js';
import { strHash, seededPick, hash } from '../ai/tiering.js';
import { dynastyTracker } from './analytics.js';
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
const curYear = db => Number((get(db, 'SELECT year FROM seasons WHERE is_current = 1') ?? {}).year);
const done = (db, tbl, yr) => !!get(db, `SELECT 1 FROM ${tbl} WHERE season=?`, yr);
const mark = (db, tbl, yr) => db.prepare(`INSERT OR IGNORE INTO ${tbl} (season) VALUES (?)`).run(yr);
const PRIN_FIRST = ['James', 'Toto', 'Christian', 'Andrea', 'Frédéric', 'Mike', 'Ayao', 'Laurent', 'Jonathan', 'Vasseur', 'Marco', 'Otmar'];
const PRIN_LAST = ['Vowles', 'Wolff', 'Horner', 'Stella', 'Krack', 'Brown', 'Komatsu', 'Mekies', 'Wheatley', 'Sanchez', 'Binotto', 'Steiner'];
const TRAITS = ['a fiery motivator', 'a calm strategist', 'a ruthless operator', 'an old-school racer', 'a data-driven perfectionist', 'a charismatic dealmaker', 'a quiet technician', 'a fierce competitor'];
export function seedTeamStaff(db) {
  let n = 0;
  for (const t of all(db, `SELECT t.id, t.name FROM teams t LEFT JOIN team_attributes ta ON ta.team_id=t.id WHERE COALESCE(ta.status,'active')!='eliminated'`)) {
    if (get(db, 'SELECT 1 FROM teamstaff_seeded WHERE team_id=?', t.id)) continue;
    const s = strHash(t.name);
    const principal = `${PRIN_FIRST[hash(s) % PRIN_FIRST.length]} ${PRIN_LAST[hash(s + 1) % PRIN_LAST.length]}`;
    const td = `${PRIN_FIRST[hash(s + 7) % PRIN_FIRST.length]} ${PRIN_LAST[hash(s + 9) % PRIN_LAST.length]}`;
    db.prepare(`INSERT OR REPLACE INTO team_staff (team_id, principal_name, principal_trait, td_name, td_trait, updated_season) VALUES (?,?,?,?,?,?)`).run(t.id, principal, seededPick(TRAITS, s + 2), td, seededPick(TRAITS, s + 3), curYear(db));
    db.prepare('INSERT OR IGNORE INTO teamstaff_seeded (team_id) VALUES (?)').run(t.id);
    n++;
  }
  return n;
}
const OFFSEASON = {
  champion: ['{name} spent the winter as the toast of the paddock — a champion’s off-season of galas, sponsor days, and a quiet resolve to do it all again.'],
  strong: ['{name} used the break to reset after a strong campaign, working with trainers on the physical edge needed to push for more.'],
  rebuild: ['A tough season behind them, {name} went back to basics over winter — simulator miles, engineering debriefs, and a point to prove.'],
  dropped: ['{name} faces an uncertain winter without a confirmed seat, training privately and waiting on the phone to ring.'],
  rookie: ['{name} spent a first real off-season adjusting to life at the top — media training, fitness, and soaking up everything the veterans offer.']
};
export function generateOffseasonStorylines(db, season) {
  const yr = Number(season);
  if (done(db, 'offseason_done', yr)) return {
    skipped: true
  };
  const champ = get(db, `SELECT dth.driver_id FROM driver_team_history dth
    LEFT JOIN session_results sr ON sr.driver_id=dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))
    WHERE dth.season=? GROUP BY dth.driver_id ORDER BY COALESCE(SUM(sr.points),0) DESC LIMIT 1`, yr, yr)?.driver_id;
  let n = 0;
  for (const d of all(db, `SELECT DISTINCT dth.driver_id id, dr.name, dp.available_free_agent fa FROM driver_team_history dth JOIN drivers dr ON dr.id=dth.driver_id LEFT JOIN driver_profiles dp ON dp.driver_id=dth.driver_id WHERE dth.season=?`, yr)) {
    const pts = Number(get(db, `SELECT COALESCE(SUM(points),0) p FROM session_results WHERE driver_id=? AND session_type IN ('race','sprint') AND race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))`, d.id, yr)?.p ?? 0);
    const key = d.fa ? 'dropped' : d.id === champ ? 'champion' : pts >= 150 ? 'strong' : pts <= 20 ? 'rebuild' : 'strong';
    const body = seededPick(OFFSEASON[key], strHash(d.name) + yr).replace('{name}', d.name);
    db.prepare('INSERT OR IGNORE INTO offseason_storylines (driver_id, season, body) VALUES (?,?,?)').run(d.id, yr, body);
    n++;
  }
  mark(db, 'offseason_done', yr);
  return {
    season: yr,
    storylines: n
  };
}
export const getOffseason = (db, driverId) => all(db, 'SELECT season, body FROM offseason_storylines WHERE driver_id=? ORDER BY season DESC', driverId);
const TEAM_POSTS = {
  win: ['🏆 WHAT A DAY. P1 at the {track}. This one’s for every single person back at the factory. 💪 #{tag}'],
  podium: ['🥂 On the podium at the {track}! Big points, bigger smiles. Onwards. #{tag}'],
  points: ['Solid points in the bag at the {track}. Heads down, we keep building. #{tag}'],
  dnf: ['Not our day at the {track}. We’ll review, we’ll learn, we’ll come back stronger. #{tag}']
};
export function generateTeamSocial(db, weekendId) {
  const w = get(db, `SELECT rw.id, rw.season_id, s.year, rw.round_number, t.name track FROM race_weekends rw JOIN seasons s ON s.id=rw.season_id JOIN tracks t ON t.id=rw.track_id WHERE rw.id=?`, weekendId);
  if (!w) return {
    posts: 0
  };
  db.prepare('DELETE FROM team_social_posts WHERE round_number=? AND season=?').run(w.round_number, w.year);
  let n = 0;
  for (const t of all(db, `SELECT DISTINCT dth.team_id id, te.name, te.short_name FROM driver_team_history dth JOIN teams te ON te.id=dth.team_id WHERE dth.season=?`, w.year)) {
    const best = get(db, `SELECT MIN(sr.finishing_position) fp, MAX(CASE WHEN sr.dnf=1 THEN 1 ELSE 0 END) dnf FROM session_results sr JOIN driver_team_history dth ON dth.driver_id=sr.driver_id AND dth.season=? WHERE dth.team_id=? AND sr.race_weekend_id=? AND sr.session_type='race'`, w.year, t.id, w.id);
    if (best?.fp == null) continue;
    const key = best.fp === 1 ? 'win' : best.fp <= 3 ? 'podium' : best.fp <= 10 ? 'points' : 'dnf';
    const body = seededPick(TEAM_POSTS[key], strHash(t.name) + w.id).replace('{track}', w.track).replace('{tag}', (t.short_name || t.name).replace(/\s/g, ''));
    const likes = 8000 + hash(strHash(t.name) + w.id) % 60000;
    db.prepare('INSERT INTO team_social_posts (team_id, season, round_number, body, likes) VALUES (?,?,?,?,?)').run(t.id, w.year, w.round_number, body, likes);
    n++;
  }
  return {
    posts: n,
    weekend_id: weekendId
  };
}
export const getTeamSocial = (db, teamId, limit = 15) => all(db, 'SELECT * FROM team_social_posts WHERE team_id=? ORDER BY id DESC LIMIT ?', teamId, limit);
export function persistDynasties(db) {
  const dyn = dynastyTracker(db);
  for (const d of dyn) db.prepare(`INSERT INTO dynasties (kind, subject_id, subject_name, start_season, end_season, ongoing, seasons)
    VALUES ('constructor',?,?,?,?,?,?) ON CONFLICT(kind,subject_id,start_season) DO UPDATE SET end_season=excluded.end_season, seasons=excluded.seasons, ongoing=excluded.ongoing`).run(d.team_id, d.team, d.start, d.end, d.end >= curYear(db) - 1 ? 1 : 0, d.seasons);
  return dyn.length;
}
export function detectUnderdogs(db, season) {
  const yr = Number(season);
  const s = get(db, 'SELECT id FROM seasons WHERE year=?', yr);
  if (!s) return {
    flagged: 0
  };
  const weak = new Set(all(db, `SELECT team_id FROM team_attributes ORDER BY budget ASC LIMIT 4`).map(r => r.team_id));
  let n = 0;
  for (const r of all(db, `SELECT sr.driver_id, d.name, dth.team_id, t.name team, sr.finishing_position fp, rw.round_number, tr.name track
      FROM session_results sr JOIN drivers d ON d.id=sr.driver_id JOIN driver_team_history dth ON dth.driver_id=sr.driver_id AND dth.season=?
      JOIN teams t ON t.id=dth.team_id JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN tracks tr ON tr.id=rw.track_id
      WHERE rw.season_id=? AND sr.session_type='race' AND sr.finishing_position<=3`, yr, s.id)) {
    if (!weak.has(r.team_id)) continue;
    const exists = get(db, `SELECT 1 FROM news WHERE season=? AND round_number=? AND category='record' AND headline LIKE ?`, yr, r.round_number, `%${r.name}%underdog%`);
    if (exists) continue;
    db.prepare(`INSERT INTO news (season, round_number, source, category, headline, summary, importance, drivers_json, team_id) VALUES (?,?,?,?,?,?,?,?,?)`).run(yr, r.round_number, 'motorsport', 'record', `Underdog story: ${r.name} lands P${r.fp} for ${r.team} at the ${r.track}`, `Against the odds and the budget sheet, ${r.name} dragged the ${r.team} onto the rostrum — one of the results of the season.`, 4, JSON.stringify([r.driver_id]), r.team_id);
    n++;
  }
  return {
    season: yr,
    flagged: n
  };
}
const ARC_LABELS = ['A Title Fight for the Ages', 'The Year of the Underdog', 'A Champion’s Coronation', 'Chaos and Comebacks', 'The Changing of the Guard', 'A Season of Redemption'];
export async function generateSeasonArc(db, season, {
  force = false
} = {}) {
  const yr = Number(season);
  const existing = get(db, 'SELECT label, framing FROM season_arcs WHERE season=?', yr);
  const top = all(db, `SELECT d.name, COALESCE(SUM(sr.points),0) pts FROM driver_team_history dth JOIN drivers d ON d.id=dth.driver_id
    LEFT JOIN session_results sr ON sr.driver_id=dth.driver_id AND sr.session_type IN ('race','sprint') AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))
    WHERE dth.season=? GROUP BY dth.driver_id ORDER BY pts DESC LIMIT 3`, yr, yr);
  const inputHash = hashInput('arc', String(yr), JSON.stringify(top.map(t => [t.name, t.pts])));
  if (!force && existing && get(db, 'SELECT story_hash FROM season_arcs WHERE season=?', yr)?.story_hash === inputHash) return existing;
  const margin = top.length >= 2 ? top[0].pts - top[1].pts : 0;
  const label = margin <= 25 ? ARC_LABELS[0] : seededPick(ARC_LABELS, strHash(String(yr)));
  let framing = `The ${yr} season shaped up as "${label.toLowerCase()}", led by ${top[0]?.name ?? 'the frontrunners'}${top[1] ? ` with ${top[1].name} in pursuit` : ''}.`;
  if (anyProviderConfigured()) {
    try {
      const r = await generate(db, {
        kind: 'season_arc',
        refId: yr,
        inputHash,
        maxTokens: 260,
        temperature: 0.7,
        prompt: `Write a 2-sentence framing of an F1 season's overarching storyline. ABSOLUTE FACTS: year ${yr}; top drivers by points: ${top.map(t => `${t.name} (${t.pts})`).join(', ')}; title margin ${margin} pts. Give a punchy narrative frame. No invented results.`
      });
      if (!r.cached && r.text) framing = r.text;
    } catch {}
  }
  db.prepare(`INSERT INTO season_arcs (season, label, framing, story_hash) VALUES (?,?,?,?) ON CONFLICT(season) DO UPDATE SET label=excluded.label, framing=excluded.framing, story_hash=excluded.story_hash`).run(yr, label, framing, inputHash);
  return {
    label,
    framing
  };
}
export async function generateRivalryDocumentary(db, aId, bId, {
  force = false
} = {}) {
  const [lo, hi] = [Number(aId), Number(bId)].sort((x, y) => x - y);
  const na = get(db, 'SELECT name FROM drivers WHERE id=?', lo)?.name,
    nb = get(db, 'SELECT name FROM drivers WHERE id=?', hi)?.name;
  if (!na || !nb) throw new Error('Driver not found');
  const rel = get(db, `SELECT tension, respect, chemistry FROM driver_relationships WHERE (driver_a_id=? AND driver_b_id=?) OR (driver_a_id=? AND driver_b_id=?)`, lo, hi, hi, lo);
  const h2h = all(db, `SELECT a.finishing_position afp, a.dnf ad, b.finishing_position bfp, b.dnf bd FROM session_results a
    JOIN session_results b ON b.race_weekend_id=a.race_weekend_id AND b.session_type='race' WHERE a.driver_id=? AND b.driver_id=? AND a.session_type='race'`, lo, hi);
  let aw = 0,
    bw = 0;
  for (const r of h2h) {
    const ap = r.ad ? 99 : r.afp ?? 98,
      bp = r.bd ? 99 : r.bfp ?? 98;
    if (ap < bp) aw++;else if (bp < ap) bw++;
  }
  const existing = get(db, 'SELECT title, story, story_hash FROM rivalry_documentary WHERE driver_lo=? AND driver_hi=?', lo, hi);
  const inputHash = hashInput('rivdoc', String(lo), String(hi), `${aw}-${bw}`, String(rel?.tension ?? 0));
  if (!force && existing && existing.story_hash === inputHash) return existing;
  const title = `${na} vs ${nb}: A Rivalry`;
  let story = `Across ${h2h.length} races wheel to wheel, ${na} and ${nb} have traded blows — ${na} ahead ${aw} times, ${nb} ${bw}. ${rel?.tension >= 60 ? 'No love lost between them.' : 'A hard but respectful battle.'}`;
  if (anyProviderConfigured()) {
    try {
      const r = await generate(db, {
        kind: 'rivalry_doc',
        refId: lo * 100000 + hi,
        inputHash,
        maxTokens: 900,
        temperature: 0.75,
        prompt: `Write a 200-word documentary-style narration of an F1 rivalry. ABSOLUTE FACTS: ${na} vs ${nb}; head-to-head in ${h2h.length} shared races is ${aw}-${bw} in ${na}'s favour; tension ${rel?.tension ?? 'unknown'}/100, mutual respect ${rel?.respect ?? 'unknown'}/100. Dramatic but grounded; no invented races or results.`
      });
      if (!r.cached && r.text) story = r.text;
    } catch {}
  }
  db.prepare(`INSERT INTO rivalry_documentary (driver_lo, driver_hi, title, story, story_hash) VALUES (?,?,?,?,?)
    ON CONFLICT(driver_lo, driver_hi) DO UPDATE SET title=excluded.title, story=excluded.story, story_hash=excluded.story_hash, updated_at=datetime('now')`).run(lo, hi, title, story, inputHash);
  return {
    title,
    story
  };
}
export async function generateDriverPodcast(db, driverId) {
  const d = get(db, 'SELECT name FROM drivers WHERE id=?', driverId);
  if (!d) throw new Error('Driver not found');
  const cur = curYear(db);
  const pts = Number(get(db, `SELECT COALESCE(SUM(points),0) p FROM session_results WHERE driver_id=? AND session_type IN ('race','sprint') AND race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))`, driverId, cur)?.p ?? 0);
  let qa = [{
    q: 'How would you sum up your season so far?',
    a: `It’s been a journey. ${pts} points on the board and we’re pushing for more every weekend.`
  }, {
    q: 'What drives you?',
    a: 'The same thing as always — the clock, the competition, and proving I belong at the front.'
  }];
  if (anyProviderConfigured()) {
    try {
      const r = await generate(db, {
        kind: 'podcast',
        refId: driverId * 10000 + cur,
        inputHash: hashInput('pod', String(driverId), String(cur), String(pts)),
        maxTokens: 500,
        temperature: 0.85,
        prompt: `Simulate a 3-question podcast interview as JSON [{"q","a"}]. Driver ${d.name}, ${cur} season, ${pts} points. First-person, personality-rich. Output ONLY the JSON array.`
      });
      if (!r.cached && r.text) {
        const m = r.text.match(/\[[\s\S]*\]/);
        if (m) qa = JSON.parse(m[0]);
      }
    } catch {}
  }
  db.prepare('INSERT INTO driver_podcasts (driver_id, season, transcript_json, generated_by_ai) VALUES (?,?,?,?)').run(driverId, cur, JSON.stringify(qa), anyProviderConfigured() ? 1 : 0);
  return {
    driver: d.name,
    qa
  };
}
export function generatePowerRankingShow(db, season, roundNumber) {
  const yr = Number(season);
  if (get(db, 'SELECT 1 FROM power_ranking_shows WHERE season=? AND round_number=?', yr, roundNumber)) return {
    skipped: true
  };
  const top = all(db, `SELECT d.id, d.name, COALESCE(SUM(sr.points),0) pts FROM driver_team_history dth JOIN drivers d ON d.id=dth.driver_id
    LEFT JOIN session_results sr ON sr.driver_id=dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?) AND round_number<=?)
    WHERE dth.season=? GROUP BY dth.driver_id ORDER BY pts DESC LIMIT 5`, yr, roundNumber, yr);
  const body = top.map((t, i) => `${i + 1}. ${t.name} — ${t.pts} pts`).join('\n');
  db.prepare('INSERT OR IGNORE INTO power_ranking_shows (season, round_number, body) VALUES (?,?,?)').run(yr, roundNumber, body);
  return {
    season: yr,
    round: roundNumber,
    top
  };
}
