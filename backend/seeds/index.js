import { DatabaseSync } from 'node:sqlite';
import { rmSync } from 'node:fs';
import { DB_PATH, initSchema, reconcileChampionNumber } from '../src/database.js';
import { migrateHistory } from '../src/history.js';
import { initExperience } from '../src/experience.js';
import { seedUniverse } from '../src/universe/seed.js';
import { TEAMS } from './data/teams.js';
import { DRIVERS } from './data/drivers.js';
import { TRACKS_2026 } from './data/tracks.js';
if (process.argv.includes('--reset')) {
  for (const suffix of ['', '-wal', '-shm']) rmSync(DB_PATH + suffix, {
    force: true
  });
}
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
initSchema(db);
if (db.prepare('SELECT 1 FROM drivers LIMIT 1').get()) {
  console.log('Database already initialized.');
  db.close();
  process.exit(0);
}
db.exec('BEGIN IMMEDIATE');
try {
  const teamInsert = db.prepare('INSERT INTO teams(name,short_name,is_fictional,color_primary,color_secondary,country,founded_year,about) VALUES(?,?,?,?,?,?,?,?)');
  for (const t of TEAMS) teamInsert.run(t.name, t.short_name, t.is_fictional ?? 0, t.color_primary, t.color_secondary, t.country, t.founded_year, t.about ?? null);
  db.prepare('INSERT INTO seasons(year,is_current,locked) VALUES(2026,1,0)').run();
  const season = db.prepare('SELECT id FROM seasons WHERE year=2026').get().id;
  for (const t of TRACKS_2026) {
    const track = Number(db.prepare('INSERT INTO tracks(name,circuit_name,city,country,circuit_length_km) VALUES(?,?,?,?,?)').run(t.name, t.circuit_name, t.city, t.country, t.circuit_length_km).lastInsertRowid);
    db.prepare('INSERT INTO race_weekends(season_id,track_id,round_number,race_name,race_date,is_sprint_weekend) VALUES(?,?,?,?,?,?)').run(season, track, t.round, t.name, t.race_date, t.is_sprint_weekend);
  }
  for (const d of DRIVERS) {
    const id = Number(db.prepare('INSERT INTO drivers(name,short_name,nationality,number,permanent_number,is_fictional,date_of_birth,helmet_colors,uniform_colors,bio) VALUES(?,?,?,?,?,?,?,?,?,?)').run(d.name, d.short_name, d.nationality, d.number, d.permanent_number ?? d.number, d.is_fictional ?? 0, d.date_of_birth, d.helmet_colors, d.uniform_colors, d.bio ?? null).lastInsertRowid);
    for (const year of [2026, 2027]) {
      if (!d['team_' + year]) continue;
      const team = db.prepare('SELECT id FROM teams WHERE name=?').get(d['team_' + year]).id;
      db.prepare('INSERT INTO driver_team_history(driver_id,team_id,season) VALUES(?,?,?)').run(id, team, year);
    }
  }
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  db.close();
  throw error;
}
migrateHistory(db);
db.prepare('DELETE FROM driver_team_history WHERE season=2026').run();
for (const driver of DRIVERS.filter(d => d.team_2026)) {
  const did = db.prepare('SELECT id FROM drivers WHERE name=?').get(driver.name).id;
  const tid = db.prepare('SELECT id FROM teams WHERE name=?').get(driver.team_2026).id;
  db.prepare('INSERT INTO driver_team_history(driver_id,team_id,season) VALUES(?,?,2026)').run(did, tid);
}
seedUniverse(db);
reconcileChampionNumber(db);
initExperience(db);
const violations = db.prepare('PRAGMA foreign_key_check').all();
if (violations.length) throw new Error('Database integrity check failed');
db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
db.close();
console.log('Ready: 2026 Italian Grand Prix complete. Round 14 is next.');
