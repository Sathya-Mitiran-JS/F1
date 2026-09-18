import { Router } from 'express';
export function driversRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  router.get('/api/drivers', (_req, res) => {
    let latestSeason = get(`
      SELECT s.year FROM seasons s
      WHERE s.is_current = 1
      LIMIT 1
    `);
    if (!latestSeason) {
      latestSeason = get(`
        SELECT s.year FROM seasons s
        WHERE EXISTS (SELECT 1 FROM driver_team_history dth WHERE dth.season = s.year)
        ORDER BY s.year DESC LIMIT 1
      `);
    }
    const currentYear = latestSeason ? latestSeason.year : null;
    const rows = all(`
      SELECT
        d.id, d.name, d.short_name, d.number, d.nationality, d.is_fictional,
        d.date_of_birth, d.helmet_colors, d.uniform_colors,
        t.id   AS team_id,
        t.name AS team,
        t.color_primary AS team_color,
        csp.total_race_starts, csp.total_wins, csp.total_podiums,
        csp.total_poles, csp.total_fastest_laps, csp.total_points,
        csp.total_dnfs, csp.world_championships, csp.best_finish,
        csp.average_finish, csp.driver_of_day_count
      FROM drivers d
      LEFT JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?
      LEFT JOIN teams t ON t.id = dth.team_id
      LEFT JOIN career_stats_precomputed csp ON csp.driver_id = d.id
      ORDER BY d.name
    `, currentYear);
    res.json(rows);
  });
  router.get('/api/driver/:id', (req, res) => {
    const id = parseInt(req.params.id, 10);
    const driver = get(`
      SELECT d.*, csp.total_race_starts, csp.total_wins, csp.total_podiums,
             csp.total_poles, csp.total_fastest_laps, csp.total_points,
             csp.total_dnfs, csp.world_championships, csp.best_finish,
             csp.worst_finish, csp.average_finish, csp.driver_of_day_count,
             csp.last_updated,
             csh.data_confidence, csh.notes AS stats_notes
      FROM drivers d
      LEFT JOIN career_stats_precomputed csp ON csp.driver_id = d.id
      LEFT JOIN career_stats_historical  csh ON csh.driver_id = d.id
      WHERE d.id = ?
    `, id);
    if (!driver) return res.status(404).json({
      error: 'Driver not found'
    });
    const season_breakdown = all(`
      SELECT
        s.year,
        t.name          AS team,
        t.color_primary AS team_color,
        COALESCE(SUM(sr.points), 0)                                        AS points,
        COUNT(*) FILTER (WHERE sr.finishing_position = 1)                  AS wins,
        COUNT(*) FILTER (WHERE sr.finishing_position <= 3
                           AND sr.finishing_position IS NOT NULL)           AS podiums,
        COUNT(*) FILTER (WHERE sr.dnf = 1)                                 AS dnfs,
        COUNT(*) FILTER (WHERE sr.classified = 1)                          AS races,
        COUNT(*) FILTER (WHERE sr.qualifying_position = 1)                 AS poles
      FROM seasons s
      JOIN driver_team_history dth ON dth.season = s.year AND dth.driver_id = ?
      JOIN teams t ON t.id = dth.team_id
      LEFT JOIN race_weekends rw ON rw.season_id = s.id
      LEFT JOIN session_results sr
        ON sr.race_weekend_id = rw.id
        AND sr.driver_id = ?
        AND sr.session_type = 'race'
      GROUP BY s.year
      ORDER BY s.year
    `, id, id);
    res.json({
      ...driver,
      season_breakdown
    });
  });
  router.get('/api/driver/:id/h2h/:year', (req, res) => {
    const driverId = parseInt(req.params.id, 10);
    const year = parseInt(req.params.year, 10);
    const season = get('SELECT id FROM seasons WHERE year = ?', year);
    if (!season) return res.status(404).json({
      error: `Season ${year} not found`
    });
    const driverTeam = get('SELECT team_id FROM driver_team_history WHERE driver_id = ? AND season = ?', driverId, year);
    if (!driverTeam) return res.status(404).json({
      error: 'Driver did not compete that season'
    });
    const teammate = get(`
      SELECT d.id, d.name
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      WHERE dth.team_id = ? AND dth.season = ? AND dth.driver_id != ?
      LIMIT 1
    `, driverTeam.team_id, year, driverId);
    const driver = get('SELECT id, name FROM drivers WHERE id = ?', driverId);
    const races = all(`
      SELECT
        rw.id AS race_weekend_id,
        rw.round_number,
        rw.race_name,
        rw.race_date,
        srA.qualifying_position AS a_qualifying_position,
        srA.finishing_position  AS a_finishing_position,
        srA.dnf                 AS a_dnf,
        srB.qualifying_position AS b_qualifying_position,
        srB.finishing_position  AS b_finishing_position,
        srB.dnf                 AS b_dnf
      FROM race_weekends rw
      LEFT JOIN session_results srA
        ON srA.race_weekend_id = rw.id AND srA.driver_id = ? AND srA.session_type = 'race'
      LEFT JOIN session_results srB
        ON srB.race_weekend_id = rw.id AND srB.driver_id = ? AND srB.session_type = 'race'
      WHERE rw.season_id = ?
      ORDER BY rw.round_number
    `, driverId, teammate ? teammate.id : null, season.id);
    let raceWinsA = 0,
      raceWinsB = 0;
    let qualiWinsA = 0,
      qualiWinsB = 0;
    for (const r of races) {
      const aFin = r.a_finishing_position;
      const bFin = r.b_finishing_position;
      if (aFin !== null && bFin !== null && !r.a_dnf && !r.b_dnf) {
        if (aFin < bFin) raceWinsA++;else if (bFin < aFin) raceWinsB++;
      } else if (aFin !== null && !r.a_dnf && (bFin === null || r.b_dnf)) {
        raceWinsA++;
      } else if (bFin !== null && !r.b_dnf && (aFin === null || r.a_dnf)) {
        raceWinsB++;
      }
      const aQ = r.a_qualifying_position;
      const bQ = r.b_qualifying_position;
      if (aQ !== null && bQ !== null) {
        if (aQ < bQ) qualiWinsA++;else if (bQ < aQ) qualiWinsB++;
      }
    }
    res.json({
      driver_a: {
        id: driver?.id,
        name: driver?.name
      },
      driver_b: teammate ? {
        id: teammate.id,
        name: teammate.name
      } : null,
      year,
      races,
      aggregate: {
        race_wins_a: raceWinsA,
        race_wins_b: raceWinsB,
        quali_wins_a: qualiWinsA,
        quali_wins_b: qualiWinsB
      }
    });
  });
  return router;
}
