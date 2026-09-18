import { Router } from 'express';
import { allComebacks } from '../universe/comebacks.js';
export function statsRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  router.get('/api/stats/season/:year', (req, res) => {
    const year = parseInt(req.params.year, 10);
    const season = get('SELECT id FROM seasons WHERE year = ?', year);
    if (!season) return res.status(404).json({
      error: 'Season not found'
    });
    const seasonId = Number(season.id);
    const totalRounds = get('SELECT COUNT(*) n FROM race_weekends WHERE season_id = ?', seasonId)?.n ?? 0;
    const completedRounds = get(`
      SELECT COUNT(DISTINCT rw.id) n FROM race_weekends rw
      WHERE rw.season_id = ? AND EXISTS (
        SELECT 1 FROM session_results sr WHERE sr.race_weekend_id = rw.id AND sr.session_type = 'race')
    `, seasonId)?.n ?? 0;
    const rows = all(`
      SELECT d.id, d.name, t.name AS team, t.color_primary AS team_color, t.id AS team_id,
        COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')), 0) AS points,
        COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race') AS wins,
        COUNT(*) FILTER (WHERE sr.finishing_position <= 3 AND sr.finishing_position IS NOT NULL AND sr.session_type='race') AS podiums,
        COUNT(*) FILTER (WHERE sr.qualifying_position = 1 AND sr.session_type='race') AS poles,
        COUNT(*) FILTER (WHERE sr.session_type='race') AS entries,
        COUNT(*) FILTER (WHERE sr.dnf = 1 AND sr.session_type='race') AS dnfs,
        AVG(sr.grid_position)      FILTER (WHERE sr.session_type='race') AS avg_grid,
        AVG(sr.finishing_position) FILTER (WHERE sr.session_type='race' AND sr.classified = 1) AS avg_finish,
        SUM(sr.grid_position - sr.finishing_position)
          FILTER (WHERE sr.session_type='race' AND sr.classified = 1
                    AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL) AS positions_gained,
        COUNT(*) FILTER (WHERE sr.fastest_lap = 1 AND sr.session_type='race') AS fastest_laps
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      JOIN teams t ON t.id = dth.team_id
      LEFT JOIN session_results sr ON sr.driver_id = d.id
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
      WHERE dth.season = ?
      GROUP BY d.id ORDER BY points DESC, wins DESC
    `, seasonId, year);
    const consistency = {};
    for (const r of rows) {
      const fins = all(`
        SELECT sr.finishing_position p FROM session_results sr
        WHERE sr.driver_id = ? AND sr.session_type = 'race' AND sr.classified = 1
          AND sr.finishing_position IS NOT NULL
          AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
      `, r.id, seasonId).map(x => x.p);
      if (fins.length >= 2) {
        const mean = fins.reduce((a, b) => a + b, 0) / fins.length;
        const sd = Math.sqrt(fins.reduce((a, b) => a + (b - mean) ** 2, 0) / fins.length);
        consistency[r.id] = Math.round(sd * 100) / 100;
      } else consistency[r.id] = null;
    }
    const teamPts = {};
    for (const r of rows) teamPts[r.team_id] = (teamPts[r.team_id] ?? 0) + Number(r.points);
    const roundsLeft = totalRounds - completedRounds;
    const maxRemaining = roundsLeft * 26;
    const leaderPts = Number(rows[0]?.points ?? 0);
    const alive = rows.filter(r => leaderPts - Number(r.points) <= maxRemaining);
    let probSum = 0;
    const rawProb = {};
    if (completedRounds > 0 && roundsLeft > 0) {
      const totalPtsAll = rows.reduce((a, r) => a + Number(r.points), 0);
      const leaguePpr = totalPtsAll / (completedRounds * Math.max(rows.length, 1));
      const priorN = Math.max(2, Math.min(9, totalRounds * 0.55 - completedRounds * 0.4));
      const spread = Math.max(7, Math.sqrt(roundsLeft) * 8.5);
      for (const r of alive) {
        const pts = Number(r.points);
        const blendedPpr = (pts + leaguePpr * priorN) / (completedRounds + priorN);
        const projected = pts + blendedPpr * roundsLeft;
        const w = Math.exp(projected / spread);
        rawProb[r.id] = w;
        probSum += w;
      }
    } else if (roundsLeft <= 0 && rows.length) {
      rawProb[rows[0].id] = 1;
      probSum = 1;
    }
    res.json({
      year,
      total_rounds: totalRounds,
      completed_rounds: completedRounds,
      drivers: rows.map((r, i) => ({
        position: i + 1,
        ...r,
        avg_grid: r.avg_grid != null ? Math.round(r.avg_grid * 10) / 10 : null,
        avg_finish: r.avg_finish != null ? Math.round(r.avg_finish * 10) / 10 : null,
        consistency_sd: consistency[r.id],
        teammate_advantage_pct: teamPts[r.team_id] > 0 ? Math.round(100 * Number(r.points) / teamPts[r.team_id]) : null,
        championship_probability: rawProb[r.id] != null && probSum > 0 ? Math.round(1000 * rawProb[r.id] / probSum) / 10 : 0
      }))
    });
  });
  router.get('/api/stats/careers', (_req, res) => {
    const rows = all(`
      SELECT d.id, d.name, d.nationality, d.is_fictional, d.retired_season,
        csp.total_race_starts AS starts, csp.total_wins AS wins, csp.total_podiums AS podiums,
        csp.total_poles AS poles, csp.total_fastest_laps AS fastest_laps,
        csp.total_points AS points, csp.total_dnfs AS dnfs,
        csp.world_championships AS championships, csp.best_finish, csp.average_finish
      FROM drivers d
      JOIN career_stats_precomputed csp ON csp.driver_id = d.id
      ORDER BY csp.total_wins DESC, csp.total_points DESC
    `);
    const enriched = rows.map(r => {
      const results = all(`
        SELECT sr.finishing_position p, sr.dnf, s.year
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        WHERE sr.driver_id = ? AND sr.session_type = 'race'
        ORDER BY s.year, rw.round_number
      `, r.id);
      let winStreak = 0,
        maxWinStreak = 0,
        podStreak = 0,
        maxPodStreak = 0,
        ptsStreak = 0,
        maxPtsStreak = 0;
      const winSeasons = new Set();
      for (const x of results) {
        if (x.p === 1 && !x.dnf) {
          winStreak++;
          winSeasons.add(x.year);
        } else winStreak = 0;
        if (!x.dnf && x.p != null && x.p <= 3) podStreak++;else podStreak = 0;
        if (!x.dnf && x.p != null && x.p <= 10) ptsStreak++;else ptsStreak = 0;
        maxWinStreak = Math.max(maxWinStreak, winStreak);
        maxPodStreak = Math.max(maxPodStreak, podStreak);
        maxPtsStreak = Math.max(maxPtsStreak, ptsStreak);
      }
      const starts = Number(r.starts) || 0;
      return {
        ...r,
        win_pct: starts ? Math.round(1000 * Number(r.wins) / starts) / 10 : 0,
        podium_pct: starts ? Math.round(1000 * Number(r.podiums) / starts) / 10 : 0,
        pole_pct: starts ? Math.round(1000 * Number(r.poles) / starts) / 10 : 0,
        points_per_race: starts ? Math.round(100 * Number(r.points) / starts) / 100 : 0,
        seasons_with_wins_grid26: winSeasons.size,
        longest_win_streak_grid26: maxWinStreak,
        longest_podium_streak_grid26: maxPodStreak,
        longest_points_streak_grid26: maxPtsStreak
      };
    });
    res.json(enriched);
  });
  router.get('/api/stats/alltime', (_req, res) => {
    const greatest = all(`
      SELECT d.id, d.name, csp.world_championships wc, csp.total_wins wins,
             csp.total_podiums podiums, csp.total_poles poles, csp.total_points pts,
             csp.total_race_starts starts
      FROM drivers d JOIN career_stats_precomputed csp ON csp.driver_id = d.id
      WHERE csp.total_race_starts > 0
    `).map(r => ({
      ...r,
      greatness: Math.round(10 * (Number(r.wc) * 100 + Number(r.wins) * 10 + Number(r.podiums) * 3 + Number(r.poles) * 4 + (Number(r.starts) ? 200 * Number(r.wins) / Number(r.starts) : 0))) / 10
    })).sort((a, b) => b.greatness - a.greatness).slice(0, 15);
    const grid26Seasons = all(`
      SELECT d.name AS driver, s.year AS season,
        SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')) AS pts,
        COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race') AS wins,
        COUNT(*) FILTER (WHERE sr.session_type='race') AS races
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      JOIN drivers d ON d.id = sr.driver_id
      GROUP BY sr.driver_id, s.year
      HAVING races >= 10 AND wins >= 1
    `).map(r => ({
      driver: r.driver,
      season: r.season,
      source: 'grid26',
      wins: Number(r.wins),
      races: Number(r.races),
      points: Number(r.pts),
      win_pct: Math.round(1000 * Number(r.wins) / Number(r.races)) / 10
    }));
    const histSeasons = all(`
      SELECT driver, season, numeric_value AS win_pct, detail
      FROM historical_records WHERE record_key = 'best_season_win_pct'
    `).map(r => ({
      driver: r.driver,
      season: r.season,
      source: 'historical',
      win_pct: Number(r.numeric_value ?? r.win_pct),
      detail: r.detail
    }));
    const bestSeasons = [...grid26Seasons, ...histSeasons].sort((a, b) => b.win_pct - a.win_pct).slice(0, 15);
    const histComebacks = all(`
      SELECT driver, season, numeric_value AS deficit, detail
      FROM historical_records WHERE record_key = 'biggest_deficit_recovered'
    `).map(r => ({
      ...r,
      source: 'historical'
    }));
    const grid26Comebacks = allComebacks(db).map(c => ({
      driver: c.driver,
      season: c.season,
      deficit: c.deficit,
      recovered: c.recovered,
      won_title: c.won_title,
      final_rank: c.final_rank,
      detail: c.detail,
      source: 'grid26'
    }));
    const comebacks = [...histComebacks.map(h => ({
      ...h,
      recovered: h.deficit,
      won_title: true
    }))].concat(grid26Comebacks).sort((a, b) => (b.recovered ?? b.deficit) - (a.recovered ?? a.deficit)).slice(0, 12);
    const titleMargins = [];
    for (const s of all('SELECT id, year FROM seasons WHERE locked = 1')) {
      const top2 = all(`
        SELECT d.name, SUM(sr.points) pts FROM session_results sr
        JOIN drivers d ON d.id = sr.driver_id
        WHERE sr.session_type IN ('race','sprint')
          AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
        GROUP BY sr.driver_id ORDER BY pts DESC LIMIT 2
      `, Number(s.id));
      if (top2.length === 2) {
        titleMargins.push({
          season: s.year,
          champion: top2[0].name,
          runner_up: top2[1].name,
          margin: Number(top2[0].pts) - Number(top2[1].pts),
          source: 'grid26'
        });
      }
    }
    titleMargins.push({
      season: 2023,
      champion: 'Max Verstappen',
      runner_up: 'Sergio Perez',
      margin: 290,
      source: 'historical'
    });
    titleMargins.sort((a, b) => b.margin - a.margin);
    const histDominance = all(`
      SELECT driver, season, numeric_value AS dominance, detail
      FROM historical_records WHERE record_key = 'season_dominance'
    `).map(r => ({
      ...r,
      source: 'historical'
    }));
    const gridDominance = grid26Seasons.map(r => ({
      driver: r.driver,
      season: r.season,
      source: 'grid26',
      dominance: Math.round(1000 * r.points / (r.races * 26)) / 10,
      detail: `${r.season} — ${r.points} pts from ${r.races} races (${r.wins} wins)`
    })).filter(r => r.dominance >= 40);
    const dominance = [...histDominance, ...gridDominance].sort((a, b) => b.dominance - a.dominance).slice(0, 12);
    const teams = all(`
      SELECT t.name, t.color_primary AS team_color,
        COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race') AS wins,
        COUNT(*) FILTER (WHERE sr.finishing_position <= 3 AND sr.finishing_position IS NOT NULL AND sr.session_type='race') AS podiums,
        COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')), 0) AS pts
      FROM teams t
      JOIN driver_team_history dth ON dth.team_id = t.id
      JOIN seasons s ON s.year = dth.season
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = s.id)
      GROUP BY t.id ORDER BY wins DESC, pts DESC
    `);
    res.json({
      greatest_drivers: greatest,
      best_seasons: bestSeasons,
      biggest_comebacks: comebacks,
      biggest_title_margins: titleMargins.slice(0, 10),
      most_dominant_seasons: dominance,
      greatest_teams: teams
    });
  });
  router.get('/api/stats/teams', (_req, res) => {
    const teams = all('SELECT id, name, color_primary AS team_color, founded_year, is_fictional FROM teams');
    const out = teams.map(t => {
      const seasonHistory = all(`
        SELECT s.year,
          COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')), 0) AS pts,
          COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race') AS wins,
          COUNT(*) FILTER (WHERE sr.dnf = 1 AND sr.session_type='race') AS dnfs,
          COUNT(*) FILTER (WHERE sr.session_type='race') AS entries
        FROM driver_team_history dth
        JOIN seasons s ON s.year = dth.season
        LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
          AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = s.id)
        WHERE dth.team_id = ?
        GROUP BY s.year ORDER BY s.year
      `, t.id);
      const totals = seasonHistory.reduce((a, s) => ({
        pts: a.pts + Number(s.pts),
        wins: a.wins + Number(s.wins),
        dnfs: a.dnfs + Number(s.dnfs),
        entries: a.entries + Number(s.entries)
      }), {
        pts: 0,
        wins: 0,
        dnfs: 0,
        entries: 0
      });
      const attrs = get('SELECT * FROM team_attributes WHERE team_id = ?', t.id);
      return {
        ...t,
        season_history: seasonHistory,
        total_points: totals.pts,
        total_wins: totals.wins,
        win_pct: totals.entries ? Math.round(1000 * totals.wins / totals.entries) / 10 : 0,
        reliability_pct: totals.entries ? Math.round(1000 * (1 - totals.dnfs / totals.entries)) / 10 : null,
        attributes: attrs ?? null
      };
    }).filter(t => t.season_history.length > 0).sort((a, b) => b.total_wins - a.total_wins);
    res.json(out);
  });
  return router;
}
