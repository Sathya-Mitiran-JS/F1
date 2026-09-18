import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { initUniverseSchema } from './universe/schema.js';
import { seedUniverse } from './universe/seed.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DB_PATH = path.join(__dirname, '..', 'grid26.db');
let _db = null;
function applyPendingRestore() {
  const marker = path.join(__dirname, '..', 'saves', 'restore-pending.json');
  if (!fs.existsSync(marker)) return;
  try {
    const {
      file,
      name
    } = JSON.parse(fs.readFileSync(marker, 'utf8'));
    if (file && fs.existsSync(file)) {
      const backupDir = path.join(__dirname, '..', 'backups');
      fs.mkdirSync(backupDir, {
        recursive: true
      });
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      if (fs.existsSync(DB_PATH)) fs.copyFileSync(DB_PATH, path.join(backupDir, `grid26-pre-restore-${stamp}.db`));
      for (const suffix of ['-wal', '-shm']) {
        try {
          fs.rmSync(DB_PATH + suffix, {
            force: true
          });
        } catch {}
      }
      fs.copyFileSync(file, DB_PATH);
      console.log(`[restore] Universe "${name}" restored (previous state backed up).`);
    }
  } catch (e) {
    console.error('[restore] failed:', e.message);
  }
  try {
    fs.rmSync(marker, {
      force: true
    });
  } catch {}
}
export function getDb() {
  if (!_db) {
    applyPendingRestore();
    _db = new DatabaseSync(DB_PATH);
    _db.exec("PRAGMA journal_mode = WAL");
    _db.exec("PRAGMA foreign_keys = ON");
  }
  return _db;
}
export function initSchema(db) {
  db.exec(`
    
    CREATE TABLE IF NOT EXISTS teams (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      name             TEXT    NOT NULL UNIQUE,
      short_name       TEXT,
      is_fictional     INTEGER NOT NULL DEFAULT 0,
      color_primary    TEXT    NOT NULL DEFAULT '#FFFFFF',
      color_secondary  TEXT    NOT NULL DEFAULT '#000000',
      country          TEXT,
      founded_year     INTEGER,
      about            TEXT
    );

    
    CREATE TABLE IF NOT EXISTS drivers (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      name             TEXT    NOT NULL,
      short_name       TEXT,
      nationality      TEXT,
      number           INTEGER UNIQUE,
      permanent_number INTEGER, 
      is_fictional     INTEGER NOT NULL DEFAULT 0,
      date_of_birth    TEXT,
      helmet_colors    TEXT,
      uniform_colors   TEXT,
      bio              TEXT
    );

    
    CREATE TABLE IF NOT EXISTS driver_team_history (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id  INTEGER NOT NULL REFERENCES drivers(id),
      team_id    INTEGER NOT NULL REFERENCES teams(id),
      season     INTEGER NOT NULL,
      UNIQUE (driver_id, season)
    );

    
    CREATE TABLE IF NOT EXISTS tracks (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      name              TEXT    NOT NULL,
      circuit_name      TEXT,
      city              TEXT,
      country           TEXT,
      circuit_length_km REAL
    );

    
    CREATE TABLE IF NOT EXISTS seasons (
      id   INTEGER PRIMARY KEY AUTOINCREMENT,
      year INTEGER NOT NULL UNIQUE
    );

    
    CREATE TABLE IF NOT EXISTS race_weekends (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id         INTEGER NOT NULL REFERENCES seasons(id),
      track_id          INTEGER NOT NULL REFERENCES tracks(id),
      round_number      INTEGER NOT NULL,
      race_name         TEXT,
      race_date         TEXT,
      is_extrapolated   INTEGER NOT NULL DEFAULT 0,
      is_sprint_weekend INTEGER NOT NULL DEFAULT 0,
      narrative         TEXT,
      UNIQUE (season_id, round_number)
    );

    
    
    CREATE TABLE IF NOT EXISTS session_results (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      race_weekend_id      INTEGER NOT NULL REFERENCES race_weekends(id),
      driver_id            INTEGER NOT NULL REFERENCES drivers(id),
      session_type         TEXT    NOT NULL DEFAULT 'race',
      qualifying_position  INTEGER,
      grid_position        INTEGER,
      finishing_position   INTEGER,
      classified           INTEGER NOT NULL DEFAULT 1,
      points               REAL    NOT NULL DEFAULT 0,
      dnf                  INTEGER NOT NULL DEFAULT 0,
      dnf_reason           TEXT,
      fastest_lap          INTEGER NOT NULL DEFAULT 0,
      driver_of_day        INTEGER NOT NULL DEFAULT 0,
      podium               INTEGER NOT NULL DEFAULT 0,
      UNIQUE (race_weekend_id, driver_id, session_type)
    );

    
    CREATE TABLE IF NOT EXISTS career_stats_historical (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id           INTEGER NOT NULL UNIQUE REFERENCES drivers(id),
      race_starts         INTEGER NOT NULL DEFAULT 0,
      wins                INTEGER NOT NULL DEFAULT 0,
      podiums             INTEGER NOT NULL DEFAULT 0,
      poles               INTEGER NOT NULL DEFAULT 0,
      fastest_laps        INTEGER NOT NULL DEFAULT 0,
      career_points       REAL    NOT NULL DEFAULT 0,
      dnfs                INTEGER NOT NULL DEFAULT 0,
      world_championships INTEGER NOT NULL DEFAULT 0,
      best_finish         INTEGER,
      data_confidence     TEXT    NOT NULL DEFAULT 'medium',
      notes               TEXT
    );

    
    CREATE TABLE IF NOT EXISTS career_stats_precomputed (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id           INTEGER NOT NULL UNIQUE REFERENCES drivers(id),
      total_race_starts   INTEGER NOT NULL DEFAULT 0,
      total_wins          INTEGER NOT NULL DEFAULT 0,
      total_podiums       INTEGER NOT NULL DEFAULT 0,
      total_poles         INTEGER NOT NULL DEFAULT 0,
      total_fastest_laps  INTEGER NOT NULL DEFAULT 0,
      total_points        REAL    NOT NULL DEFAULT 0,
      total_dnfs          INTEGER NOT NULL DEFAULT 0,
      world_championships INTEGER NOT NULL DEFAULT 0,
      best_finish         INTEGER,
      worst_finish        INTEGER,
      average_finish      REAL,
      driver_of_day_count INTEGER NOT NULL DEFAULT 0,
      last_updated        TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_sr_weekend ON session_results(race_weekend_id);
    CREATE INDEX IF NOT EXISTS idx_sr_driver  ON session_results(driver_id);
    CREATE INDEX IF NOT EXISTS idx_rw_season  ON race_weekends(season_id);
    CREATE INDEX IF NOT EXISTS idx_dth_driver ON driver_team_history(driver_id);
    CREATE INDEX IF NOT EXISTS idx_dth_season ON driver_team_history(season);

    
    CREATE TABLE IF NOT EXISTS race_highlights (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      race_weekend_id INTEGER REFERENCES race_weekends(id),
      driver_id       INTEGER REFERENCES drivers(id),
      category        TEXT NOT NULL,
      headline        TEXT NOT NULL,
      detail          TEXT,
      numeric_value   REAL,
      created_at      TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_hl_weekend ON race_highlights(race_weekend_id);
    CREATE INDEX IF NOT EXISTS idx_hl_driver  ON race_highlights(driver_id);
  `);
  try {
    db.exec("ALTER TABLE seasons ADD COLUMN locked INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE seasons ADD COLUMN is_current INTEGER NOT NULL DEFAULT 0");
  } catch {}
  const _currentSeason = db.prepare("SELECT id FROM seasons WHERE is_current = 1").get();
  if (!_currentSeason) {
    const _s2026 = db.prepare("SELECT id FROM seasons WHERE year = 2026").get();
    if (_s2026) db.prepare("UPDATE seasons SET is_current = 1 WHERE id = ?").run(Number(_s2026.id));
  }
  try {
    db.exec("ALTER TABLE race_weekends ADD COLUMN race_notes TEXT");
  } catch {}
  try {
    db.exec("ALTER TABLE session_results ADD COLUMN grand_slam INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE session_results ADD COLUMN all_laps_led INTEGER NOT NULL DEFAULT 0");
  } catch {}
  try {
    db.exec("ALTER TABLE drivers ADD COLUMN permanent_number INTEGER");
  } catch {}
  const _unpopulated = db.prepare("SELECT id, number, name FROM drivers WHERE permanent_number IS NULL").all();
  for (const d of _unpopulated) {
    let perm = Number(d.number);
    if (d.name === 'Lando Norris') perm = 4;
    db.prepare("UPDATE drivers SET permanent_number = ? WHERE id = ?").run(perm, Number(d.id));
  }
  const _norris = db.prepare("SELECT d.id, d.number FROM drivers d WHERE d.name = 'Lando Norris'").get();
  const _max = db.prepare("SELECT d.id, d.number FROM drivers d WHERE d.name = 'Max Verstappen'").get();
  db.prepare(`
    UPDATE race_weekends SET is_sprint_weekend = 0
    WHERE is_sprint_weekend = 1
      AND season_id IN (SELECT id FROM seasons WHERE year >= 2027)
  `).run();
  db.exec(`
    CREATE TABLE IF NOT EXISTS historical_records (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      record_key    TEXT NOT NULL,
      driver        TEXT,
      numeric_value REAL NOT NULL,
      season        INTEGER,
      detail        TEXT,
      UNIQUE(record_key, driver, season)
    )
  `);
  initUniverseSchema(db);
  seedUniverse(db);
  try {
    reconcileChampionNumber(db);
  } catch (e) {
    console.error('[champion-number]', e.message);
  }
}
function findFreeNumber(db, exceptId = -1) {
  for (let n = 2; n < 99; n++) if (!db.prepare('SELECT 1 FROM drivers WHERE number = ? AND id != ?').get(n, exceptId)) return n;
  return 88;
}
function restoreToPermanent(db, driverId, permanent) {
  const want = Number(permanent);
  if (!(want > 1)) {
    const f = findFreeNumber(db);
    db.prepare('UPDATE drivers SET number = ? WHERE id = ?').run(f, driverId);
    return f;
  }
  const occ = db.prepare('SELECT id FROM drivers WHERE number = ? AND id != ?').get(want, driverId);
  if (occ) {
    db.prepare('UPDATE drivers SET number = 9990 WHERE id = ?').run(occ.id);
    db.prepare('UPDATE drivers SET number = ? WHERE id = ?').run(want, driverId);
    const f = findFreeNumber(db);
    db.prepare('UPDATE drivers SET number = ?, permanent_number = ? WHERE id = ?').run(f, f, occ.id);
  } else {
    db.prepare('UPDATE drivers SET number = ? WHERE id = ?').run(want, driverId);
  }
  return want;
}
export function reconcileChampionNumber(db) {
  for (const d of db.prepare('SELECT id, permanent_number FROM drivers WHERE number > 9000').all()) restoreToPermanent(db, d.id, d.permanent_number);
  const lastLocked = db.prepare('SELECT id, year FROM seasons WHERE locked = 1 ORDER BY year DESC LIMIT 1').get();
  if (!lastLocked) return null;
  const champ = db.prepare(`
    SELECT dth.driver_id id, d.name FROM driver_team_history dth
    JOIN drivers d ON d.id = dth.driver_id
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
    WHERE dth.season = ? GROUP BY dth.driver_id
    ORDER BY COALESCE(SUM(sr.points),0) DESC, d.id LIMIT 1`).get(lastLocked.id, lastLocked.year);
  if (!champ) return null;
  const holder = db.prepare('SELECT id, number, permanent_number FROM drivers WHERE number = 1').get();
  if (holder && Number(holder.id) === Number(champ.id)) return {
    champion: champ.name,
    changed: false
  };
  if (holder) db.prepare('UPDATE drivers SET number = 9997 WHERE id = ?').run(holder.id);
  db.prepare('UPDATE drivers SET number = 9996 WHERE id = ?').run(champ.id);
  db.prepare('UPDATE drivers SET number = 1 WHERE id = ?').run(champ.id);
  if (holder) restoreToPermanent(db, holder.id, holder.permanent_number);
  return {
    champion: champ.name,
    changed: true,
    previous_holder_id: holder?.id ?? null
  };
}
