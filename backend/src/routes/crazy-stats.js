import { Router } from 'express';
export function crazyStatsRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  router.get('/api/crazy-stats', (_req, res) => {
    const mergeHistorical = (key, dbRecord, valueField = 'count', lowerIsBetter = false) => {
      const hist = get(`
        SELECT driver, numeric_value AS value, season, detail
        FROM historical_records WHERE record_key = ?
        ORDER BY numeric_value ${lowerIsBetter ? 'ASC' : 'DESC'} LIMIT 1
      `, key);
      if (!hist) return dbRecord;
      const dbVal = dbRecord?.[valueField] ?? (lowerIsBetter ? Infinity : -Infinity);
      const better = lowerIsBetter ? hist.value < dbVal : hist.value > dbVal;
      if (better) {
        return {
          driver: hist.driver,
          [valueField]: hist.value,
          season: hist.season,
          detail: hist.detail,
          is_historical: true
        };
      }
      return dbRecord;
    };
    const biggest_comeback = get(`
      SELECT
        d.name  AS driver,
        rw.race_name AS race,
        s.year  AS season,
        sr.grid_position AS grid,
        sr.finishing_position AS finish,
        (sr.grid_position - sr.finishing_position) AS positions_gained
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.grid_position IS NOT NULL
        AND sr.finishing_position IS NOT NULL
        AND sr.dnf = 0
        AND sr.session_type = 'race'
      ORDER BY positions_gained DESC
      LIMIT 1
    `) ?? null;
    const biggest_drop = get(`
      SELECT
        d.name  AS driver,
        rw.race_name AS race,
        s.year  AS season,
        sr.grid_position AS grid,
        sr.finishing_position AS finish,
        (sr.finishing_position - sr.grid_position) AS positions_lost
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.grid_position IS NOT NULL
        AND sr.finishing_position IS NOT NULL
        AND sr.session_type = 'race'
      ORDER BY positions_lost DESC
      LIMIT 1
    `) ?? null;
    const allPodiumResults = all(`
      SELECT
        sr.driver_id,
        d.name AS driver_name,
        rw.round_number,
        s.year AS season,
        sr.finishing_position
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race'
      ORDER BY sr.driver_id, s.year, rw.round_number
    `);
    let longestPodiumStreak = null;
    {
      const byDriver = {};
      for (const r of allPodiumResults) {
        if (!byDriver[r.driver_id]) byDriver[r.driver_id] = [];
        byDriver[r.driver_id].push(r);
      }
      for (const [driverId, rows] of Object.entries(byDriver)) {
        let streak = 0;
        let streakStart = null;
        let streakEnd = null;
        let seasonStart = null;
        let seasonEnd = null;
        let bestStreak = 0;
        let bestStart = null,
          bestEnd = null,
          bestSeasonStart = null,
          bestSeasonEnd = null;
        for (const row of rows) {
          const onPodium = row.finishing_position !== null && row.finishing_position <= 3;
          if (onPodium) {
            streak++;
            if (streak === 1) {
              streakStart = row.round_number;
              seasonStart = row.season;
            }
            streakEnd = row.round_number;
            seasonEnd = row.season;
            if (streak > bestStreak) {
              bestStreak = streak;
              bestStart = streakStart;
              bestEnd = streakEnd;
              bestSeasonStart = seasonStart;
              bestSeasonEnd = seasonEnd;
            }
          } else {
            streak = 0;
            streakStart = null;
          }
        }
        if (bestStreak > (longestPodiumStreak?.count ?? 0)) {
          longestPodiumStreak = {
            driver: rows[0].driver_name,
            count: bestStreak,
            from_round: bestStart,
            to_round: bestEnd,
            season_start: bestSeasonStart,
            season_end: bestSeasonEnd
          };
        }
      }
    }
    const allPointsResults = all(`
      SELECT
        sr.driver_id,
        d.name AS driver_name,
        rw.round_number,
        s.year AS season,
        sr.points
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race'
      ORDER BY sr.driver_id, s.year, rw.round_number
    `);
    let longestPointsStreak = null;
    {
      const byDriver = {};
      for (const r of allPointsResults) {
        if (!byDriver[r.driver_id]) byDriver[r.driver_id] = [];
        byDriver[r.driver_id].push(r);
      }
      for (const [, rows] of Object.entries(byDriver)) {
        let streak = 0,
          bestStreak = 0;
        for (const row of rows) {
          if ((row.points ?? 0) > 0) {
            streak++;
            if (streak > bestStreak) bestStreak = streak;
          } else {
            streak = 0;
          }
        }
        if (bestStreak > (longestPointsStreak?.count ?? 0)) {
          longestPointsStreak = {
            driver: rows[0].driver_name,
            count: bestStreak
          };
        }
      }
    }
    const allDnfResults = all(`
      SELECT
        sr.driver_id,
        d.name AS driver_name,
        rw.round_number,
        s.year AS season,
        sr.dnf
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race'
      ORDER BY sr.driver_id, s.year, rw.round_number
    `);
    let mostConsecutiveDnfs = null;
    {
      const byDriver = {};
      for (const r of allDnfResults) {
        if (!byDriver[r.driver_id]) byDriver[r.driver_id] = [];
        byDriver[r.driver_id].push(r);
      }
      for (const [, rows] of Object.entries(byDriver)) {
        let streak = 0,
          bestStreak = 0;
        for (const row of rows) {
          if (row.dnf) {
            streak++;
            if (streak > bestStreak) bestStreak = streak;
          } else {
            streak = 0;
          }
        }
        if (bestStreak > (mostConsecutiveDnfs?.count ?? 0)) {
          mostConsecutiveDnfs = {
            driver: rows[0].driver_name,
            count: bestStreak
          };
        }
      }
    }
    const closestChampionship = (() => {
      const seasons = all('SELECT id, year FROM seasons');
      let best = null;
      for (const s of seasons) {
        const standings = all(`
          SELECT d.name, COALESCE(SUM(sr.points), 0) AS pts
          FROM driver_team_history dth
          JOIN drivers d ON d.id = dth.driver_id
          LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
            AND sr.session_type = 'race'
            AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
          WHERE dth.season = ?
          GROUP BY d.id
          ORDER BY pts DESC
          LIMIT 2
        `, s.id, s.year);
        if (standings.length < 2) continue;
        const margin = standings[0].pts - standings[1].pts;
        if (best === null || margin < best.margin) {
          best = {
            year: s.year,
            p1_driver: standings[0].name,
            p2_driver: standings[1].name,
            margin
          };
        }
      }
      return best;
    })();
    const mostPositionsGainedSeason = get(`
      SELECT
        d.name AS driver,
        s.year AS season,
        SUM(sr.grid_position - sr.finishing_position) AS total_gained
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.grid_position IS NOT NULL
        AND sr.finishing_position IS NOT NULL
        AND sr.dnf = 0
        AND sr.session_type = 'race'
        AND sr.grid_position > sr.finishing_position
      GROUP BY sr.driver_id, s.id
      ORDER BY total_gained DESC
      LIMIT 1
    `) ?? null;
    const youngest_winner = get(`
      SELECT
        d.name AS driver,
        d.date_of_birth,
        rw.race_name AS race,
        rw.race_date AS date,
        CAST((julianday(rw.race_date) - julianday(d.date_of_birth)) AS INTEGER) AS age_days
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.finishing_position = 1
        AND sr.session_type = 'race'
        AND d.date_of_birth IS NOT NULL
        AND rw.race_date IS NOT NULL
      ORDER BY age_days ASC
      LIMIT 1
    `) ?? null;
    const oldest_podium = get(`
      SELECT
        d.name AS driver,
        d.date_of_birth,
        rw.race_name AS race,
        rw.race_date AS date,
        CAST((julianday(rw.race_date) - julianday(d.date_of_birth)) AS INTEGER) AS age_days
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.finishing_position <= 3
        AND sr.session_type = 'race'
        AND d.date_of_birth IS NOT NULL
        AND rw.race_date IS NOT NULL
      ORDER BY age_days DESC
      LIMIT 1
    `) ?? null;
    const most_wins = get(`
      SELECT d.name AS driver, csp.total_wins AS count
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      ORDER BY csp.total_wins DESC LIMIT 1
    `) ?? null;
    const most_poles = get(`
      SELECT d.name AS driver, csp.total_poles AS count
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      ORDER BY csp.total_poles DESC LIMIT 1
    `) ?? null;
    const most_podiums = get(`
      SELECT d.name AS driver, csp.total_podiums AS count
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      ORDER BY csp.total_podiums DESC LIMIT 1
    `) ?? null;
    const most_dnfs = get(`
      SELECT d.name AS driver, csp.total_dnfs AS count
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      ORDER BY csp.total_dnfs DESC LIMIT 1
    `) ?? null;
    const most_championships = get(`
      SELECT d.name AS driver, csp.world_championships AS count
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      ORDER BY csp.world_championships DESC LIMIT 1
    `) ?? null;
    const most_fastest_laps = get(`
      SELECT d.name AS driver, csp.total_fastest_laps AS count
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      ORDER BY csp.total_fastest_laps DESC LIMIT 1
    `) ?? null;
    const most_race_starts = get(`
      SELECT d.name AS driver, csp.total_race_starts AS count
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      ORDER BY csp.total_race_starts DESC LIMIT 1
    `) ?? null;
    const best_win_rate = get(`
      SELECT d.name AS driver, csp.total_wins AS wins, csp.total_race_starts AS starts,
             ROUND(CAST(csp.total_wins AS REAL) / csp.total_race_starts * 100, 1) AS win_pct
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      WHERE csp.total_race_starts >= 5 AND csp.total_wins > 0
      ORDER BY win_pct DESC LIMIT 1
    `) ?? null;
    const most_driver_of_day = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.driver_of_day = 1 AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const highest_points_single_season = get(`
      SELECT d.name AS driver, s.year AS season, COALESCE(SUM(sr.points), 0) AS pts
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
        AND sr.session_type = 'race'
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = dth.season))
      JOIN seasons s ON s.year = dth.season
      GROUP BY dth.driver_id, dth.season
      ORDER BY pts DESC LIMIT 1
    `) ?? null;
    const most_wins_single_season = get(`
      SELECT d.name AS driver, s.year AS season, COUNT(*) AS wins
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.finishing_position = 1 AND sr.session_type = 'race'
      GROUP BY sr.driver_id, rw.season_id
      ORDER BY wins DESC LIMIT 1
    `) ?? null;
    const most_podiums_single_season = get(`
      SELECT d.name AS driver, s.year AS season, COUNT(*) AS podiums
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.finishing_position <= 3 AND sr.dnf = 0 AND sr.session_type = 'race'
      GROUP BY sr.driver_id, rw.season_id
      ORDER BY podiums DESC LIMIT 1
    `) ?? null;
    const youngest_podium = get(`
      SELECT d.name AS driver, d.date_of_birth,
             rw.race_name AS race, rw.race_date AS date,
             CAST((julianday(rw.race_date) - julianday(d.date_of_birth)) AS INTEGER) AS age_days
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.finishing_position <= 3 AND sr.dnf = 0 AND sr.session_type = 'race'
        AND d.date_of_birth IS NOT NULL AND rw.race_date IS NOT NULL
      ORDER BY age_days ASC LIMIT 1
    `) ?? null;
    const oldest_winner = get(`
      SELECT d.name AS driver, d.date_of_birth,
             rw.race_name AS race, rw.race_date AS date,
             CAST((julianday(rw.race_date) - julianday(d.date_of_birth)) AS INTEGER) AS age_days
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.finishing_position = 1 AND sr.session_type = 'race'
        AND d.date_of_birth IS NOT NULL AND rw.race_date IS NOT NULL
      ORDER BY age_days DESC LIMIT 1
    `) ?? null;
    const most_wins_no_championship = get(`
      SELECT d.name AS driver, csp.total_wins AS wins, csp.world_championships AS championships
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      WHERE csp.world_championships = 0 AND csp.total_wins > 0
      ORDER BY csp.total_wins DESC LIMIT 1
    `) ?? null;
    const most_dnfs_single_season = get(`
      SELECT d.name AS driver, s.year AS season, COUNT(*) AS dnfs
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.dnf = 1 AND sr.session_type = 'race'
      GROUP BY sr.driver_id, rw.season_id
      ORDER BY dnfs DESC LIMIT 1
    `) ?? null;
    const allWinResults = all(`
      SELECT sr.driver_id, d.name AS driver_name, rw.round_number, s.year AS season, sr.finishing_position
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race'
      ORDER BY sr.driver_id, s.year, rw.round_number
    `);
    let longest_win_streak = null;
    {
      const byDriver = {};
      for (const r of allWinResults) {
        if (!byDriver[r.driver_id]) byDriver[r.driver_id] = [];
        byDriver[r.driver_id].push(r);
      }
      for (const [, rows] of Object.entries(byDriver)) {
        let streak = 0,
          best = 0;
        for (const row of rows) {
          if (row.finishing_position === 1) {
            streak++;
            if (streak > best) best = streak;
          } else streak = 0;
        }
        if (best > (longest_win_streak?.count ?? 0)) {
          longest_win_streak = {
            driver: rows[0].driver_name,
            count: best
          };
        }
      }
    }
    longest_win_streak = mergeHistorical('longest_win_streak', longest_win_streak, 'count');
    const allClassifiedResults = all(`
      SELECT sr.driver_id, d.name AS driver_name, rw.round_number, s.year AS season, sr.dnf
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race'
      ORDER BY sr.driver_id, s.year, rw.round_number
    `);
    let most_consecutive_classified = null;
    {
      const byDriver = {};
      for (const r of allClassifiedResults) {
        if (!byDriver[r.driver_id]) byDriver[r.driver_id] = [];
        byDriver[r.driver_id].push(r);
      }
      for (const [, rows] of Object.entries(byDriver)) {
        let streak = 0,
          best = 0;
        for (const row of rows) {
          if (!row.dnf) {
            streak++;
            if (streak > best) best = streak;
          } else streak = 0;
        }
        if (best > (most_consecutive_classified?.count ?? 0)) {
          most_consecutive_classified = {
            driver: rows[0].driver_name,
            count: best
          };
        }
      }
    }
    most_consecutive_classified = mergeHistorical('most_consecutive_classified', most_consecutive_classified, 'count');
    const best_avg_finish = get(`
      SELECT d.name AS driver, ROUND(AVG(sr.finishing_position), 2) AS avg_finish, COUNT(*) AS races
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.finishing_position IS NOT NULL AND sr.dnf = 0 AND sr.session_type = 'race'
      GROUP BY sr.driver_id
      HAVING races >= 5
      ORDER BY avg_finish ASC LIMIT 1
    `) ?? null;
    const most_points_single_race = get(`
      SELECT d.name AS driver, rw.race_name AS race, s.year AS season,
             sr.points, sr.finishing_position AS finish
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race'
      ORDER BY sr.points DESC LIMIT 1
    `) ?? null;
    const _mergeSeasonRecord = (key, dbRec, numField, labelField) => {
      const hist = get(`SELECT driver, numeric_value AS value, season, detail
        FROM historical_records WHERE record_key = ? ORDER BY numeric_value DESC LIMIT 1`, key);
      if (!hist) return dbRec;
      const dbVal = dbRec?.[numField] ?? -Infinity;
      if (hist.value > dbVal) {
        return {
          driver: hist.driver,
          [numField]: hist.value,
          season: hist.season,
          detail: hist.detail,
          is_historical: true
        };
      }
      return dbRec;
    };
    const highest_points_single_season_merged = _mergeSeasonRecord('highest_points_single_season', highest_points_single_season, 'pts');
    const most_wins_single_season_merged = _mergeSeasonRecord('most_wins_single_season', most_wins_single_season, 'wins');
    const most_podiums_single_season_merged = _mergeSeasonRecord('most_podiums_single_season', most_podiums_single_season, 'podiums');
    const longestPointsStreakMerged = mergeHistorical('longest_points_streak', longestPointsStreak, 'count');
    const longestPodiumStreakMerged = mergeHistorical('longest_podium_streak', longestPodiumStreak, 'count');
    const biggestComebackMerged = (() => {
      const hist = get(`SELECT driver, numeric_value AS value, season, detail
        FROM historical_records WHERE record_key = 'biggest_comeback' ORDER BY numeric_value DESC LIMIT 1`);
      if (!hist) return biggest_comeback;
      if (!biggest_comeback || hist.value > biggest_comeback.positions_gained) {
        return {
          driver: hist.driver,
          positions_gained: hist.value,
          season: hist.season,
          detail: hist.detail,
          is_historical: true
        };
      }
      return biggest_comeback;
    })();
    const biggest_deficit_recovered = (() => {
      const hist = get(`SELECT driver, numeric_value AS value, season, detail
        FROM historical_records WHERE record_key = 'biggest_deficit_recovered' ORDER BY numeric_value DESC LIMIT 1`);
      return hist ? {
        driver: hist.driver,
        deficit: hist.value,
        season: hist.season,
        detail: hist.detail,
        is_historical: true
      } : null;
    })();
    const most_poles_single_season = (() => {
      const dbVal = get(`
        SELECT d.name AS driver, s.year AS season, COUNT(*) AS poles
        FROM session_results sr
        JOIN drivers d ON d.id = sr.driver_id
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        WHERE sr.qualifying_position = 1 AND sr.session_type = 'race'
        GROUP BY sr.driver_id, rw.season_id
        ORDER BY poles DESC LIMIT 1
      `);
      return _mergeSeasonRecord('most_poles_single_season', dbVal ?? null, 'poles');
    })();
    const biggest_title_margin = (() => {
      const seasons = all('SELECT id, year FROM seasons');
      let best = null;
      for (const s of seasons) {
        const standings = all(`
          SELECT d.name, COALESCE(SUM(sr.points), 0) AS pts
          FROM driver_team_history dth
          JOIN drivers d ON d.id = dth.driver_id
          LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
            AND sr.session_type = 'race'
            AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
          WHERE dth.season = ?
          GROUP BY d.id ORDER BY pts DESC LIMIT 2
        `, s.id, s.year);
        if (standings.length < 2 || standings[0].pts === 0) continue;
        const margin = standings[0].pts - standings[1].pts;
        if (best === null || margin > best.margin) {
          best = {
            year: s.year,
            champion: standings[0].name,
            runner_up: standings[1].name,
            margin
          };
        }
      }
      return best;
    })();
    const back_of_grid_win = get(`
      SELECT d.name AS driver, rw.race_name AS race, s.year AS season,
             sr.grid_position AS grid, sr.finishing_position AS finish,
             (sr.grid_position - sr.finishing_position) AS positions_gained
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.grid_position >= 15 AND sr.finishing_position IS NOT NULL
        AND sr.dnf = 0 AND sr.session_type = 'race'
      ORDER BY sr.finishing_position ASC, sr.grid_position DESC LIMIT 1
    `) ?? null;
    const most_front_row_starts = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.qualifying_position <= 2 AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const most_top5_finishes = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.finishing_position <= 5 AND sr.dnf = 0 AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const most_top10_finishes = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.finishing_position <= 10 AND sr.dnf = 0 AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const most_points_no_win = get(`
      SELECT d.name AS driver, csp.total_points AS pts
      FROM career_stats_precomputed csp
      JOIN drivers d ON d.id = csp.driver_id
      WHERE csp.total_wins = 0 AND csp.total_points > 0
      ORDER BY csp.total_points DESC LIMIT 1
    `) ?? null;
    const most_seasons_competed = get(`
      SELECT d.name AS driver, COUNT(DISTINCT dth.season) AS seasons
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      GROUP BY dth.driver_id ORDER BY seasons DESC LIMIT 1
    `) ?? null;
    const most_wins_single_venue = get(`
      SELECT d.name AS driver, t.name AS track, COUNT(*) AS wins
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN tracks t ON t.id = rw.track_id
      WHERE sr.finishing_position = 1 AND sr.session_type = 'race'
      GROUP BY sr.driver_id, rw.track_id
      ORDER BY wins DESC LIMIT 1
    `) ?? null;
    const most_different_winners_season = (() => {
      const seasons = all('SELECT id, year FROM seasons');
      let best = null;
      for (const s of seasons) {
        const row = get(`
          SELECT COUNT(DISTINCT sr.driver_id) AS cnt
          FROM session_results sr
          JOIN race_weekends rw ON rw.id = sr.race_weekend_id
          WHERE sr.finishing_position = 1 AND sr.session_type = 'race' AND rw.season_id = ?
        `, s.id);
        if (row && Number(row.cnt) > (best?.count ?? 0)) {
          best = {
            year: s.year,
            count: Number(row.cnt)
          };
        }
      }
      return best;
    })();
    const most_pole_to_win = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.qualifying_position = 1 AND sr.finishing_position = 1 AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const most_classified_finishes = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.dnf = 0 AND sr.classified = 1 AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const best_pts_per_start = get(`
      SELECT d.name AS driver,
             ROUND(CAST(SUM(sr.points) AS REAL) / COUNT(*), 2) AS pts_per_race,
             COUNT(*) AS races
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race'
      GROUP BY sr.driver_id
      HAVING races >= 5
      ORDER BY pts_per_race DESC LIMIT 1
    `) ?? null;
    const most_races_no_podium = get(`
      SELECT d.name AS driver,
             COUNT(*) AS races,
             csp.total_podiums AS podiums
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN career_stats_precomputed csp ON csp.driver_id = sr.driver_id
      WHERE sr.session_type = 'race' AND csp.total_podiums = 0
      GROUP BY sr.driver_id
      ORDER BY races DESC LIMIT 1
    `) ?? null;
    const most_positions_lost_season = get(`
      SELECT d.name AS driver, s.year AS season,
             SUM(sr.finishing_position - sr.grid_position) AS total_lost
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
        AND sr.finishing_position > sr.grid_position
        AND sr.dnf = 0 AND sr.session_type = 'race'
      GROUP BY sr.driver_id, s.id
      ORDER BY total_lost DESC LIMIT 1
    `) ?? null;
    const best_non_winner_race = get(`
      SELECT d.name AS driver, rw.race_name AS race, s.year AS season,
             sr.points, sr.finishing_position AS finish
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.finishing_position > 1 AND sr.session_type = 'race' AND sr.dnf = 0
      ORDER BY sr.points DESC LIMIT 1
    `) ?? null;
    const most_p4_finishes = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.finishing_position = 4 AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const most_hat_tricks = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.qualifying_position = 1
        AND sr.finishing_position = 1
        AND sr.fastest_lap = 1
        AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const best_quali_avg = get(`
      SELECT d.name AS driver,
             ROUND(AVG(sr.qualifying_position), 2) AS avg_quali,
             COUNT(*) AS races
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.qualifying_position IS NOT NULL AND sr.session_type = 'race'
      GROUP BY sr.driver_id
      HAVING races >= 3
      ORDER BY avg_quali ASC LIMIT 1
    `) ?? null;
    const most_sprint_wins = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.finishing_position = 1 AND sr.session_type = 'sprint'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const most_runner_up = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.finishing_position = 2 AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY count DESC LIMIT 1
    `) ?? null;
    const most_overtakes_season = get(`
      SELECT d.name AS driver, s.year AS season,
             SUM(CASE WHEN sr.grid_position > sr.finishing_position
               THEN (sr.grid_position - sr.finishing_position) ELSE 0 END) AS overtakes
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.dnf = 0 AND sr.session_type = 'race'
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
      GROUP BY sr.driver_id, s.id
      ORDER BY overtakes DESC LIMIT 1
    `) ?? null;
    const consistency_king = get(`
      SELECT d.name AS driver,
             ROUND(SQRT(AVG(finishing_position * finishing_position) - AVG(finishing_position) * AVG(finishing_position)), 2) AS pos_stddev,
             COUNT(*) AS races,
             ROUND(AVG(finishing_position), 1) AS avg_pos
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.classified = 1 AND sr.finishing_position IS NOT NULL
      GROUP BY sr.driver_id HAVING races >= 10
      ORDER BY pos_stddev ASC LIMIT 1
    `) ?? null;
    const race_craft_king = get(`
      SELECT d.name AS driver,
             ROUND(AVG(sr.grid_position - sr.finishing_position), 2) AS avg_gained,
             COUNT(*) AS races
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
      GROUP BY sr.driver_id HAVING races >= 10
      ORDER BY avg_gained DESC LIMIT 1
    `) ?? null;
    const overachiever = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
        AND (sr.grid_position - sr.finishing_position) >= 5
      GROUP BY sr.driver_id
      ORDER BY count DESC LIMIT 1
    `) ?? null;
    const circuit_specialist = get(`
      SELECT d.name AS driver, t.name AS circuit,
             ROUND(AVG(sr.finishing_position), 2) AS avg_pos,
             COUNT(*) AS visits
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN tracks t ON t.id = rw.track_id
      WHERE sr.session_type = 'race' AND sr.classified = 1 AND sr.finishing_position IS NOT NULL
      GROUP BY sr.driver_id, rw.track_id
      HAVING visits >= 3
      ORDER BY avg_pos ASC LIMIT 1
    `) ?? null;
    const best_pole_conversion = get(`
      SELECT d.name AS driver,
             COUNT(*) AS poles,
             SUM(CASE WHEN sr.finishing_position = 1 THEN 1 ELSE 0 END) AS pole_wins,
             ROUND(SUM(CASE WHEN sr.finishing_position = 1 THEN 1.0 ELSE 0 END) / COUNT(*) * 100, 1) AS conversion_pct
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.qualifying_position = 1
      GROUP BY sr.driver_id HAVING poles >= 3
      ORDER BY conversion_pct DESC LIMIT 1
    `) ?? null;
    const season_dominance = get(`
      SELECT d.name AS driver, s.year AS season,
             SUM(sr.points) AS pts,
             COUNT(DISTINCT rw.id) * 26 AS max_possible,
             ROUND(SUM(sr.points) * 100.0 / (COUNT(DISTINCT rw.id) * 26), 1) AS dominance_pct
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race'
      GROUP BY sr.driver_id, rw.season_id
      HAVING pts > 0
      ORDER BY dominance_pct DESC LIMIT 1
    `) ?? null;
    const teammate_dominator = get(`
      SELECT d1.name AS driver, d2.name AS teammate, t.name AS team,
             SUM(CASE WHEN a.finishing_position < b.finishing_position
                       AND a.finishing_position IS NOT NULL AND b.finishing_position IS NOT NULL
                  THEN 1 ELSE 0 END) AS wins,
             COUNT(*) AS shared,
             ROUND(SUM(CASE WHEN a.finishing_position < b.finishing_position
                             AND a.finishing_position IS NOT NULL AND b.finishing_position IS NOT NULL
                        THEN 1.0 ELSE 0 END) / COUNT(*) * 100, 1) AS h2h_pct
      FROM session_results a
      JOIN session_results b ON a.race_weekend_id = b.race_weekend_id
        AND a.driver_id != b.driver_id
        AND a.session_type = 'race' AND b.session_type = 'race'
        AND a.classified = 1 AND b.classified = 1
      JOIN driver_team_history dtha ON dtha.driver_id = a.driver_id
      JOIN driver_team_history dthb ON dthb.driver_id = b.driver_id
        AND dthb.team_id = dtha.team_id AND dthb.season = dtha.season
      JOIN race_weekends rw ON rw.id = a.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id AND s.year = dtha.season
      JOIN drivers d1 ON d1.id = a.driver_id
      JOIN drivers d2 ON d2.id = b.driver_id
      JOIN teams t ON t.id = dtha.team_id
      WHERE a.driver_id < b.driver_id
      GROUP BY a.driver_id, b.driver_id
      HAVING shared >= 8
      ORDER BY h2h_pct DESC LIMIT 1
    `) ?? null;
    const unlucky_starter = get(`
      SELECT d.name AS driver, COUNT(*) AS count
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race'
        AND sr.grid_position <= 5
        AND (sr.finishing_position > 10 OR sr.dnf = 1)
        AND sr.grid_position IS NOT NULL
      GROUP BY sr.driver_id
      ORDER BY count DESC LIMIT 1
    `) ?? null;
    res.json({
      biggest_comeback: biggestComebackMerged,
      biggest_drop,
      longest_podium_streak: longestPodiumStreakMerged,
      longest_points_streak: longestPointsStreakMerged,
      most_consecutive_dnfs: mostConsecutiveDnfs,
      closest_championship: closestChampionship,
      most_positions_gained_season: mostPositionsGainedSeason,
      youngest_winner,
      oldest_podium,
      most_wins,
      most_poles,
      most_podiums,
      most_dnfs,
      most_championships,
      most_fastest_laps,
      most_race_starts,
      best_win_rate,
      most_driver_of_day,
      highest_points_single_season: highest_points_single_season_merged,
      most_wins_single_season: most_wins_single_season_merged,
      most_podiums_single_season: most_podiums_single_season_merged,
      most_poles_single_season,
      youngest_podium,
      oldest_winner,
      most_wins_no_championship,
      most_dnfs_single_season,
      longest_win_streak,
      most_consecutive_classified,
      best_avg_finish,
      most_points_single_race,
      biggest_title_margin,
      back_of_grid_win,
      biggest_deficit_recovered,
      most_front_row_starts,
      most_top5_finishes,
      most_top10_finishes,
      most_points_no_win,
      most_seasons_competed,
      most_wins_single_venue,
      most_different_winners_season,
      most_pole_to_win,
      most_classified_finishes,
      best_pts_per_start,
      most_races_no_podium,
      most_positions_lost_season,
      best_non_winner_race,
      most_p4_finishes,
      most_hat_tricks,
      best_quali_avg,
      most_sprint_wins,
      most_runner_up,
      most_overtakes_season,
      consistency_king,
      race_craft_king,
      overachiever,
      circuit_specialist,
      best_pole_conversion,
      season_dominance,
      teammate_dominator,
      unlucky_starter
    });
  });
  router.get('/api/highlights', (req, res) => {
    const limit = Math.min(parseInt(req.query.limit ?? '20', 10), 100);
    const offset = parseInt(req.query.offset ?? '0', 10);
    const rows = all(`
      SELECT
        rh.id, rh.category, rh.headline, rh.detail, rh.numeric_value, rh.created_at,
        d.id   AS driver_id,
        d.name AS driver_name,
        rw.id   AS race_weekend_id,
        rw.race_name,
        rw.race_date,
        s.year  AS season_year
      FROM race_highlights rh
      LEFT JOIN drivers d ON d.id = rh.driver_id
      LEFT JOIN race_weekends rw ON rw.id = rh.race_weekend_id
      LEFT JOIN seasons s ON s.id = rw.season_id
      ORDER BY rh.created_at DESC, rh.id DESC
      LIMIT ? OFFSET ?
    `, limit, offset);
    const total = get('SELECT COUNT(*) AS n FROM race_highlights');
    res.json({
      total: Number(total?.n ?? 0),
      limit,
      offset,
      highlights: rows
    });
  });
  return router;
}
