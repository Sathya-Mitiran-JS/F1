import { marketValue, teamStrength } from './negotiations.js';
import { batchMinorGenerate, templateBlurb, strHash, seededPick } from '../ai/tiering.js';
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
const curYear = db => Number((get(db, 'SELECT year FROM seasons WHERE is_current = 1') ?? {}).year);
function constructorsPoints(db, teamId, year) {
  return Number(get(db, `
    SELECT COALESCE(SUM(sr.points), 0) pts FROM driver_team_history dth
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?))
    WHERE dth.team_id = ? AND dth.season = ?`, year, teamId, year)?.pts ?? 0);
}
function constructorsRank(db, teamId, year) {
  const rows = all(db, `
    SELECT dth.team_id, COALESCE(SUM(sr.points),0) pts FROM driver_team_history dth
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?))
    WHERE dth.season = ? GROUP BY dth.team_id ORDER BY pts DESC`, year, year);
  const i = rows.findIndex(r => Number(r.team_id) === Number(teamId));
  return i >= 0 ? {
    rank: i + 1,
    of: rows.length
  } : null;
}
function teamSide(db, teamId) {
  const t = get(db, 'SELECT id, name, color_primary, epithet FROM teams WHERE id = ?', teamId);
  if (!t) return null;
  const ta = get(db, 'SELECT * FROM team_attributes WHERE team_id = ?', teamId) ?? {};
  const cur = curYear(db);
  const drivers = all(db, `SELECT d.id, d.name FROM driver_team_history dth JOIN drivers d ON d.id = dth.driver_id
    WHERE dth.team_id = ? AND dth.season = ?`, teamId, cur).map(d => ({
    id: d.id,
    name: d.name,
    market_value: marketValue(db, d.id)
  }));
  const {
    strength,
    prestige
  } = teamStrength(db, teamId);
  const recent = Number(get(db, `
    SELECT COALESCE(SUM(sr.points),0) pts FROM session_results sr
    WHERE sr.session_type IN ('race','sprint') AND sr.driver_id IN (
      SELECT driver_id FROM driver_team_history WHERE team_id = ? AND season = ?)
    AND sr.race_weekend_id IN (
      SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?)
      ORDER BY round_number DESC LIMIT 5)`, teamId, cur, cur)?.pts ?? 0);
  const history = [];
  for (let y = cur - 4; y <= cur; y++) {
    const r = constructorsRank(db, teamId, y);
    history.push({
      season: y,
      points: constructorsPoints(db, teamId, y),
      rank: r?.rank ?? null
    });
  }
  return {
    team_id: t.id,
    name: t.name,
    color: t.color_primary,
    epithet: t.epithet,
    status: ta.status ?? 'active',
    departments: {
      aero: ta.aero,
      strategy: ta.strategy,
      pit_crew: ta.pit_crew,
      engineering: ta.engineering,
      budget: ta.budget,
      reliability: Math.round((Number(ta.engine_reliability ?? 88) + Number(ta.gearbox_reliability ?? 90) + Number(ta.electronics_reliability ?? 92)) / 3)
    },
    car_strength: strength,
    prestige,
    morale: ta.morale,
    drivers,
    recent_form_points: recent,
    constructors_history: history
  };
}
export function teamCompare(db, teamId, rivalId) {
  const a = teamSide(db, Number(teamId));
  const b = teamSide(db, Number(rivalId));
  if (!a || !b) return null;
  const deptKeys = ['aero', 'strategy', 'pit_crew', 'engineering', 'budget', 'reliability'];
  const edges = deptKeys.map(k => ({
    dept: k,
    a: a.departments[k],
    b: b.departments[k],
    leader: Number(a.departments[k] ?? 0) === Number(b.departments[k] ?? 0) ? 'tie' : Number(a.departments[k] ?? 0) > Number(b.departments[k] ?? 0) ? 'a' : 'b'
  }));
  return {
    a,
    b,
    department_edges: edges
  };
}
const EPITHET_POOLS = {
  champions: ['The Benchmark', 'Kings of the Grid', 'The Standard-Setters', 'The Untouchables'],
  risers: ['The Comeback Kids', 'The Fast Risers', 'The Surprise Package', 'On the Charge'],
  fallers: ['The Fallen Giants', 'In the Doldrums', 'Chasing Former Glories', 'The Slump'],
  midfield: ['The Midfield Grafters', 'Best of the Rest Hopefuls', 'The Nearly Team', 'Steady Hands'],
  backmarker: ['The Plucky Underdogs', 'Fighting for Scraps', 'The Backmarker Battlers', 'Against the Odds'],
  moneyed: ['Budget Kings', 'The Big Spenders', 'The War Chest', 'Money Talks']
};
function epithetSituation(db, teamId, year) {
  const thisRank = constructorsRank(db, teamId, year)?.rank ?? 99;
  const prevRank = constructorsRank(db, teamId, year - 1)?.rank ?? thisRank;
  const of = constructorsRank(db, teamId, year)?.of ?? 12;
  const ta = get(db, 'SELECT budget FROM team_attributes WHERE team_id = ?', teamId) ?? {};
  let key = 'midfield';
  if (thisRank === 1) key = 'champions';else if (prevRank - thisRank >= 3) key = 'risers';else if (thisRank - prevRank >= 3) key = 'fallers';else if (thisRank >= of - 1) key = 'backmarker';else if (Number(ta.budget ?? 0) >= 85 && thisRank > 3) key = 'moneyed';
  return {
    key,
    thisRank,
    prevRank,
    of,
    budget: Number(ta.budget ?? 0)
  };
}
export async function generateTeamEpithets(db, season, {
  force = false
} = {}) {
  const year = Number(season) || curYear(db);
  if (!force && get(db, 'SELECT 1 FROM team_epithet_done WHERE season = ?', year)) {
    return {
      season: year,
      skipped: true
    };
  }
  const teams = all(db, `SELECT t.id, t.name FROM teams t
    LEFT JOIN team_attributes ta ON ta.team_id = t.id
    WHERE COALESCE(ta.status,'active') != 'eliminated'`);
  const events = [];
  const fallbacks = new Map();
  for (const t of teams) {
    const sit = epithetSituation(db, t.id, year);
    const seed = strHash(t.name) + year;
    const fb = seededPick(EPITHET_POOLS[sit.key], seed);
    fallbacks.set(t.id, fb);
    events.push({
      id: t.id,
      facts: `Team ${t.name}: finished P${sit.thisRank} of ${sit.of} in ${year} (was P${sit.prevRank} the year before), budget ${sit.budget}/100. Give a punchy 2-4 word nickname capturing their ${year} identity. Return ONLY the nickname.`
    });
  }
  const results = await batchMinorGenerate(db, {
    kind: 'team_epithets',
    refId: year,
    intro: 'Each item is a Formula 1 team and its season. Output a short punchy nickname for each.',
    events,
    wordsEach: 5,
    fallback: e => fallbacks.get(e.id)
  });
  let n = 0;
  for (const t of teams) {
    let ep = (results.get(t.id) || fallbacks.get(t.id) || '').replace(/^["'\s]+|["'.\s]+$/g, '').split('\n')[0].slice(0, 40);
    if (!ep) ep = fallbacks.get(t.id);
    db.prepare('UPDATE teams SET epithet = ? WHERE id = ?').run(ep, t.id);
    n++;
  }
  db.prepare('INSERT OR IGNORE INTO team_epithet_done (season) VALUES (?)').run(year);
  return {
    season: year,
    updated: n
  };
}
export function resetTeamEpithets(db) {
  db.prepare('DELETE FROM team_epithet_done').run();
}
