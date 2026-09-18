import { Router } from 'express';
export function racesRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  router.get('/api/race/:id/results', (req, res) => {
    const wid = parseInt(req.params.id, 10);
    const weekend = get(`
      SELECT rw.id, rw.season_id, s.year
      FROM race_weekends rw
      JOIN seasons s ON s.id = rw.season_id
      WHERE rw.id = ?
    `, wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    const rows = all(`
      SELECT
        sr.id,
        sr.finishing_position  AS position,
        sr.qualifying_position,
        sr.grid_position,
        sr.points,
        sr.dnf, sr.dnf_reason,
        sr.fastest_lap, sr.driver_of_day, sr.podium, sr.classified,
        d.id   AS driver_id,
        d.name AS driver,
        d.number,
        d.nationality,
        t.name          AS team,
        t.color_primary AS team_color,
        t.id            AS team_id
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?
      JOIN teams t ON t.id = dth.team_id
      WHERE sr.race_weekend_id = ? AND sr.session_type = 'race'
      ORDER BY
        CASE WHEN sr.finishing_position IS NULL OR sr.dnf = 1 THEN 9999
             ELSE sr.finishing_position END ASC
    `, weekend.year, wid);
    res.json(rows);
  });
  router.get('/api/tracks', (_req, res) => {
    const tracks = all('SELECT * FROM tracks ORDER BY name');
    const result = tracks.map(track => {
      const raceCount = get(`
        SELECT COUNT(*) AS n
        FROM race_weekends
        WHERE track_id = ?
      `, track.id);
      const recentWinner = get(`
        SELECT d.name AS driver_name, s.year
        FROM race_weekends rw
        JOIN seasons s ON s.id = rw.season_id
        JOIN session_results sr ON sr.race_weekend_id = rw.id
          AND sr.session_type = 'race'
          AND sr.finishing_position = 1
        JOIN drivers d ON d.id = sr.driver_id
        WHERE rw.track_id = ?
        ORDER BY s.year DESC, rw.round_number DESC
        LIMIT 1
      `, track.id);
      const poleRecord = get(`
        SELECT d.name AS driver_name, s.year
        FROM race_weekends rw
        JOIN seasons s ON s.id = rw.season_id
        JOIN session_results sr ON sr.race_weekend_id = rw.id
          AND sr.session_type = 'race'
          AND sr.qualifying_position = 1
        JOIN drivers d ON d.id = sr.driver_id
        WHERE rw.track_id = ?
        ORDER BY s.year DESC, rw.round_number DESC
        LIMIT 1
      `, track.id);
      return {
        ...track,
        race_count: Number(raceCount?.n ?? 0),
        most_recent_winner: recentWinner ?? null,
        pole_record: poleRecord ?? null
      };
    });
    res.json(result);
  });
  router.get('/api/race/:id', (req, res) => {
    const wid = parseInt(req.params.id, 10);
    const row = get(`
      SELECT
        rw.id, rw.round_number, rw.race_name, rw.race_date,
        rw.is_extrapolated, rw.result_locked, rw.result_origin, rw.source_url, rw.is_sprint_weekend, rw.narrative,
        s.year AS season_year,
        t.id   AS track_id,
        t.name AS track_name,
        t.circuit_name,
        t.city, t.country,
        t.circuit_length_km
      FROM race_weekends rw
      JOIN seasons s ON s.id = rw.season_id
      JOIN tracks t ON t.id = rw.track_id
      WHERE rw.id = ?
    `, wid);
    if (!row) return res.status(404).json({
      error: 'Race weekend not found'
    });
    res.json(row);
  });
  return router;
}
