import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DB_PATH } from '../database.js';
import { generate, anyProviderConfigured } from '../ai/provider.js';
import { publishEventNews } from '../universe/news.js';
import { HOF_CRITERIA, hofEligibility } from '../universe/legacy.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAVES_DIR = path.join(__dirname, '..', '..', 'saves');
const parseJson = (s, fallback = null) => {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
};
export function universeRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  router.get('/api/universe/driver/:id', (req, res) => {
    const id = parseInt(req.params.id, 10);
    const driver = get('SELECT id, name, date_of_birth, retired_season FROM drivers WHERE id = ?', id);
    if (!driver) return res.status(404).json({
      error: 'Driver not found'
    });
    const attributes = get('SELECT * FROM driver_attributes WHERE driver_id = ?', id) ?? null;
    const profileRow = get('SELECT * FROM driver_profiles WHERE driver_id = ?', id);
    const profile = profileRow ? {
      ...profileRow,
      biggest_victories: parseJson(profileRow.biggest_victories, []),
      biggest_heartbreaks: parseJson(profileRow.biggest_heartbreaks, []),
      media_narratives: parseJson(profileRow.media_narratives, [])
    } : null;
    const relationships = all(`
      SELECT dr.*, da.name AS driver_a_name, dbb.name AS driver_b_name
      FROM driver_relationships dr
      JOIN drivers da  ON da.id  = dr.driver_a_id
      JOIN drivers dbb ON dbb.id = dr.driver_b_id
      WHERE dr.driver_a_id = ? OR dr.driver_b_id = ?
      ORDER BY dr.intensity DESC
    `, id, id);
    const cur = get('SELECT year FROM seasons WHERE is_current = 1');
    const confidence = cur ? get('SELECT confidence FROM driver_confidence WHERE driver_id = ? AND season = ?', id, Number(cur.year))?.confidence ?? null : null;
    const contract = get(`
      SELECT dc.*, t.name AS team_name, t.color_primary AS team_color
      FROM driver_contracts dc JOIN teams t ON t.id = dc.team_id
      WHERE dc.driver_id = ? AND dc.status = 'active'
      ORDER BY dc.start_season DESC LIMIT 1
    `, id);
    const titles = all(`
      WITH season_pts AS (
        SELECT rw.season_id, sr.driver_id, SUM(sr.points) AS pts,
               COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type = 'race') AS wins
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        WHERE s.locked = 1 AND sr.session_type IN ('race','sprint')
        GROUP BY rw.season_id, sr.driver_id
      ),
      ranked AS (
        SELECT season_id, driver_id,
               ROW_NUMBER() OVER (PARTITION BY season_id ORDER BY pts DESC, wins DESC, driver_id) AS rn
        FROM season_pts
      )
      SELECT s.year FROM ranked r JOIN seasons s ON s.id = r.season_id
      WHERE r.rn = 1 AND r.driver_id = ? ORDER BY s.year
    `, id).map(r => r.year);
    const raceWins = all(`
      SELECT s.year, rw.race_name, sr.grid_position, rw.is_extrapolated
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.driver_id = ? AND sr.finishing_position = 1 AND sr.session_type = 'race'
      ORDER BY s.year, rw.round_number
    `, id);
    const awards = all(`
      SELECT season, award_key, award_name, category, explanation
      FROM season_awards WHERE driver_id = ? ORDER BY season, category
    `, id);
    const hof = get('SELECT inducted_season, citation FROM hall_of_fame WHERE driver_id = ?', id);
    const seasonYear = driver.retired_season ?? (cur ? Number(cur.year) : new Date().getFullYear());
    let age = null;
    if (driver.date_of_birth) {
      const d = new Date(driver.date_of_birth);
      const refYear = seasonYear;
      const midSeason = new Date(refYear, 6, 1);
      let a = refYear - d.getFullYear();
      if (midSeason.getMonth() < d.getMonth() || midSeason.getMonth() === d.getMonth() && midSeason.getDate() < d.getDate()) {
        a--;
      }
      age = a;
    }
    res.json({
      driver_id: id,
      name: driver.name,
      retired_season: driver.retired_season,
      date_of_birth: driver.date_of_birth,
      current_season: cur ? Number(cur.year) : null,
      age,
      attributes,
      profile,
      relationships,
      confidence,
      contract,
      trophy_cabinet: {
        championships: titles,
        race_wins: raceWins,
        awards,
        hall_of_fame: hof ?? null
      }
    });
  });
  router.get('/api/universe/timeline/:id', (req, res) => {
    const id = parseInt(req.params.id, 10);
    const seasons = all(`
      SELECT s.year, s.locked, t.name AS team, t.color_primary AS team_color,
        COALESCE(SUM(sr.points), 0) AS points,
        COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race') AS wins,
        COUNT(*) FILTER (WHERE sr.finishing_position <= 3 AND sr.session_type='race'
                           AND sr.finishing_position IS NOT NULL) AS podiums,
        COUNT(*) FILTER (WHERE sr.qualifying_position = 1 AND sr.session_type='race') AS poles,
        COUNT(*) FILTER (WHERE sr.dnf = 1 AND sr.session_type='race') AS dnfs
      FROM seasons s
      JOIN driver_team_history dth ON dth.season = s.year AND dth.driver_id = ?
      JOIN teams t ON t.id = dth.team_id
      LEFT JOIN race_weekends rw ON rw.season_id = s.id
      LEFT JOIN session_results sr ON sr.race_weekend_id = rw.id AND sr.driver_id = ?
        AND sr.session_type IN ('race','sprint')
      GROUP BY s.year ORDER BY s.year
    `, id, id);
    const withPos = seasons.map(s => {
      const standing = all(`
        SELECT sr.driver_id, SUM(sr.points) AS pts
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons se ON se.id = rw.season_id
        WHERE se.year = ? AND sr.session_type IN ('race','sprint')
        GROUP BY sr.driver_id ORDER BY pts DESC
      `, s.year);
      const pos = standing.findIndex(r => Number(r.driver_id) === id) + 1;
      return {
        ...s,
        championship_position: pos > 0 ? pos : null,
        season_complete: !!get('SELECT locked FROM seasons WHERE year=?', s.year)?.locked
      };
    });
    const events = all(`
      SELECT season, round_number, event_type, headline, detail, created_at
      FROM universe_events WHERE driver_id = ? ORDER BY season, round_number
    `, id);
    const awards = all('SELECT season, award_name, category, explanation FROM season_awards WHERE driver_id = ? ORDER BY season', id);
    res.json({
      seasons: withPos,
      events: events.filter(e => !(/champion|title_won/i.test(e.event_type ?? '') || /world champion/i.test(e.headline ?? '')) || !!get('SELECT locked FROM seasons WHERE year=?', e.season)?.locked),
      awards
    });
  });
  router.get('/api/universe/relationships', (_req, res) => {
    res.json(all(`
      SELECT dr.*, da.name AS driver_a_name, dbb.name AS driver_b_name
      FROM driver_relationships dr
      JOIN drivers da  ON da.id  = dr.driver_a_id
      JOIN drivers dbb ON dbb.id = dr.driver_b_id
      ORDER BY dr.intensity DESC
    `));
  });
  router.get('/api/universe/rivalry/:aId/:bId', (req, res) => {
    const aId = parseInt(req.params.aId, 10),
      bId = parseInt(req.params.bId, 10);
    const a = get('SELECT id, name FROM drivers WHERE id = ?', aId);
    const b = get('SELECT id, name FROM drivers WHERE id = ?', bId);
    if (!a || !b) return res.status(404).json({
      error: 'Driver not found'
    });
    const rels = all(`
      SELECT * FROM driver_relationships
      WHERE (driver_a_id = ? AND driver_b_id = ?) OR (driver_a_id = ? AND driver_b_id = ?)
    `, aId, bId, bId, aId);
    const rows = all(`
      SELECT rw.id AS wid, s.year, rw.round_number, rw.race_name,
        srA.finishing_position AS fa, srA.dnf AS dnfa, srA.qualifying_position AS qa,
        srB.finishing_position AS fb, srB.dnf AS dnfb, srB.qualifying_position AS qb
      FROM race_weekends rw
      JOIN seasons s ON s.id = rw.season_id
      JOIN session_results srA ON srA.race_weekend_id = rw.id AND srA.driver_id = ? AND srA.session_type = 'race'
      JOIN session_results srB ON srB.race_weekend_id = rw.id AND srB.driver_id = ? AND srB.session_type = 'race'
      ORDER BY s.year, rw.round_number
    `, aId, bId);
    let raceA = 0,
      raceB = 0,
      qualiA = 0,
      qualiB = 0,
      winsA = 0,
      winsB = 0;
    for (const r of rows) {
      const fa = r.dnfa ? null : r.fa,
        fb = r.dnfb ? null : r.fb;
      if (fa != null && fb != null) fa < fb ? raceA++ : raceB++;else if (fa != null) raceA++;else if (fb != null) raceB++;
      if (r.qa != null && r.qb != null) r.qa < r.qb ? qualiA++ : r.qb < r.qa ? qualiB++ : 0;
      if (fa === 1) winsA++;
      if (fb === 1) winsB++;
    }
    res.json({
      driver_a: a,
      driver_b: b,
      relationships: rels,
      h2h: {
        races_together: rows.length,
        race_a: raceA,
        race_b: raceB,
        quali_a: qualiA,
        quali_b: qualiB,
        wins_a: winsA,
        wins_b: winsB
      },
      recent: rows.slice(-10)
    });
  });
  router.get('/api/universe/events', (req, res) => {
    const season = req.query.season ? parseInt(req.query.season, 10) : null;
    const limit = Math.min(parseInt(req.query.limit ?? '50', 10), 200);
    const rows = season != null ? all(`SELECT ue.*, d.name AS driver_name, t.name AS team_name FROM universe_events ue
             LEFT JOIN drivers d ON d.id = ue.driver_id LEFT JOIN teams t ON t.id = ue.team_id
             WHERE ue.season = ? ORDER BY ue.id DESC LIMIT ?`, season, limit) : all(`SELECT ue.*, d.name AS driver_name, t.name AS team_name FROM universe_events ue
             LEFT JOIN drivers d ON d.id = ue.driver_id LEFT JOIN teams t ON t.id = ue.team_id
             ORDER BY ue.id DESC LIMIT ?`, limit);
    res.json(rows);
  });
  router.get('/api/universe/hall-of-fame', (_req, res) => {
    const inductees = all(`
      SELECT h.inducted_season, h.citation, d.id, d.name, d.nationality, d.number,
             csp.total_wins, csp.total_podiums, csp.total_poles, csp.total_points,
             csp.world_championships, csp.total_race_starts
      FROM hall_of_fame h
      JOIN drivers d ON d.id = h.driver_id
      LEFT JOIN career_stats_precomputed csp ON csp.driver_id = d.id
      ORDER BY csp.world_championships DESC, csp.total_wins DESC
    `);
    const notIn = all(`
      SELECT d.id, d.name, csp.total_wins wins, csp.world_championships wc
      FROM drivers d JOIN career_stats_precomputed csp ON csp.driver_id = d.id
      WHERE d.id NOT IN (SELECT driver_id FROM hall_of_fame)
    `);
    const candidates = notIn.map(d => {
      const e = hofEligibility(db, Number(d.id));
      const s = e.stats;
      const progress = Math.max(s.championships / 2, s.championships >= 1 ? s.wins / 25 : 0, s.wins / 40, s.legacy / 300);
      return {
        id: d.id,
        name: d.name,
        wins: s.wins,
        championships: s.championships,
        legacy: s.legacy,
        progress: Math.min(1, Math.round(progress * 100) / 100),
        met: e.met
      };
    }).filter(c => c.progress >= 0.35).sort((a, b) => b.progress - a.progress).slice(0, 8);
    res.json({
      inductees,
      candidates,
      criteria: HOF_CRITERIA.map(c => c.label)
    });
  });
  router.post('/api/universe/hall-of-fame', (req, res) => {
    const {
      driver_id,
      citation
    } = req.body ?? {};
    if (!driver_id) return res.status(400).json({
      error: 'driver_id required'
    });
    const cur = get('SELECT year FROM seasons WHERE is_current = 1');
    run('INSERT OR REPLACE INTO hall_of_fame (driver_id, inducted_season, citation) VALUES (?,?,?)', Number(driver_id), cur ? Number(cur.year) : null, citation ?? null);
    res.json({
      ok: true
    });
  });
  router.get('/api/universe/legendary-races', (_req, res) => {
    const races = all(`
      SELECT rw.id, rw.race_name, rw.round_number, rw.weather, rw.safety_cars,
             rw.is_extrapolated, s.year,
             t.name AS track_name, t.country
      FROM race_weekends rw
      JOIN seasons s ON s.id = rw.season_id
      JOIN tracks t ON t.id = rw.track_id
      WHERE EXISTS (SELECT 1 FROM session_results sr WHERE sr.race_weekend_id = rw.id AND sr.session_type = 'race')
    `);
    const scored = races.map(rw => {
      const results = all(`
        SELECT sr.finishing_position, sr.grid_position, sr.dnf, sr.grand_slam, d.name
        FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
        WHERE sr.race_weekend_id = ? AND sr.session_type = 'race'
      `, rw.id);
      let score = 0;
      const reasons = [];
      const winner = results.find(r => r.finishing_position === 1);
      if (winner?.grid_position >= 10) {
        score += winner.grid_position;
        reasons.push(`${winner.name} won from P${winner.grid_position}`);
      }
      const maxGain = Math.max(0, ...results.filter(r => !r.dnf && r.grid_position && r.finishing_position).map(r => r.grid_position - r.finishing_position));
      if (maxGain >= 8) {
        score += maxGain * 0.7;
        reasons.push(`+${maxGain} biggest comeback`);
      }
      const frontDnfs = results.filter(r => r.dnf && r.grid_position != null && r.grid_position <= 3).length;
      if (frontDnfs) {
        score += frontDnfs * 5;
        reasons.push(`${frontDnfs} front-row retirement${frontDnfs > 1 ? 's' : ''}`);
      }
      if (rw.weather === 'wet') {
        score += 6;
        reasons.push('wet race');
      }
      if (rw.weather === 'mixed') {
        score += 8;
        reasons.push('wet-dry chaos');
      }
      if (rw.safety_cars >= 2) {
        score += 4;
        reasons.push(`${rw.safety_cars} safety cars`);
      }
      if (results.some(r => r.grand_slam)) {
        score += 10;
        reasons.push('grand slam');
      }
      const dnfs = results.filter(r => r.dnf).length;
      if (dnfs >= 4) {
        score += dnfs;
        reasons.push(`${dnfs} retirements`);
      }
      return {
        ...rw,
        drama_score: Math.round(score * 10) / 10,
        reasons,
        winner: winner?.name ?? null
      };
    }).filter(r => r.drama_score >= 8).sort((a, b) => b.drama_score - a.drama_score).slice(0, 25);
    res.json(scored);
  });
  router.get('/api/universe/circuit-records', (_req, res) => {
    const tracks = all('SELECT * FROM tracks ORDER BY name');
    const out = tracks.map(t => {
      const races = get('SELECT COUNT(*) n FROM race_weekends rw WHERE rw.track_id = ? AND EXISTS (SELECT 1 FROM session_results sr WHERE sr.race_weekend_id = rw.id)', t.id)?.n ?? 0;
      const mostWins = get(`
        SELECT d.name, COUNT(*) AS n FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN drivers d ON d.id = sr.driver_id
        WHERE rw.track_id = ? AND sr.finishing_position = 1 AND sr.session_type = 'race'
        GROUP BY sr.driver_id ORDER BY n DESC, d.name LIMIT 1
      `, t.id);
      const mostPoles = get(`
        SELECT d.name, COUNT(*) AS n FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN drivers d ON d.id = sr.driver_id
        WHERE rw.track_id = ? AND sr.qualifying_position = 1 AND sr.session_type = 'race'
        GROUP BY sr.driver_id ORDER BY n DESC, d.name LIMIT 1
      `, t.id);
      const lastWinner = get(`
        SELECT d.name, s.year FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        JOIN drivers d ON d.id = sr.driver_id
        WHERE rw.track_id = ? AND sr.finishing_position = 1 AND sr.session_type = 'race'
        ORDER BY s.year DESC LIMIT 1
      `, t.id);
      const biggestComeback = get(`
        SELECT d.name, s.year, (sr.grid_position - sr.finishing_position) AS gained, sr.finishing_position
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        JOIN drivers d ON d.id = sr.driver_id
        WHERE rw.track_id = ? AND sr.session_type = 'race' AND sr.dnf = 0
          AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
        ORDER BY gained DESC LIMIT 1
      `, t.id);
      return {
        ...t,
        races_held: Number(races),
        most_wins: mostWins ?? null,
        most_poles: mostPoles ?? null,
        last_winner: lastWinner ?? null,
        biggest_comeback: biggestComeback ?? null
      };
    }).filter(t => t.races_held > 0);
    res.json(out);
  });
  router.get('/api/universe/contracts', (_req, res) => {
    res.json(all(`
      SELECT dc.*, d.name AS driver_name, t.name AS team_name, t.color_primary AS team_color
      FROM driver_contracts dc
      JOIN drivers d ON d.id = dc.driver_id
      JOIN teams t ON t.id = dc.team_id
      ORDER BY dc.status = 'active' DESC, dc.end_season, t.name
    `));
  });
  router.post('/api/universe/transfer', (req, res) => {
    const {
      driver_id,
      team_id,
      season
    } = req.body ?? {};
    if (!driver_id || !team_id || !season) {
      return res.status(400).json({
        error: 'driver_id, team_id and season are required'
      });
    }
    const seasonRow = get('SELECT id, year, locked FROM seasons WHERE year = ?', Number(season));
    if (seasonRow?.locked) return res.status(403).json({
      error: `Season ${season} is locked`
    });
    const driver = get('SELECT name FROM drivers WHERE id = ?', Number(driver_id));
    const team = get('SELECT name FROM teams WHERE id = ?', Number(team_id));
    if (!driver || !team) return res.status(404).json({
      error: 'Driver or team not found'
    });
    const prevTeam = get(`
      SELECT t.name FROM driver_team_history dth JOIN teams t ON t.id = dth.team_id
      WHERE dth.driver_id = ? AND dth.season = ?`, Number(driver_id), Number(season));
    run(`
      INSERT INTO driver_team_history (driver_id, team_id, season) VALUES (?,?,?)
      ON CONFLICT(driver_id, season) DO UPDATE SET team_id = excluded.team_id
    `, Number(driver_id), Number(team_id), Number(season));
    run(`UPDATE driver_contracts SET status = 'terminated' WHERE driver_id = ? AND status = 'active'`, Number(driver_id));
    run(`
      INSERT INTO driver_contracts (driver_id, team_id, start_season, end_season, role, status)
      VALUES (?,?,?,?, 'driver', 'active')
      ON CONFLICT(driver_id, start_season) DO UPDATE SET team_id = excluded.team_id, status = 'active', end_season = excluded.end_season
    `, Number(driver_id), Number(team_id), Number(season), Number(season) + 2);
    run(`
      INSERT INTO universe_events (season, event_type, headline, detail, driver_id, team_id)
      VALUES (?,?,?,?,?,?)
    `, Number(season), 'transfer', `${driver.name} joins ${team.name}`, prevTeam ? `Moves from ${prevTeam.name} for the ${season} season.` : `Signs for the ${season} season.`, Number(driver_id), Number(team_id));
    publishEventNews(db, {
      season: Number(season),
      source: 'sky',
      category: 'transfer_rumor',
      headline: `OFFICIAL: ${driver.name} signs for ${team.name}`,
      summary: prevTeam ? `${driver.name} leaves ${prevTeam.name} to join ${team.name} for ${season} — one of the moves of the silly season.` : `${driver.name} joins ${team.name} for ${season}.`,
      importance: 4,
      driverIds: [Number(driver_id)],
      teamId: Number(team_id)
    });
    res.json({
      ok: true,
      driver: driver.name,
      team: team.name,
      season: Number(season)
    });
  });
  router.post('/api/universe/retire', (req, res) => {
    const {
      driver_id,
      season
    } = req.body ?? {};
    if (!driver_id) return res.status(400).json({
      error: 'driver_id required'
    });
    const driver = get('SELECT name FROM drivers WHERE id = ?', Number(driver_id));
    if (!driver) return res.status(404).json({
      error: 'Driver not found'
    });
    const cur = get('SELECT year FROM seasons WHERE is_current = 1');
    const retireYear = Number(season ?? cur?.year ?? 0);
    run('UPDATE drivers SET retired_season = ? WHERE id = ?', retireYear, Number(driver_id));
    run(`UPDATE driver_contracts SET status = 'terminated' WHERE driver_id = ? AND status = 'active'`, Number(driver_id));
    run(`DELETE FROM driver_team_history WHERE driver_id = ? AND season > ?`, Number(driver_id), retireYear);
    run(`INSERT INTO universe_events (season, event_type, headline, detail, driver_id)
         VALUES (?,?,?,?,?)`, retireYear, 'retirement', `${driver.name} announces retirement`, `Bows out of Formula 1 at the end of the ${retireYear} season.`, Number(driver_id));
    const career = get('SELECT total_wins w, total_podiums p, total_poles po, world_championships wc, total_race_starts st FROM career_stats_precomputed WHERE driver_id = ?', Number(driver_id));
    publishEventNews(db, {
      season: retireYear,
      source: 'formula1',
      category: 'driver_spotlight',
      headline: `${driver.name} retires: a career in numbers`,
      summary: career ? `${career.st} starts · ${career.w} wins · ${career.p} podiums · ${career.po} poles · ${career.wc} World Championship${Number(career.wc) === 1 ? '' : 's'}. The paddock rises to applaud one of its own.` : `The paddock bids farewell to ${driver.name}.`,
      importance: 5,
      driverIds: [Number(driver_id)]
    });
    res.json({
      ok: true,
      driver: driver.name,
      retired_season: retireYear
    });
  });
  router.post('/api/universe/unretire', (req, res) => {
    const {
      driver_id
    } = req.body ?? {};
    if (!driver_id) return res.status(400).json({
      error: 'driver_id required'
    });
    run('UPDATE drivers SET retired_season = NULL WHERE id = ?', Number(driver_id));
    res.json({
      ok: true
    });
  });
  router.get('/api/universe/saves', (_req, res) => {
    fs.mkdirSync(SAVES_DIR, {
      recursive: true
    });
    const files = fs.readdirSync(SAVES_DIR).filter(f => f.endsWith('.db'));
    res.json(files.map(f => {
      const st = fs.statSync(path.join(SAVES_DIR, f));
      return {
        name: f.replace(/\.db$/, ''),
        size: st.size,
        created: st.mtime.toISOString()
      };
    }).sort((a, b) => b.created.localeCompare(a.created)));
  });
  router.post('/api/universe/saves', (req, res) => {
    const name = String(req.body?.name ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `save-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;
    fs.mkdirSync(SAVES_DIR, {
      recursive: true
    });
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    fs.copyFileSync(DB_PATH, path.join(SAVES_DIR, `${name}.db`));
    res.json({
      ok: true,
      name
    });
  });
  router.post('/api/universe/saves/:name/restore', (req, res) => {
    const name = String(req.params.name).replace(/[^a-zA-Z0-9_-]/g, '');
    const file = path.join(SAVES_DIR, `${name}.db`);
    if (!fs.existsSync(file)) return res.status(404).json({
      error: 'Save not found'
    });
    fs.writeFileSync(path.join(SAVES_DIR, 'restore-pending.json'), JSON.stringify({
      name,
      file,
      requested: new Date().toISOString()
    }));
    res.json({
      ok: true,
      message: `Restore staged. Restart the backend to load universe "${name}". Current universe will be backed up automatically.`
    });
  });
  router.get('/api/season/:year/documentary', (req, res) => {
    const year = parseInt(req.params.year, 10);
    const doc = get('SELECT * FROM season_documentaries WHERE season = ?', year);
    res.json(doc ?? {
      season: year,
      body: null
    });
  });
  router.post('/api/season/:year/documentary', async (req, res) => {
    const year = parseInt(req.params.year, 10);
    if (!anyProviderConfigured()) return res.status(500).json({
      error: 'No AI provider configured'
    });
    const existing = get('SELECT * FROM season_documentaries WHERE season = ?', year);
    if (existing && !req.body?.force) return res.json(existing);
    const season = get('SELECT id FROM seasons WHERE year = ?', year);
    if (!season) return res.status(404).json({
      error: 'Season not found'
    });
    const standings = all(`
      SELECT d.name, t.name AS team, COALESCE(SUM(sr.points),0) AS pts,
        COUNT(*) FILTER (WHERE sr.finishing_position=1 AND sr.session_type='race') AS wins,
        COUNT(*) FILTER (WHERE sr.dnf=1) AS dnfs
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      JOIN teams t ON t.id = dth.team_id
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
        AND sr.session_type IN ('race','sprint')
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
      WHERE dth.season = ? GROUP BY d.id ORDER BY pts DESC
    `, Number(season.id), year);
    if (!standings.length || !standings[0].pts) return res.status(400).json({
      error: 'No results in this season yet'
    });
    const raceWinners = all(`
      SELECT rw.round_number, rw.race_name, d.name AS winner, sr.grid_position, rw.weather
      FROM race_weekends rw
      JOIN session_results sr ON sr.race_weekend_id = rw.id AND sr.finishing_position = 1 AND sr.session_type = 'race'
      JOIN drivers d ON d.id = sr.driver_id
      WHERE rw.season_id = ? ORDER BY rw.round_number
    `, Number(season.id));
    const events = all('SELECT event_type, headline FROM universe_events WHERE season = ? LIMIT 15', year);
    const prompt = `You are writing the narration script for "Grid26: The ${year} Season", a season-review documentary in the style of F1's official season reviews. Write 800-1100 words of flowing prose, past tense, no headers or bullet points. Cover: the title fight arc (who led when, momentum swings), the champion's defining moments, the biggest surprises and disappointments, and a closing reflection. Use ONLY these verified facts — never invent results.

FINAL STANDINGS (points, wins, DNFs):
${standings.slice(0, 12).map((s, i) => `P${i + 1} ${s.name} (${s.team}) — ${s.pts} pts, ${s.wins} wins, ${s.dnfs} DNFs`).join('\n')}

RACE WINNERS IN ORDER:
${raceWinners.map(r => `R${r.round_number} ${r.race_name}: ${r.winner}${r.grid_position > 5 ? ` (from P${r.grid_position})` : ''}${r.weather && r.weather !== 'dry' ? ` [${r.weather}]` : ''}`).join('\n')}

${events.length ? `SEASON EVENTS:\n${events.map(e => `• ${e.headline}`).join('\n')}` : ''}

Champion: ${standings[0].name}. Runner-up: ${standings[1]?.name}. Title margin: ${standings[0].pts - (standings[1]?.pts ?? 0)} points. State these exactly.`;
    try {
      const result = await generate(db, {
        kind: 'documentary',
        refId: year,
        prompt,
        force: !!req.body?.force,
        maxTokens: 3000,
        temperature: 0.7
      });
      const body = result.text ?? existing?.body;
      const title = `Grid26: The ${year} Season`;
      run(`INSERT INTO season_documentaries (season, title, body) VALUES (?,?,?)
           ON CONFLICT(season) DO UPDATE SET title = excluded.title, body = excluded.body`, year, title, body);
      res.json({
        season: year,
        title,
        body
      });
    } catch (e) {
      res.status(502).json({
        error: e.message
      });
    }
  });
  return router;
}
