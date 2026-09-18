import { earnedSignature } from './race-reaction-context.js';
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ATTRS = ['qualifying_pace', 'race_pace', 'tyre_management', 'wet_weather', 'aggression', 'consistency', 'adaptability', 'starts', 'defending', 'overtaking', 'racecraft', 'pressure_handling', 'clutch_factor', 'mechanical_sympathy'];
const curYear = db => Number((get(db, 'SELECT year FROM seasons WHERE is_current = 1') ?? {}).year);
export function legacyScore(db, driverId) {
  const c = get(db, 'SELECT world_championships wc, total_wins w, total_podiums p, total_poles pl, total_points pts, total_race_starts st FROM career_stats_precomputed WHERE driver_id = ?', driverId) ?? {};
  const rivalIntensity = Number(get(db, 'SELECT COALESCE(MAX(tension),0) t FROM driver_relationships WHERE (driver_a_id=? OR driver_b_id=?) AND rel_type IN (\'rivalry\',\'conflict\')', driverId, driverId)?.t ?? 0);
  const achievements = Number(get(db, 'SELECT COUNT(*) n FROM achievements WHERE driver_id=?', driverId)?.n ?? 0);
  const hof = get(db, 'SELECT 1 FROM hall_of_fame WHERE driver_id=?', driverId) ? 1 : 0;
  const parts = {
    championships: Number(c.wc ?? 0) * 120,
    wins: Number(c.w ?? 0) * 8,
    podiums: Number(c.p ?? 0) * 2.5,
    poles: Number(c.pl ?? 0) * 2,
    rivalry_weight: Math.round(rivalIntensity * 1.5),
    iconic_moments: achievements * 6,
    hall_of_fame: hof * 80
  };
  const score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0));
  return {
    score,
    breakdown: parts
  };
}
export function signatureTrait(db, driverId) {
  const earned = earnedSignature(db, driverId);
  if (earned) return earned;
  const me = get(db, 'SELECT * FROM driver_attributes WHERE driver_id = ?', driverId);
  if (!me) return null;
  const league = all(db, 'SELECT * FROM driver_attributes');
  let best = null;
  for (const a of ATTRS) {
    const v = Number(me[a]);
    const below = league.filter(x => Number(x[a]) < v).length;
    const pct = Math.round(below / Math.max(1, league.length - 1) * 100);
    if (!best || pct > best.percentile || pct === best.percentile && v > best.value) best = {
      attr: a,
      value: v,
      percentile: pct
    };
  }
  const NAMES = {
    qualifying_pace: 'The Qualifier',
    race_pace: 'Race Pace Machine',
    tyre_management: 'Tyre Whisperer',
    wet_weather: 'Rainmaster',
    aggression: 'The Aggressor',
    consistency: 'Mr Consistent',
    adaptability: 'The Chameleon',
    starts: 'Launch Specialist',
    defending: 'The Wall',
    overtaking: 'The Overtaker',
    racecraft: 'Racecraft Genius',
    pressure_handling: 'Ice in the Veins',
    clutch_factor: 'Mr Clutch',
    mechanical_sympathy: 'Machine Sympathiser'
  };
  const descs = {
    The_Overtaker: 'lethal on the brakes, makes moves stick where others wouldn’t dare'
  };
  return {
    name: NAMES[best.attr] || best.attr,
    attr: best.attr,
    value: best.value,
    percentile: best.percentile,
    blurb: `Ranks in the top ${100 - best.percentile}% of the grid for ${best.attr.replace(/_/g, ' ')} — the defining edge of their game.`
  };
}
export function circuitAffinity(db, driverId) {
  const rows = all(db, `SELECT t.name track, t.id track_id,
      AVG(CASE WHEN sr.dnf=0 THEN sr.finishing_position END) avg_finish,
      COUNT(*) races, SUM(CASE WHEN sr.finishing_position=1 THEN 1 ELSE 0 END) wins,
      SUM(CASE WHEN sr.finishing_position<=3 AND sr.finishing_position IS NOT NULL THEN 1 ELSE 0 END) podiums
    FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN tracks t ON t.id=rw.track_id
    WHERE sr.driver_id=? AND sr.session_type='race' GROUP BY t.id HAVING races>=1 ORDER BY avg_finish`, driverId);
  return rows.map(r => ({
    track: r.track,
    track_id: r.track_id,
    races: r.races,
    wins: r.wins,
    podiums: r.podiums,
    avg_finish: r.avg_finish != null ? Math.round(r.avg_finish * 10) / 10 : null,
    affinity: r.avg_finish != null ? Math.round(clamp((21 - r.avg_finish) / 20 * 100, 0, 100)) : 30
  }));
}
export function careerPrediction(db, driverId) {
  const hist = all(db, 'SELECT season, race_pace, qualifying_pace, consistency FROM driver_attribute_history WHERE driver_id=? ORDER BY season', driverId);
  const dob = get(db, 'SELECT date_of_birth d FROM drivers WHERE id=?', driverId)?.d;
  const cur = curYear(db);
  let age = 28;
  if (dob) {
    const d = new Date(dob);
    const midSeason = new Date(cur, 6, 1);
    let a = cur - d.getFullYear();
    if (midSeason.getMonth() < d.getMonth() || midSeason.getMonth() === d.getMonth() && midSeason.getDate() < d.getDate()) {
      a--;
    }
    age = a;
  }
  const recent = hist.slice(-3);
  const trend = recent.length >= 2 ? (Number(recent[recent.length - 1].race_pace) - Number(recent[0].race_pace)) / (recent.length - 1) : 0;
  const ageAdj = age <= 24 ? 1.5 : age <= 30 ? 0.8 : age <= 33 ? 0 : -1.6;
  const proj = [];
  let base = hist.length ? Number(hist[hist.length - 1].race_pace) : 75;
  for (let i = 1; i <= 3; i++) {
    base = clamp(base + trend * 0.5 + ageAdj, 40, 99);
    proj.push({
      season: cur + i,
      projected_race_pace: Math.round(base)
    });
  }
  const outlook = ageAdj > 0.5 ? 'Still improving — best years ahead' : ageAdj < -0.5 ? 'Past peak — experience over raw pace now' : 'At their peak';
  return {
    age,
    trend: Math.round(trend * 10) / 10,
    outlook,
    projection: proj,
    note: 'Projection off attribute history + age curve — not a guarantee.'
  };
}
export function crossroads(db, driverId) {
  const points = [];
  const seats = all(db, 'SELECT season, team_id, (SELECT name FROM teams WHERE id=team_id) team FROM driver_team_history WHERE driver_id=? ORDER BY season', driverId);
  for (let i = 1; i < seats.length; i++) if (seats[i].team_id !== seats[i - 1].team_id) points.push({
    season: seats[i].season,
    type: 'transfer',
    label: `Moved to ${seats[i].team}`,
    weight: 3
  });
  const cb = get(db, `SELECT rw.season_id, s.year, t.name track, sr.grid_position gp, sr.finishing_position fp, (sr.grid_position - sr.finishing_position) gain
    FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id JOIN tracks t ON t.id=rw.track_id
    WHERE sr.driver_id=? AND sr.dnf=0 AND sr.grid_position IS NOT NULL ORDER BY gain DESC LIMIT 1`, driverId);
  if (cb && cb.gain >= 6) points.push({
    season: cb.year,
    type: 'comeback',
    label: `Charged from P${cb.gp} to P${cb.fp} at ${cb.track}`,
    weight: 4
  });
  const dnf = get(db, `SELECT s.year, t.name track, sr.dnf_reason FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id JOIN tracks t ON t.id=rw.track_id
    WHERE sr.driver_id=? AND sr.dnf=1 AND (sr.dnf_reason LIKE '%rash%' OR sr.dnf_reason LIKE '%ollision%') ORDER BY rw.round_number DESC LIMIT 1`, driverId);
  if (dnf) points.push({
    season: dnf.year,
    type: 'setback',
    label: `A costly retirement at ${dnf.track} (${dnf.dnf_reason})`,
    weight: 3
  });
  return points.sort((a, b) => a.season - b.season);
}
export function mentorArcs(db, driverId) {
  return all(db, `SELECT CASE WHEN driver_a_id=? THEN driver_b_id ELSE driver_a_id END other, rel_type, chemistry, respect, since_season,
      (SELECT name FROM drivers WHERE id=CASE WHEN driver_a_id=? THEN driver_b_id ELSE driver_a_id END) other_name
    FROM driver_relationships WHERE (driver_a_id=? OR driver_b_id=?) AND (rel_type='mentor' OR (rel_type='friendship' AND respect>=75))`, driverId, driverId, driverId, driverId).map(r => ({
    other_id: r.other,
    other_name: r.other_name,
    type: r.rel_type === 'mentor' ? 'mentorship' : 'close bond',
    chemistry: r.chemistry,
    respect: r.respect,
    since: r.since_season
  }));
}
export function warRoom(db, teamId, season) {
  const yr = Number(season) || curYear(db);
  const logged = get(db, 'SELECT * FROM team_dev_log WHERE team_id=? AND season=?', teamId, yr);
  const ta = get(db, 'SELECT * FROM team_attributes WHERE team_id=?', teamId) ?? {};
  const src = logged ?? {
    aero: ta.aero,
    engineering: ta.engineering,
    strategy: ta.strategy,
    pit_crew: ta.pit_crew,
    reliability: Math.round((Number(ta.engine_reliability ?? 88) + Number(ta.gearbox_reliability ?? 90) + Number(ta.electronics_reliability ?? 92)) / 3)
  };
  const keys = ['aero', 'engineering', 'strategy', 'pit_crew', 'reliability'];
  const total = keys.reduce((s, k) => s + Number(src[k] ?? 0), 0) || 1;
  return {
    season: yr,
    allocation: keys.map(k => ({
      dept: k,
      value: Number(src[k] ?? 0),
      pct: Math.round(Number(src[k] ?? 0) / total * 100)
    })),
    development_points: Number(ta.development_points ?? 0)
  };
}
export function teamChemistry(db, teamId) {
  const cur = curYear(db);
  const drivers = all(db, 'SELECT driver_id FROM driver_team_history WHERE team_id=? AND season<=? ORDER BY season DESC LIMIT 2', teamId, cur).map(r => r.driver_id);
  if (drivers.length < 2) return null;
  const rel = get(db, `SELECT chemistry, respect, tension, rel_type FROM driver_relationships
    WHERE (driver_a_id=? AND driver_b_id=?) OR (driver_a_id=? AND driver_b_id=?) LIMIT 1`, drivers[0], drivers[1], drivers[1], drivers[0]);
  const names = drivers.map(d => get(db, 'SELECT name FROM drivers WHERE id=?', d)?.name);
  if (!rel) return {
    drivers: names,
    chemistry: 40,
    respect: 60,
    tension: 30,
    verdict: 'A professional, businesslike pairing.'
  };
  const verdict = rel.tension >= 70 ? 'Simmering tension — a garage on edge.' : rel.chemistry >= 50 ? 'A genuinely strong partnership.' : 'Cordial, if not close.';
  return {
    drivers: names,
    chemistry: rel.chemistry,
    respect: rel.respect,
    tension: rel.tension,
    type: rel.rel_type,
    verdict
  };
}
export function strategyIdentity(db, teamId) {
  const cur = curYear(db);
  const rows = all(db, `SELECT ld.pit_stop, ld.driver_id FROM lap_data ld
    JOIN driver_team_history dth ON dth.driver_id=ld.driver_id AND dth.season=?
    WHERE dth.team_id=? `, cur, teamId);
  const stops = rows.filter(r => r.pit_stop).length;
  const drivers = new Set(rows.map(r => r.driver_id)).size || 1;
  const avgStops = stops / Math.max(1, drivers);
  const aggression = clamp(Math.round(avgStops / 3 * 100), 10, 100);
  return {
    pit_aggression: aggression,
    avg_stops_per_driver: Math.round(avgStops * 10) / 10,
    identity: aggression >= 66 ? 'Aggressive — thrives on undercuts and reactive calls' : aggression >= 40 ? 'Balanced — plays the percentages' : 'Conservative — track position over risk',
    sample: rows.length
  };
}
export function teamFinancials(db, teamId) {
  const cur = curYear(db);
  const sponsors = all(db, 'SELECT tier, revenue_base FROM sponsors WHERE team_id=?', teamId);
  const sponsorRev = sponsors.reduce((s, x) => s + Number(x.revenue_base), 0);
  const ta = get(db, 'SELECT budget FROM team_attributes WHERE team_id=?', teamId) ?? {};
  const rankRow = all(db, `SELECT dth.team_id, COALESCE(SUM(sr.points),0) pts FROM driver_team_history dth
    LEFT JOIN session_results sr ON sr.driver_id=dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))
    WHERE dth.season=? GROUP BY dth.team_id ORDER BY pts DESC`, cur, cur);
  const rank = rankRow.findIndex(r => Number(r.team_id) === Number(teamId)) + 1;
  const prize = rank > 0 ? Math.round(150 - (rank - 1) * 9) : 40;
  const salaryCost = Math.round(Number(all(db, `SELECT COALESCE(SUM(dc.salary_m),0) s FROM driver_contracts dc WHERE dc.team_id=? AND dc.status='active'`, teamId)[0]?.s ?? 0));
  return {
    sponsor_tiers: sponsors,
    sponsor_revenue_m: Math.round(sponsorRev),
    prize_money_m: prize,
    total_revenue_m: Math.round(sponsorRev + prize),
    driver_salary_cost_m: salaryCost,
    budget_rating: Number(ta.budget ?? 0),
    constructors_rank: rank || null
  };
}
export function teamLegacy(db, teamId) {
  const titles = all(db, `SELECT season FROM season_awards WHERE award_key='constructors_champion' AND team_id=? ORDER BY season`, teamId).map(r => r.season);
  const seasons = all(db, `SELECT s.year, COALESCE(SUM(sr.points),0) pts,
      SUM(CASE WHEN sr.finishing_position=1 AND sr.session_type='race' THEN 1 ELSE 0 END) wins
    FROM driver_team_history dth JOIN seasons s ON s.year=dth.season
    LEFT JOIN session_results sr ON sr.driver_id=dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=s.id)
    WHERE dth.team_id=? GROUP BY s.year ORDER BY s.year`, teamId);
  return {
    constructors_titles: titles.length,
    title_seasons: titles,
    timeline: seasons.map(s => ({
      season: s.year,
      points: s.pts,
      wins: s.wins,
      champion: titles.includes(s.year)
    }))
  };
}
export function dynastyTracker(db) {
  const champs = all(db, `SELECT s.year, (SELECT dth.team_id FROM driver_team_history dth
      LEFT JOIN session_results sr ON sr.driver_id=dth.driver_id AND sr.session_type IN ('race','sprint')
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=s.id)
      WHERE dth.season=s.year GROUP BY dth.team_id ORDER BY COALESCE(SUM(sr.points),0) DESC LIMIT 1) team_id
    FROM seasons s WHERE s.locked=1 ORDER BY s.year`);
  const dyn = [];
  let run = null;
  for (const c of champs) {
    if (run && run.team_id === c.team_id) {
      run.end = c.year;
      run.seasons++;
    } else {
      if (run && run.seasons >= 2) dyn.push(run);
      run = {
        team_id: c.team_id,
        start: c.year,
        end: c.year,
        seasons: 1
      };
    }
  }
  if (run && run.seasons >= 2) dyn.push(run);
  return dyn.map(d => ({
    ...d,
    team: get(db, 'SELECT name FROM teams WHERE id=?', d.team_id)?.name,
    label: `${d.seasons}-season reign (${d.start}–${d.end})`
  }));
}
export function rivalryStandings(db, season) {
  const yr = Number(season) || curYear(db);
  const rels = all(db, `SELECT driver_a_id a, driver_b_id b, tension, rel_type FROM driver_relationships WHERE rel_type IN ('rivalry','conflict','teammate_chemistry') ORDER BY tension DESC`);
  const out = [];
  for (const r of rels.slice(0, 20)) {
    const pa = Number(get(db, `SELECT COALESCE(SUM(points),0) p FROM session_results WHERE driver_id=? AND session_type IN ('race','sprint') AND race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))`, r.a, yr)?.p ?? 0);
    const pb = Number(get(db, `SELECT COALESCE(SUM(points),0) p FROM session_results WHERE driver_id=? AND session_type IN ('race','sprint') AND race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))`, r.b, yr)?.p ?? 0);
    if (pa === 0 && pb === 0) continue;
    out.push({
      a: get(db, 'SELECT name FROM drivers WHERE id=?', r.a)?.name,
      a_id: r.a,
      a_pts: pa,
      b: get(db, 'SELECT name FROM drivers WHERE id=?', r.b)?.name,
      b_id: r.b,
      b_pts: pb,
      margin: Math.abs(pa - pb),
      tension: r.tension,
      heat: Math.round(clamp(r.tension - Math.abs(pa - pb) * 0.5, 0, 100))
    });
  }
  return out.sort((x, y) => y.heat - x.heat).slice(0, 10);
}
export function h2hProbability(db, aId, bId) {
  const cur = curYear(db);
  const rec = id => Number(get(db, `SELECT COALESCE(SUM(sr.points),0) p FROM session_results sr
    WHERE sr.driver_id=? AND sr.session_type IN ('race','sprint') AND sr.race_weekend_id IN (
      SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?) ORDER BY round_number DESC LIMIT 5)`, id, cur)?.p ?? 0);
  const car = id => Number(get(db, `SELECT world_championships*30 + total_wins*2 + total_podiums s FROM career_stats_precomputed WHERE driver_id=?`, id)?.s ?? 0);
  const h2h = all(db, `SELECT a.finishing_position afp, a.dnf ad, b.finishing_position bfp, b.dnf bd FROM session_results a
    JOIN session_results b ON b.race_weekend_id=a.race_weekend_id AND b.session_type='race' WHERE a.driver_id=? AND b.driver_id=? AND a.session_type='race'`, aId, bId);
  let aw = 0,
    bw = 0;
  for (const r of h2h) {
    const ap = r.ad ? 99 : r.afp ?? 98,
      bp = r.bd ? 99 : r.bfp ?? 98;
    if (ap < bp) aw++;else if (bp < ap) bw++;
  }
  const scoreA = rec(aId) * 0.5 + car(aId) * 0.3 + aw * 4 + 10;
  const scoreB = rec(bId) * 0.5 + car(bId) * 0.3 + bw * 4 + 10;
  const pa = scoreA / (scoreA + scoreB);
  return {
    a_id: aId,
    b_id: bId,
    a_name: get(db, 'SELECT name FROM drivers WHERE id=?', aId)?.name,
    b_name: get(db, 'SELECT name FROM drivers WHERE id=?', bId)?.name,
    a_win_pct: Math.round(pa * 100),
    b_win_pct: Math.round((1 - pa) * 100),
    h2h_record: `${aw}-${bw}`,
    recent_form: {
      a: rec(aId),
      b: rec(bId)
    }
  };
}
export function overtakeIndex(db) {
  return all(db, `SELECT t.name track, t.id track_id, COUNT(*) races,
      AVG(gains.pos_changes) avg_changes
    FROM tracks t JOIN race_weekends rw ON rw.track_id=t.id
    JOIN (SELECT sr.race_weekend_id, SUM(CASE WHEN sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL THEN ABS(sr.grid_position-sr.finishing_position) ELSE 0 END) pos_changes
          FROM session_results sr WHERE sr.session_type='race' GROUP BY sr.race_weekend_id) gains ON gains.race_weekend_id=rw.id
    GROUP BY t.id HAVING races>=1 ORDER BY avg_changes DESC`).map(r => ({
    track: r.track,
    track_id: r.track_id,
    races: r.races,
    overtakes_index: Math.round(Number(r.avg_changes || 0)),
    difficulty: r.avg_changes >= 60 ? 'Easy to pass' : r.avg_changes >= 35 ? 'Moderate' : 'Hard to pass'
  }));
}
