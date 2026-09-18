import { followerChange } from './universe/race-reaction-context.js';
import { extractRaceNoteEvents } from './race-note-events.js';
import { refreshRacecraftHighlights } from './universe/racecraft-highlights.js';
import { createHash } from 'node:crypto';
import { standings, rebuildVerifiedCareers } from './history.js';
import { getSeedPerception } from './universe/seed.js';
export const one = (db, q, ...p) => db.prepare(q).get(...p);
export const many = (db, q, ...p) => db.prepare(q).all(...p);
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function weekendInfo(db, id) {
  return one(db, `SELECT rw.*,s.year,s.locked season_locked,t.name track_name,t.circuit_name,t.circuit_length_km FROM race_weekends rw JOIN seasons s ON s.id=rw.season_id JOIN tracks t ON t.id=rw.track_id WHERE rw.id=?`, Number(id));
}
export function raceRows(db, id, type = 'race') {
  return many(db, `SELECT sr.*,d.name,d.number,d.short_name,t.name team,t.color_primary team_color FROM session_results sr JOIN drivers d ON d.id=sr.driver_id JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id LEFT JOIN driver_team_history h ON h.driver_id=d.id AND h.season=s.year LEFT JOIN teams t ON t.id=COALESCE(sr.team_id,h.team_id) WHERE sr.race_weekend_id=? AND sr.session_type=? ORDER BY COALESCE(sr.finishing_position,99),sr.id`, Number(id), type);
}
export function qualifyingRows(db, id) {
  const separate = raceRows(db, id, 'qualifying');
  const rows = separate.length ? separate : raceRows(db, id).filter(r => r.qualifying_position != null);
  return rows.map(r => ({
    ...r,
    position: r.qualifying_position,
    driver: r.name
  })).sort((a, b) => a.position - b.position);
}
export function initExperience(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS experience_meta(key TEXT PRIMARY KEY,value TEXT);
 CREATE TABLE IF NOT EXISTS session_timing(weekend_id INTEGER NOT NULL REFERENCES race_weekends(id),driver_id INTEGER NOT NULL REFERENCES drivers(id),session TEXT NOT NULL,lap_seconds REAL,sector1 INTEGER DEFAULT 0,sector2 INTEGER DEFAULT 0,sector3 INTEGER DEFAULT 0,PRIMARY KEY(weekend_id,driver_id,session));
 CREATE TABLE IF NOT EXISTS race_predictions(weekend_id INTEGER PRIMARY KEY REFERENCES race_weekends(id),winner_id INTEGER NOT NULL REFERENCES drivers(id),podium_json TEXT,confidence INTEGER,saved_at TEXT NOT NULL,model_json TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS story_refresh(driver_id INTEGER PRIMARY KEY REFERENCES drivers(id),race_count INTEGER,season INTEGER,updated_at TEXT);
 CREATE TABLE IF NOT EXISTS social_baselines(driver_id INTEGER PRIMARY KEY REFERENCES drivers(id),followers INTEGER NOT NULL);`);
  const add = (table, col, type) => {
    if (!one(db, `SELECT 1 FROM pragma_table_info('${table}') WHERE name=?`, col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  };
  add('race_weekends', 'entered_laps', 'INTEGER');
  if (!one(db, "SELECT 1 FROM experience_meta WHERE key='origins-v1'")) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`UPDATE race_weekends SET result_origin=CASE WHEN is_extrapolated=1 THEN 'simulation' ELSE 'played' END WHERE result_origin!='real' AND EXISTS(SELECT 1 FROM session_results r WHERE r.race_weekend_id=race_weekends.id AND r.session_type IN ('race','sprint'));`);
      const colors = {
        'Orion Motorsport': '#C491FF',
        'Cadillac': '#52C8E8',
        'Audi': '#FF5638',
        'Haas': '#E5EDF6',
        'AlphaTauri': '#829ABD',
        'Alfa Romeo': '#CC3159',
        'Kick Sauber': '#51E64C',
        'RB': '#728BFF'
      };
      for (const [name, color] of Object.entries(colors)) db.prepare('UPDATE teams SET color_primary=? WHERE name=?').run(color, name);
      db.prepare('INSERT INTO experience_meta VALUES(?,?)').run('origins-v1', new Date().toISOString());
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  const scoringFixes = normalizeGameScoring(db);
  if (scoringFixes.length) rebuildVerifiedCareers(db);
  syncExperience(db);
  if (scoringFixes.length) for (const d of many(db, 'SELECT driver_id FROM social_baselines')) refreshStory(db, d.driver_id, {
    force: true
  });
}
export function refreshStory(db, id, {
  force = false
} = {}) {
  const d = one(db, 'SELECT * FROM drivers WHERE id=?', Number(id));
  if (!d) return null;
  const rows = many(db, `SELECT sr.*,s.year,rw.round_number,rw.race_name,rw.result_origin FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id WHERE sr.driver_id=? AND sr.session_type='race' ORDER BY s.year,rw.round_number`, d.id);
  const current = one(db, 'SELECT * FROM seasons WHERE is_current=1');
  const seasonRows = rows.filter(r => r.year === current?.year),
    stamp = one(db, 'SELECT * FROM story_refresh WHERE driver_id=?', d.id);
  const count = seasonRows.length,
    last = seasonRows.at(-1),
    old = one(db, 'SELECT story FROM driver_career_story WHERE driver_id=?', d.id);
  if (!force && old?.story && stamp?.season === current?.year && Math.floor(count / 5) === Math.floor(stamp.race_count / 5) && !(count % 5 === 0 && one(db, 'SELECT story_hash FROM driver_career_story WHERE driver_id=?', d.id)?.story_hash !== digest(rows.map(r => [r.id, r.points, r.finishing_position])))) return {
    ...stamp,
    story: old.story
  };
  const career = one(db, 'SELECT * FROM career_stats_precomputed WHERE driver_id=?', d.id) ?? {};
  const standing = current ? standings(db, current.year).find(x => x.id === d.id) : null;
  const wins = seasonRows.filter(r => r.finishing_position === 1 && !r.dnf),
    pods = seasonRows.filter(r => r.finishing_position > 0 && r.finishing_position <= 3 && !r.dnf),
    dnfs = seasonRows.filter(r => r.dnf);
  const comeback = [...seasonRows].filter(r => !r.dnf && r.grid_position && r.finishing_position).sort((a, b) => b.grid_position - b.finishing_position - (a.grid_position - a.finishing_position))[0];
  const completed = many(db, 'SELECT year FROM seasons WHERE locked=1 ORDER BY year');
  const titles = completed.filter(s => standings(db, s.year)[0]?.id === d.id).map(s => s.year);
  const totalTitles = career.world_championships ?? 0;
  const paras = [`${d.name}'s career now stands at ${career.total_wins ?? 0} Grand Prix wins, ${career.total_podiums ?? 0} podiums and ${career.total_poles ?? 0} poles from ${career.total_race_starts ?? 0} starts. ${totalTitles ? `${totalTitles} world championship${totalTitles === 1 ? '' : 's'} sit on that record${titles.length ? `, including ${titles.join(', ')}` : ''}.` : 'The world championship remains an ambition, not an achievement already banked.'}`];
  if (last) paras.push(`Through round ${last.round_number} of ${last.year}, ${d.name} has ${standing?.points ?? 0} points${standing ? ` and sits P${standing.position} in the championship` : ''}. ${wins.length} win${wins.length === 1 ? '' : 's'} and ${pods.length} podium${pods.length === 1 ? '' : 's'} tell the story of the season so far${dnfs.length ? `, interrupted by ${dnfs.length} retirement${dnfs.length === 1 ? '' : 's'}` : '. Finishing every race has kept the campaign moving'}. ${current?.locked ? 'The season is complete.' : 'The season is still ongoing; the current order is not a final championship result.'}`);
  if (comeback && comeback.grid_position - comeback.finishing_position >= 5) paras.push(`The ${comeback.race_name} is the drive that changes the scale of this campaign: P${comeback.grid_position} on the grid to ${comeback.finishing_position === 1 ? 'victory' : `P${comeback.finishing_position}`} at the finish, a gain of ${comeback.grid_position - comeback.finishing_position} places. ${comeback.finishing_position === 1 ? 'A difficult qualifying result became the opening scene of a winning weekend.' : 'It is concrete evidence of the pace available on race day.'} ${last && last.race_weekend_id !== comeback.race_weekend_id ? `Most recently, the ${last.race_name} ended ${last.dnf ? 'in retirement' : `with P${last.finishing_position}`}.` : ''}`);else if (last) paras.push(`The latest chapter is the ${last.race_name}: ${last.dnf ? `a retirement${last.dnf_reason ? ` caused by ${last.dnf_reason}` : ''}` : `P${last.finishing_position}${last.grid_position ? ` from P${last.grid_position}` : ''}`}. ${wins.length ? 'The task now is to turn those peaks into repeatable weekends.' : 'The next step is to turn the current results into a stronger run of finishes.'}`);
  const story = paras.join('\n\n'),
    updated = new Date().toISOString();
  db.prepare('INSERT INTO driver_career_story(driver_id,story,story_hash,updated_at) VALUES(?,?,?,?) ON CONFLICT(driver_id) DO UPDATE SET story=excluded.story,story_hash=excluded.story_hash,updated_at=excluded.updated_at').run(d.id, story, digest(rows.map(r => [r.id, r.points, r.finishing_position])), updated);
  db.prepare('INSERT OR REPLACE INTO story_refresh VALUES(?,?,?,?)').run(d.id, count, current?.year ?? 0, updated);
  return {
    story,
    race_count: count,
    season: current?.year,
    updated_at: updated
  };
}
export function normalizeGameScoring(db) {
  const table = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const candidates = many(db, `SELECT sr.id,sr.driver_id,sr.race_weekend_id,sr.points,sr.finishing_position FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id WHERE rw.result_origin!='real' AND (s.year>2026 OR (s.year=2026 AND rw.round_number>13)) AND sr.session_type='race' AND sr.fastest_lap=1 AND sr.dnf=0 AND sr.finishing_position BETWEEN 1 AND 10`);
  const fixes = candidates.filter(r => r.points === table[r.finishing_position - 1] + 1);
  db.exec('SAVEPOINT scoring_correction');
  try {
    for (const r of fixes) db.prepare('UPDATE session_results SET points=? WHERE id=?').run(r.points - 1, r.id);
    db.exec('RELEASE scoring_correction');
  } catch (e) {
    db.exec('ROLLBACK TO scoring_correction; RELEASE scoring_correction');
    throw e;
  }
  return fixes;
}
export function syncExperience(db) {
  const rows = many(db, `SELECT sr.driver_id,d.name,sr.qualifying_position qp,sr.grand_slam,rw.race_notes,rw.narrative,sr.finishing_position fp,sr.grid_position gp,sr.dnf,sr.dnf_reason,sr.fastest_lap,sr.driver_of_day,sr.points,rw.id wid,rw.race_name,rw.round_number,rw.weather,s.year FROM session_results sr JOIN drivers d ON d.id=sr.driver_id JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id WHERE rw.result_origin!='real' AND sr.session_type='race' ORDER BY s.year,rw.round_number,sr.driver_id`);
  const socialState = () => digest({
    history: many(db, 'SELECT driver_id,race_weekend_id,followers,delta,reason FROM follower_history ORDER BY driver_id,race_weekend_id'),
    profiles: many(db, 'SELECT driver_id,social_followers FROM driver_profiles ORDER BY driver_id')
  });
  const stamp = digest({
    version: 8,
    rows
  });
  if (one(db, "SELECT value FROM experience_meta WHERE key='social-ledger'")?.value === stamp && one(db, "SELECT value FROM experience_meta WHERE key='social-state'")?.value === socialState()) return;
  for (const wid of new Set(rows.map(r => r.wid))) {
    const roster = rows.filter(r => r.wid === wid),
      events = extractRaceNoteEvents({
        notes: roster[0]?.race_notes,
        report: roster[0]?.narrative,
        drivers: roster
      }).events;
    for (const r of roster) r.note_events = events.filter(e => e.driver_id === r.driver_id);
  }
  const seeds = getSeedPerception(),
    drivers = many(db, 'SELECT DISTINCT d.* FROM drivers d JOIN driver_team_history h ON h.driver_id=d.id WHERE h.season>=2026');
  db.exec('SAVEPOINT experience_sync');
  try {
    db.exec('DELETE FROM follower_history');
    for (const d of drivers) {
      db.prepare('INSERT OR IGNORE INTO driver_profiles(driver_id,fan_popularity,leadership,team_reputation,social_followers) VALUES(?,?,?,?,?)').run(d.id, seeds[d.name]?.fan_popularity ?? 58, 50, 50, 0);
      const pop = seeds[d.name]?.fan_popularity ?? 58;
      db.prepare('INSERT OR IGNORE INTO social_baselines VALUES(?,?)').run(d.id, Math.round(Math.pow(pop / 100, 3) * 8000000) + 300000);
      let followers = one(db, 'SELECT followers FROM social_baselines WHERE driver_id=?', d.id).followers;
      for (const r of rows.filter(r => r.driver_id === d.id)) {
        const change = followerChange(r, followers);
        followers = change.followers;
        db.prepare('INSERT INTO follower_history(driver_id,race_weekend_id,season,round_number,followers,delta,reason) VALUES(?,?,?,?,?,?,?)').run(d.id, r.wid, r.year, r.round_number, followers, change.delta, change.reason);
      }
      db.prepare('UPDATE driver_profiles SET social_followers=? WHERE driver_id=?').run(followers, d.id);
    }
    for (const wid of new Set(rows.map(r => r.wid))) refreshRacecraftHighlights(db, wid);
    db.prepare('INSERT OR REPLACE INTO experience_meta VALUES(?,?)').run('social-ledger', stamp);
    db.prepare('INSERT OR REPLACE INTO experience_meta VALUES(?,?)').run('social-state', socialState());
    for (const d of drivers) refreshStory(db, d.id);
    db.exec('RELEASE experience_sync');
  } catch (e) {
    db.exec('ROLLBACK TO experience_sync; RELEASE experience_sync');
    throw e;
  }
}
export function predictionFor(db, id) {
  const w = weekendInfo(db, id);
  if (!w) return null;
  const quali = qualifyingRows(db, id),
    races = raceRows(db, id),
    before = standings(db, w.year, false, w.round_number - 1);
  const weights = quali.map(r => {
    const form = before.find(d => d.id === r.driver_id);
    return {
      ...r,
      weight: Math.exp(-.20 * (r.position - 1)) * (1 + (form?.points ?? 0) / Math.max(1, (w.round_number - 1) * 25))
    };
  });
  const total = weights.reduce((s, r) => s + r.weight, 0);
  const model = weights.map(r => ({
    driver_id: r.driver_id,
    name: r.name,
    team: r.team,
    color: r.team_color,
    grid: r.grid_position ?? r.position,
    chance: Number((100 * r.weight / total).toFixed(1))
  })).sort((a, b) => b.chance - a.chance);
  const saved = one(db, 'SELECT * FROM race_predictions WHERE weekend_id=?', w.id);
  const winner = races.find(r => !r.dnf && r.finishing_position === 1);
  const podium = races.filter(r => !r.dnf && r.finishing_position > 0 && r.finishing_position <= 3).map(r => r.driver_id);
  return {
    model: saved ? JSON.parse(saved.model_json) : model,
    retrospective: !!races.length && !saved,
    saved: saved ? {
      ...saved,
      podium: JSON.parse(saved.podium_json ?? '[]'),
      winner_name: one(db, 'SELECT name FROM drivers WHERE id=?', saved.winner_id)?.name
    } : null,
    closed: !!races.length,
    winner: winner?.name,
    correct: saved && winner ? saved.winner_id === winner.driver_id : null,
    podium_hits: saved && races.length ? JSON.parse(saved.podium_json ?? '[]').filter(d => podium.includes(d)).length : null,
    model_correct: saved && winner ? JSON.parse(saved.model_json)[0]?.driver_id === winner.driver_id : null
  };
}
export function seasonInsights(db, year, through = null) {
  const races = many(db, `SELECT rw.id,rw.round_number,rw.race_name FROM race_weekends rw JOIN seasons s ON s.id=rw.season_id WHERE s.year=? AND (? IS NULL OR rw.round_number<=?) AND EXISTS(SELECT 1 FROM session_results sr WHERE sr.race_weekend_id=rw.id AND sr.session_type='race') ORDER BY rw.round_number`, year, through, through);
  const table = standings(db, year, false, through),
    points = races.map(r => ({
      round: r.round_number,
      race: r.race_name,
      ...Object.fromEntries(standings(db, year, false, r.round_number).map(d => [d.name, d.points]))
    }));
  const drivers = table.map(d => {
    const rs = many(db, `SELECT sr.* FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id WHERE s.year=? AND sr.driver_id=? AND sr.session_type='race' AND (? IS NULL OR rw.round_number<=?) ORDER BY rw.round_number`, year, d.id, through, through);
    const valid = rs.filter(r => r.finishing_position > 0 && !r.dnf),
      grids = rs.filter(r => r.grid_position > 0);
    const gains = valid.filter(r => r.grid_position > 0).map(r => r.grid_position - r.finishing_position);
    return {
      ...d,
      form: rs.slice(-5).reduce((n, r) => n + r.points, 0),
      gains: gains.reduce((a, b) => a + b, 0),
      avg_grid: grids.length ? grids.reduce((n, r) => n + r.grid_position, 0) / grids.length : null,
      avg_finish: valid.length ? valid.reduce((n, r) => n + r.finishing_position, 0) / valid.length : null,
      points_rate: rs.length ? 100 * rs.filter(r => r.points > 0).length / rs.length : 0,
      pole_conversion: rs.some(r => r.qualifying_position === 1) ? 100 * rs.filter(r => r.qualifying_position === 1 && r.finishing_position === 1).length / rs.filter(r => r.qualifying_position === 1).length : null,
      comebacks: gains.filter(g => g >= 5).length,
      results: races.map(w => {
        const r = rs.find(x => x.race_weekend_id === w.id);
        return r ? r.dnf ? 'DNF' : r.finishing_position : null;
      })
    };
  });
  return {
    year,
    rounds: races,
    drivers,
    points
  };
}
