import { applyDiscreteEffect } from './perception.js';
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
function strHash(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < String(s).length; i++) {
    h ^= String(s).charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
const guard = (db, table) => db.exec(`CREATE TABLE IF NOT EXISTS ${table} (season INTEGER PRIMARY KEY)`);
const done = (db, table, yr) => !!get(db, `SELECT 1 FROM ${table} WHERE season = ?`, yr);
const markDone = (db, table, yr) => db.prepare(`INSERT OR IGNORE INTO ${table} (season) VALUES (?)`).run(yr);
const curYear = db => Number((get(db, 'SELECT year FROM seasons WHERE is_current = 1') ?? {}).year);
const SPONSOR_POOL = {
  title: ['Aramco', 'Oracle', 'Petronas', 'Rolex', 'AWS', 'Qualcomm', 'Santander', 'DHL'],
  primary: ['Shell', 'Pirelli', 'Bose', 'Puma', 'Tommy Hilfiger', 'Kaspersky', 'Cognizant', 'Zoom'],
  secondary: ['Acronis', 'Bybit', 'Lenovo', 'Crypto.com', 'MoneyGram', 'VISA', 'Globant', 'Tezos']
};
export function seedSponsors(db) {
  let n = 0;
  const teams = all(db, `SELECT t.id, t.name FROM teams t LEFT JOIN team_attributes ta ON ta.team_id = t.id
    WHERE COALESCE(ta.status,'active') != 'eliminated'`);
  for (const t of teams) {
    if (get(db, 'SELECT 1 FROM sponsor_seed_done WHERE team_id = ?', t.id)) continue;
    const seed = strHash(t.name);
    const tiers = [['title', 30, 1.2, 3.0], ['primary', 14, 0.5, 1.2], ['secondary', 7, 0.2, 0.5]];
    for (const [tier, base, perWin, perPod] of tiers) {
      const pool = SPONSOR_POOL[tier];
      const name = pool[hash(seed + tier.length) % pool.length];
      try {
        db.prepare(`INSERT INTO sponsors (team_id, sponsor_name, tier, revenue_base, revenue_per_win, revenue_per_podium, since_season)
          VALUES (?,?,?,?,?,?,?)`).run(t.id, name, tier, base, perWin, perPod, curYear(db));
        n++;
      } catch {}
    }
    db.prepare('INSERT OR IGNORE INTO sponsor_seed_done (team_id) VALUES (?)').run(t.id);
  }
  return n;
}
export function applySponsorRevenue(db, completedYear) {
  const yr = Number(completedYear);
  guard(db, 'sponsor_rev_done');
  if (done(db, 'sponsor_rev_done', yr)) return {
    skipped: true
  };
  const report = [];
  const teams = all(db, `SELECT t.id, t.name FROM teams t LEFT JOIN team_attributes ta ON ta.team_id = t.id
    WHERE COALESCE(ta.status,'active') != 'eliminated'`);
  for (const t of teams) {
    const sponsors = all(db, 'SELECT * FROM sponsors WHERE team_id = ?', t.id);
    if (!sponsors.length) continue;
    const perf = get(db, `SELECT
      SUM(CASE WHEN sr.finishing_position=1 AND sr.session_type='race' THEN 1 ELSE 0 END) wins,
      SUM(CASE WHEN sr.finishing_position<=3 AND sr.finishing_position IS NOT NULL AND sr.session_type='race' THEN 1 ELSE 0 END) pods
      FROM session_results sr JOIN driver_team_history dth ON dth.driver_id=sr.driver_id AND dth.season=?
      WHERE dth.team_id=? AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))`, yr, t.id, yr) ?? {};
    const wins = Number(perf.wins ?? 0),
      pods = Number(perf.pods ?? 0);
    const pop = Number(get(db, `SELECT AVG(dp.fan_popularity) a FROM driver_profiles dp
      JOIN driver_team_history dth ON dth.driver_id=dp.driver_id AND dth.season=? WHERE dth.team_id=?`, yr, t.id)?.a ?? 55);
    const expo = 0.8 + (pop - 55) / 100;
    const revenue = sponsors.reduce((s, sp) => s + (Number(sp.revenue_base) + wins * Number(sp.revenue_per_win) + pods * Number(sp.revenue_per_podium)) * expo, 0);
    const budgetGain = clamp(Math.round(revenue / 12), 0, 8);
    db.prepare('UPDATE team_attributes SET budget = MIN(100, budget + ?), development_points = development_points + ? WHERE team_id = ?').run(budgetGain, Math.round(revenue * 0.4), t.id);
    report.push({
      team: t.name,
      revenue_m: Math.round(revenue),
      budget_gain: budgetGain
    });
  }
  markDone(db, 'sponsor_rev_done', yr);
  return {
    season: yr,
    report
  };
}
export function applyInjuriesAndRecovery(db, completedYear) {
  const yr = Number(completedYear);
  guard(db, 'injury_done');
  if (done(db, 'injury_done', yr)) return {
    skipped: true
  };
  const report = {
    recovered: [],
    injured: []
  };
  for (const d of all(db, 'SELECT driver_id FROM driver_profiles WHERE injured_season IS NOT NULL AND injured_season < ?', yr)) {
    db.prepare('UPDATE driver_profiles SET fitness = 100, injured_season = NULL, injured_until_round = NULL WHERE driver_id = ?').run(d.driver_id);
    report.recovered.push(d.driver_id);
  }
  const crashers = all(db, `SELECT sr.driver_id, COUNT(*) crashes FROM session_results sr
    WHERE sr.session_type='race' AND sr.dnf=1 AND (sr.dnf_reason LIKE '%rash%' OR sr.dnf_reason LIKE '%ollision%' OR sr.dnf_reason LIKE '%ccident%')
    AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))
    GROUP BY sr.driver_id`, yr);
  for (const c of crashers) {
    const seed = hash(Number(c.driver_id) * 131 + yr);
    const chance = Math.min(0.5, Number(c.crashes) * 0.14);
    if (seed % 1000 / 1000 < chance) {
      const fitness = 55 + seed % 25;
      const recoverRounds = 2 + seed % 3;
      db.prepare('UPDATE driver_profiles SET fitness = ?, injured_season = ?, injured_until_round = ? WHERE driver_id = ?').run(fitness, yr + 1, recoverRounds, Number(c.driver_id));
      const name = get(db, 'SELECT name FROM drivers WHERE id = ?', c.driver_id)?.name;
      db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json)
        VALUES (?,?,?,?,?,?,?)`).run(yr, 'formula1', 'controversy', `${name} carrying an injury after a heavy season`, `${name} is nursing an injury sustained in a crash and will not be at full fitness for the opening rounds of ${yr + 1}. The team expect a recovery within ${recoverRounds} races.`, 3, JSON.stringify([Number(c.driver_id)]));
      report.injured.push({
        driver_id: Number(c.driver_id),
        fitness,
        recover_rounds: recoverRounds
      });
    }
  }
  markDone(db, 'injury_done', yr);
  return {
    season: yr,
    ...report
  };
}
export function getFitnessPenalty(db, driverId, roundNumber) {
  const p = get(db, 'SELECT fitness, injured_until_round FROM driver_profiles WHERE driver_id = ?', Number(driverId));
  if (!p || Number(p.fitness) >= 100) return 0;
  if (p.injured_until_round != null && roundNumber != null && roundNumber > Number(p.injured_until_round)) return 0;
  return (100 - Number(p.fitness)) * 0.03;
}
export function applyRegulationReset(db, newSeason) {
  const yr = Number(newSeason);
  const s = get(db, 'SELECT id, reg_reset, reg_era FROM seasons WHERE year = ?', yr);
  if (!s || !s.reg_reset) return {
    applied: false
  };
  guard(db, 'reg_done');
  if (done(db, 'reg_done', yr)) return {
    skipped: true
  };
  const teams = all(db, `SELECT ta.team_id, t.name FROM team_attributes ta JOIN teams t ON t.id=ta.team_id
    WHERE COALESCE(ta.status,'active') != 'eliminated'`);
  const report = [];
  for (const t of teams) {
    const seed = hash(t.team_id * 977 + yr);
    const swing = (seed % 200 / 100 - 1) * 1.1;
    db.prepare('UPDATE team_attributes SET performance_delta = MAX(-1.2, MIN(1.2, performance_delta * 0.4 + ?)) WHERE team_id = ?').run(swing, t.team_id);
    report.push({
      team: t.name,
      swing: Math.round(swing * 100) / 100
    });
  }
  db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance)
    VALUES (?,?,?,?,?,?)`).run(yr, 'formula1', 'technical', `New regulations for ${yr}: the pecking order is up for grabs`, `Sweeping rule changes${s.reg_era ? ` usher in the ${s.reg_era} era` : ''}. Some teams have nailed the new formula, others have stumbled — the grid order looks very different heading into ${yr}.`, 5);
  markDone(db, 'reg_done', yr);
  return {
    applied: true,
    era: s.reg_era,
    report
  };
}
export function setRegulationEra(db, season, era) {
  db.prepare('UPDATE seasons SET reg_reset = 1, reg_era = ? WHERE year = ?').run(era ?? `${season} regulations`, Number(season));
  return {
    ok: true,
    season: Number(season),
    era
  };
}
export function detectFarewellTours(db, season) {
  const yr = Number(season);
  guard(db, 'farewell_done');
  if (done(db, 'farewell_done', yr)) return {
    skipped: true
  };
  const flagged = [];
  const drivers = all(db, `SELECT d.id, d.name, d.date_of_birth dob, dp.farewell_tour
    FROM drivers d JOIN driver_profiles dp ON dp.driver_id = d.id
    JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?
    WHERE d.retired_season IS NULL`, yr);
  for (const d of drivers) {
    if (d.farewell_tour) continue;
    const age = d.dob ? yr - new Date(d.dob).getFullYear() : 0;
    const endsSoon = get(db, `SELECT MAX(end_season) e FROM driver_contracts WHERE driver_id = ? AND status = 'active'`, d.id)?.e;
    const lastDeal = endsSoon != null && Number(endsSoon) <= yr + 1;
    if (age >= 37 && lastDeal && hash(d.id * 61 + yr) % 100 < 70) {
      db.prepare('UPDATE driver_profiles SET farewell_tour = 1, farewell_start_season = ? WHERE driver_id = ?').run(yr, d.id);
      const wins = Number(get(db, 'SELECT total_wins w FROM career_stats_precomputed WHERE driver_id = ?', d.id)?.w ?? 0);
      db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json)
        VALUES (?,?,?,?,?,?,?)`).run(yr, 'formula1', 'driver_spotlight', `${d.name} to bow out: a farewell season begins`, `At ${age}, ${d.name} embarks on a final campaign — ${wins} career wins and a place in the sport's story. Expect tributes at every circuit as the paddock says goodbye.`, 4, JSON.stringify([d.id]));
      flagged.push({
        driver_id: d.id,
        name: d.name,
        age
      });
    }
  }
  markDone(db, 'farewell_done', yr);
  return {
    season: yr,
    flagged
  };
}
const ESPORTS_LINES = ['{name} clinched a virtual GP win in the F1 Esports Pro Series overnight — bragging rights secured in the sim world.', '{name} streamed an iRacing endurance run to tens of thousands of fans, showing the lighter side of a race driver.', '{name} finished runner-up in a celebrity sim-racing invitational, narrowly beaten on the last lap.', '{name} topped the online time-trial leaderboard this week, proving the hand-eye coordination is still razor-sharp.'];
export function generateEsportsNews(db, season) {
  const yr = Number(season);
  guard(db, 'esports_done');
  if (done(db, 'esports_done', yr)) return {
    skipped: true
  };
  const drivers = all(db, `SELECT DISTINCT d.id, d.name FROM drivers d
    JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?`, yr);
  let n = 0;
  for (const d of drivers) {
    const seed = hash(d.id * 313 + yr);
    if (seed % 100 < 22) {
      const line = ESPORTS_LINES[seed % ESPORTS_LINES.length].replace('{name}', d.name);
      db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json)
        VALUES (?,?,?,?,?,?,?)`).run(yr, 'motorsport', 'driver_spotlight', `${d.name} shines in the sim world`, line, 1, JSON.stringify([d.id]));
      n++;
    }
  }
  markDone(db, 'esports_done', yr);
  return {
    season: yr,
    posts: n
  };
}
export function setSetupBias(db, weekendId, bias) {
  if (!['dry', 'balanced', 'wet'].includes(bias)) throw new Error('bias must be dry | balanced | wet');
  db.prepare('UPDATE race_weekends SET setup_bias = ? WHERE id = ?').run(bias, Number(weekendId));
  return {
    ok: true,
    weekend_id: Number(weekendId),
    setup_bias: bias
  };
}
export function setupWetMultiplier(bias, weather) {
  if (!bias || bias === 'balanced') return 1.0;
  const raining = weather === 'wet' || weather === 'mixed';
  if (bias === 'wet') return raining ? 1.25 : 0.9;
  if (bias === 'dry') return raining ? 0.75 : 1.1;
  return 1.0;
}
