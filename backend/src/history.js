import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
export const HISTORY = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/history.json', import.meta.url)), 'utf8'));
export const isHistory = (year, round) => year < 2026 || year === 2026 && round <= 13;
export const normalize = s => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace('carlossainzjr', 'carlossainz').replace('alexanderalbon', 'alexalbon').replace('guanyuzhou', 'zhouguanyu');
const driversById = new Map(HISTORY.drivers.map(d => [d.id, d]));
const driversByName = new Map(HISTORY.drivers.map(d => [normalize(d.name), d]));
const raceMap = new Map(HISTORY.races.map(r => [r.id, r]));
export function simulationRows(db) {
  return db.prepare(`SELECT sr.*,d.name,d.date_of_birth,d.history_driver_id,d.number,s.year,rw.result_origin,rw.round_number,rw.race_date,rw.race_name,t.name team,t.history_constructor_id,rw.track_id,tr.history_circuit_id
 FROM session_results sr JOIN drivers d ON d.id=sr.driver_id JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id
 LEFT JOIN driver_team_history dth ON dth.driver_id=d.id AND dth.season=s.year LEFT JOIN teams t ON t.id=COALESCE(sr.team_id,dth.team_id) LEFT JOIN tracks tr ON tr.id=rw.track_id
 WHERE (s.year>2026 OR (s.year=2026 AND rw.round_number>13)) AND sr.session_type IN ('race','sprint') ORDER BY s.year,rw.round_number,sr.session_type,sr.id`).all().map(r => ({
    race_id: `sim-${r.race_weekend_id}`,
    driver_id: r.history_driver_id ?? `sim-driver-${r.driver_id}`,
    constructor_id: r.history_constructor_id ?? `sim-team-${r.team_id ?? r.team}`,
    type: r.session_type,
    position: r.finishing_position,
    status: r.dnf_reason === 'DNS' ? 'DNS' : r.dnf ? 'DNF' : String(r.finishing_position ?? 'NC'),
    points: r.points,
    grid: r.grid_position,
    qualifying: r.qualifying_position,
    pole: r.pole_position ?? Number(r.qualifying_position === 1),
    fastest: r.fastest_lap,
    dotd: r.driver_of_day,
    grand_slam: r.grand_slam,
    reason: r.dnf_reason,
    started: r.started ?? Number(r.dnf_reason !== 'DNS'),
    name: r.name,
    birth: r.date_of_birth,
    year: r.year,
    round: r.round_number,
    date: r.race_date,
    race_name: r.race_name,
    circuit_id: r.history_circuit_id ?? `sim-track-${r.track_id}`,
    team: r.team,
    origin: r.result_origin,
    played: r.result_origin === 'played',
    simulation: true
  }));
}
function compareStandings(a, b) {
  if (a.points !== b.points) return b.points - a.points;
  for (let p = 1; p <= 60; p++) {
    const diff = (b.finishes[p] ?? 0) - (a.finishes[p] ?? 0);
    if (diff) return diff;
  }
  return a.name.localeCompare(b.name);
}
export function standings(db, year, constructor = false, through = null) {
  const rows = db.prepare(`SELECT sr.*,d.name,d.short_name,d.number,d.nationality,t.id tid,t.name team,t.short_name team_short,t.color_primary,t.color_secondary FROM session_results sr
 JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id JOIN drivers d ON d.id=sr.driver_id
 LEFT JOIN driver_team_history dth ON dth.driver_id=d.id AND dth.season=s.year LEFT JOIN teams t ON t.id=COALESCE(sr.team_id,dth.team_id)
 WHERE s.year=? AND (? IS NULL OR rw.round_number<=?) AND sr.session_type IN ('race','sprint') ORDER BY rw.round_number,sr.id`).all(year, through, through);
  const m = new Map();
  for (const r of rows) {
    const id = constructor ? r.tid : r.driver_id;
    if (id == null) continue;
    const e = m.get(id) ?? {
      id,
      name: constructor ? r.team : r.name,
      short_name: constructor ? r.team_short : r.short_name,
      number: r.number,
      nationality: r.nationality,
      team: r.team,
      team_color: r.color_primary,
      color_primary: r.color_primary,
      color_secondary: r.color_secondary,
      points: 0,
      wins: 0,
      podiums: 0,
      dnfs: 0,
      races_entered: 0,
      fastest_laps: 0,
      finishes: {}
    };
    e.team = r.team;
    e.team_color = r.color_primary;
    e.points += r.points;
    if (r.session_type === 'race') {
      e.wins += Number(r.finishing_position === 1);
      e.podiums += Number(r.finishing_position > 0 && r.finishing_position <= 3);
      e.dnfs += r.dnf;
      e.races_entered += r.started ?? Number(r.dnf_reason !== 'DNS');
      e.fastest_laps += r.fastest_lap;
      if (r.finishing_position) e.finishes[r.finishing_position] = (e.finishes[r.finishing_position] ?? 0) + 1;
    }
    m.set(id, e);
  }
  if (year <= 2025 && through == null) {
    const lookup = constructor ? HISTORY.constructorStandings : HISTORY.driverStandings;
    for (const e of m.values()) {
      const id = db.prepare(`SELECT ${constructor ? 'history_constructor_id' : 'history_driver_id'} source FROM ${constructor ? 'teams' : 'drivers'} WHERE id=?`).get(e.id)?.source;
      const r = lookup.find(x => x.year === year && (constructor ? x.constructor_id : x.driver_id) === id);
      if (r) {
        e.points = r.points;
        e.official_position = r.position_number;
      }
    }
  }
  return [...m.values()].sort((a, b) => a.official_position && b.official_position ? a.official_position - b.official_position : compareStandings(a, b)).map((r, i) => ({
    ...r,
    position: i + 1,
    position_change: null
  }));
}
export function simulatedChampions(db, constructor = false) {
  return db.prepare('SELECT year FROM seasons WHERE locked=1 AND year>=2026 ORDER BY year').all().map(s => ({
    year: s.year,
    winner: standings(db, s.year, constructor)[0]
  })).filter(s => s.winner);
}
export function rebuildVerifiedCareers(db) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('drivers') WHERE name='history_driver_id'").get()) return false;
  const sim = simulationRows(db),
    champions = simulatedChampions(db);
  const ins = db.prepare(`INSERT OR REPLACE INTO career_stats_precomputed(driver_id,total_race_starts,total_wins,total_podiums,total_poles,total_fastest_laps,total_points,total_dnfs,world_championships,best_finish,worst_finish,average_finish,driver_of_day_count,last_updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const d of db.prepare('SELECT * FROM drivers').all()) {
    const h = driversById.get(d.history_driver_id),
      key = h?.id ?? `sim-driver-${d.id}`,
      a = sim.filter(r => r.driver_id === key),
      races = a.filter(r => r.type === 'race'),
      old = HISTORY.results.filter(r => r.driver_id === key && r.type === 'race'),
      finished = [...old, ...races].filter(r => r.position > 0),
      positions = finished.map(r => r.position);
    const count = fn => races.filter(fn).length;
    ins.run(d.id, (h?.total_race_starts ?? 0) + count(r => r.started), (h?.total_race_wins ?? 0) + count(r => r.position === 1), (h?.total_podiums ?? 0) + count(r => r.position > 0 && r.position <= 3), (h?.total_pole_positions ?? 0) + count(r => r.pole === 1), (h?.total_fastest_laps ?? 0) + count(r => r.fastest === 1), (h?.total_points ?? 0) + a.reduce((n, r) => n + r.points, 0), old.filter(r => r.reason && r.status !== 'DNS').length + count(r => r.reason && r.started), (h?.total_championship_wins ?? 0) + champions.filter(c => c.winner.id === d.id).length, positions.length ? Math.min(...positions) : null, positions.length ? Math.max(...positions) : null, positions.length ? positions.reduce((a, b) => a + b, 0) / positions.length : null, (h?.total_driver_of_the_day ?? 0) + count(r => r.dotd === 1), new Date().toISOString());
  }
  return true;
}
export function migrateHistory(db) {
  db.exec('CREATE TABLE IF NOT EXISTS history_migrations(version TEXT PRIMARY KEY,applied_at TEXT)');
  if (db.prepare('SELECT 1 FROM history_migrations WHERE version=?').get(HISTORY.version)) {
    protectHistory(db);
    return false;
  }
  const add = (table, column, type) => {
    if (!db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name=?`).get(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  };
  db.exec('BEGIN IMMEDIATE');
  try {
    add('drivers', 'history_driver_id', 'TEXT');
    add('teams', 'history_constructor_id', 'TEXT');
    add('teams', 'is_historical_only', 'INTEGER NOT NULL DEFAULT 0');
    add('tracks', 'history_circuit_id', 'TEXT');
    add('race_weekends', 'result_origin', "TEXT NOT NULL DEFAULT 'simulation'");
    add('race_weekends', 'history_race_id', 'INTEGER');
    add('race_weekends', 'source_url', 'TEXT');
    for (const [c, t] of [['team_id', 'INTEGER'], ['started', 'INTEGER'], ['pole_position', 'INTEGER'], ['position_text', 'TEXT'], ['display_order', 'INTEGER'], ['laps', 'INTEGER'], ['result_time', 'TEXT'], ['gap', 'TEXT'], ['race_number', 'TEXT']]) add('session_results', c, t);
    const dm = new Map(),
      tm = new Map(),
      cm = new Map();
    for (const d of db.prepare('SELECT * FROM drivers').all()) {
      const h = driversByName.get(normalize(d.name));
      if (h) {
        dm.set(h.id, d.id);
        db.prepare('UPDATE drivers SET history_driver_id=? WHERE id=?').run(h.id, d.id);
      }
    }
    const aliases = {
      'red-bull': 'Red Bull Racing',
      'racing-bulls': 'Racing Bulls'
    };
    for (const t of HISTORY.constructors) {
      const local = db.prepare('SELECT id FROM teams WHERE name=? COLLATE NOCASE').get(aliases[t.id] ?? t.name);
      if (local) {
        tm.set(t.id, local.id);
        db.prepare('UPDATE teams SET history_constructor_id=? WHERE id=?').run(t.id, local.id);
      }
    }
    const ensureDriver = id => {
      if (dm.has(id)) return dm.get(id);
      const h = driversById.get(id);
      const r = db.prepare('INSERT INTO drivers(name,short_name,nationality,date_of_birth,history_driver_id) VALUES(?,?,?,?,?)').run(h.name, h.abbreviation, h.nationality_country_id, h.date_of_birth, id);
      dm.set(id, Number(r.lastInsertRowid));
      return dm.get(id);
    };
    const ensureTeam = id => {
      if (tm.has(id)) return tm.get(id);
      const h = HISTORY.constructors.find(t => t.id === id);
      const r = db.prepare("INSERT INTO teams(name,short_name,color_primary,history_constructor_id,is_historical_only) VALUES(?,?,?,?,1)").run(h.name, h.name.slice(0, 3).toUpperCase(), '#9ba7b8', id);
      tm.set(id, Number(r.lastInsertRowid));
      return tm.get(id);
    };
    for (const race of HISTORY.races.filter(r => r.year >= 2021)) {
      db.prepare('INSERT OR IGNORE INTO seasons(year,locked,is_current) VALUES(?,1,0)').run(race.year);
      const season = db.prepare('SELECT id FROM seasons WHERE year=?').get(race.year);
      let weekend = db.prepare('SELECT * FROM race_weekends WHERE season_id=? AND round_number=?').get(season.id, race.round);
      let track = cm.get(race.circuit_id) ?? weekend?.track_id ?? db.prepare('SELECT id FROM tracks WHERE circuit_name=? OR city=?').get(race.circuit_name, race.city)?.id;
      if (!track) track = Number(db.prepare('INSERT INTO tracks(name,circuit_name,city,country,circuit_length_km,history_circuit_id) VALUES(?,?,?,?,?,?)').run(race.name, race.circuit_name, race.city, race.country, race.course_length, race.circuit_id).lastInsertRowid);
      cm.set(race.circuit_id, track);
      db.prepare('UPDATE tracks SET history_circuit_id=? WHERE id=?').run(race.circuit_id, track);
      if (!weekend) {
        const id = Number(db.prepare('INSERT INTO race_weekends(season_id,track_id,round_number,race_name,race_date) VALUES(?,?,?,?,?)').run(season.id, track, race.round, race.name, race.date).lastInsertRowid);
        weekend = {
          id
        };
      }
      const rows = HISTORY.results.filter(r => r.race_id === race.id);
      db.prepare("UPDATE race_weekends SET race_date=?,race_name=?,track_id=?,is_extrapolated=0,result_locked=1,result_origin='real',history_race_id=?,source_url=?,is_sprint_weekend=?,narrative=NULL WHERE id=?").run(race.date, race.name, track, race.id, race.source_url ?? `https://www.formula1.com/en/results/${race.year}/races`, Number(rows.some(r => r.type === 'sprint')), weekend.id);
      db.prepare('DELETE FROM session_results WHERE race_weekend_id=?').run(weekend.id);
      db.prepare('DELETE FROM race_highlights WHERE race_weekend_id=?').run(weekend.id);
      const insert = db.prepare(`INSERT INTO session_results(race_weekend_id,driver_id,team_id,session_type,qualifying_position,grid_position,finishing_position,classified,points,dnf,dnf_reason,fastest_lap,driver_of_day,podium,grand_slam,pole_position,started,position_text,display_order,laps,result_time,gap,race_number) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const r of rows) {
        const did = ensureDriver(r.driver_id),
          tid = ensureTeam(r.constructor_id);
        db.prepare('INSERT INTO driver_team_history(driver_id,team_id,season) VALUES(?,?,?) ON CONFLICT(driver_id,season) DO UPDATE SET team_id=CASE WHEN excluded.season<2026 THEN excluded.team_id ELSE team_id END').run(did, tid, race.year);
        const started = Number(!['DNS', 'DNQ', 'DNPQ', 'DNP', 'EX'].includes(r.status));
        insert.run(weekend.id, did, tid, r.type, r.qualifying, r.grid, r.position, Number(r.position != null), r.points, Number(!!r.reason && started), r.status === 'DNS' ? 'DNS' : r.reason, r.fastest, r.dotd, Number(r.position > 0 && r.position <= 3), r.grand_slam, r.pole, started, r.status, r.order, r.laps, r.time, r.gap, r.number);
      }
    }
    for (const [hid, did] of dm) {
      const s = HISTORY.driverSeasons.filter(s => s.driver_id === hid && s.year < 2021),
        sum = k => s.reduce((n, r) => n + (r[k] ?? 0), 0);
      const old = HISTORY.results.filter(r => r.driver_id === hid && r.type === 'race' && raceMap.get(r.race_id).year < 2021);
      db.prepare(`INSERT OR REPLACE INTO career_stats_historical(driver_id,race_starts,wins,podiums,poles,fastest_laps,career_points,dnfs,world_championships,best_finish,data_confidence,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(did, sum('total_race_starts'), sum('total_race_wins'), sum('total_podiums'), sum('total_pole_positions'), sum('total_fastest_laps'), sum('total_points'), old.filter(r => r.reason && r.status !== 'DNS').length, HISTORY.driverStandings.filter(s => s.driver_id === hid && s.year < 2021 && s.championship_won).length, old.some(r => r.position > 0) ? Math.min(...old.filter(r => r.position > 0).map(r => r.position)) : null, 'high', 'F1DB v2026.13.0. Baseline ends 2020; 2021 onward stored as individual results.');
    }
    db.exec('DELETE FROM historical_records');
    db.prepare('INSERT INTO history_migrations VALUES(?,?)').run(HISTORY.version, new Date().toISOString());
    rebuildVerifiedCareers(db);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  protectHistory(db);
  return true;
}
export function protectHistory(db) {
  for (const action of ['INSERT', 'UPDATE', 'DELETE']) {
    const row = action === 'DELETE' ? 'OLD' : 'NEW';
    const ids = action === 'UPDATE' ? 'OLD.race_weekend_id,NEW.race_weekend_id' : `${row}.race_weekend_id`;
    db.exec(`DROP TRIGGER IF EXISTS protect_real_results_${action.toLowerCase()}; CREATE TRIGGER protect_real_results_${action.toLowerCase()} BEFORE ${action} ON session_results WHEN EXISTS(SELECT 1 FROM race_weekends WHERE id IN (${ids}) AND result_origin='real') BEGIN SELECT RAISE(ABORT,'Verified historical results are read-only'); END`);
  }
  db.exec(`CREATE TRIGGER IF NOT EXISTS protect_real_origin BEFORE UPDATE OF result_origin,history_race_id,race_date,round_number,season_id ON race_weekends WHEN OLD.result_origin='real' BEGIN SELECT RAISE(ABORT,'The verified historical cutoff is read-only'); END`);
}
