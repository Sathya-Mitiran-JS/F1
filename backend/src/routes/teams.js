import { Router } from 'express';
export function teamsRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  router.get('/api/teams', (_req, res) => {
    const rows = all(`
      SELECT
        t.*,
        COUNT(DISTINCT dth.driver_id) AS driver_count
      FROM teams t
      LEFT JOIN driver_team_history dth ON dth.team_id = t.id
      GROUP BY t.id
      ORDER BY t.is_fictional ASC, t.name ASC
    `);
    res.json(rows);
  });
  router.get('/api/team/:id', (req, res) => {
    const teamId = parseInt(req.params.id, 10);
    const team = get('SELECT * FROM teams WHERE id = ?', teamId);
    if (!team) return res.status(404).json({
      error: 'Team not found'
    });
    const curYearRow = get('SELECT year FROM seasons WHERE is_current = 1');
    const curYear = curYearRow ? curYearRow.year : null;
    const latestSeason = get(`
      SELECT season FROM driver_team_history
      WHERE team_id = ? ${curYear != null ? 'AND season <= ?' : ''}
      ORDER BY season DESC LIMIT 1
    `, ...(curYear != null ? [teamId, curYear] : [teamId]));
    const currentSeason = latestSeason ? latestSeason.season : null;
    const drivers = currentSeason ? all(`
      SELECT
        d.id, d.name, d.short_name, d.number, d.nationality,
        d.is_fictional, d.date_of_birth, d.helmet_colors,
        csp.total_race_starts, csp.total_wins, csp.total_podiums,
        csp.total_poles, csp.total_fastest_laps, csp.total_points,
        csp.total_dnfs, csp.world_championships, csp.best_finish,
        csp.average_finish, csp.driver_of_day_count
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      LEFT JOIN career_stats_precomputed csp ON csp.driver_id = d.id
      WHERE dth.team_id = ? AND dth.season = ?
      ORDER BY d.name
    `, teamId, currentSeason) : [];
    let seasonStats = null;
    if (currentSeason) {
      const seasonRow = get('SELECT id FROM seasons WHERE year = ?', currentSeason);
      if (seasonRow) {
        seasonStats = get(`
          SELECT
            ? AS season,
            COALESCE(SUM(sr.points), 0)                                            AS points,
            COUNT(*) FILTER (WHERE sr.finishing_position = 1)                      AS wins,
            COUNT(*) FILTER (WHERE sr.finishing_position <= 3
                               AND sr.finishing_position IS NOT NULL)               AS podiums,
            COUNT(*) FILTER (WHERE sr.dnf = 1)                                     AS dnfs,
            COUNT(*) FILTER (WHERE sr.classified = 1)                              AS races,
            COUNT(*) FILTER (WHERE sr.fastest_lap = 1)                             AS fastest_laps,
            COUNT(*) FILTER (WHERE sr.qualifying_position = 1)                     AS poles
          FROM driver_team_history dth
          JOIN session_results sr
            ON sr.driver_id = dth.driver_id
            AND sr.session_type = 'race'
            AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
          WHERE dth.team_id = ? AND dth.season = ?
        `, currentSeason, seasonRow.id, teamId, currentSeason);
      }
    }
    let driverStatsSideBySide = [];
    if (currentSeason && drivers.length > 0) {
      const seasonRow = get('SELECT id FROM seasons WHERE year = ?', currentSeason);
      if (seasonRow) {
        driverStatsSideBySide = all(`
          SELECT
            d.id, d.name,
            COALESCE(SUM(sr.points), 0)                                            AS points,
            COUNT(*) FILTER (WHERE sr.finishing_position = 1)                      AS wins,
            COUNT(*) FILTER (WHERE sr.finishing_position <= 3
                               AND sr.finishing_position IS NOT NULL)               AS podiums,
            COUNT(*) FILTER (WHERE sr.dnf = 1)                                     AS dnfs,
            COUNT(*) FILTER (WHERE sr.classified = 1)                              AS races,
            COUNT(*) FILTER (WHERE sr.fastest_lap = 1)                             AS fastest_laps,
            COUNT(*) FILTER (WHERE sr.qualifying_position = 1)                     AS poles
          FROM driver_team_history dth
          JOIN drivers d ON d.id = dth.driver_id
          LEFT JOIN session_results sr
            ON sr.driver_id = dth.driver_id
            AND sr.session_type = 'race'
            AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
          WHERE dth.team_id = ? AND dth.season = ?
          GROUP BY d.id
          ORDER BY points DESC
        `, seasonRow.id, teamId, currentSeason);
      }
    }
    res.json({
      ...team,
      current_season: currentSeason,
      drivers,
      season_stats: seasonStats,
      driver_stats_comparison: driverStatsSideBySide
    });
  });
  return router;
}
