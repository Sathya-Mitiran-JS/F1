import { Router } from 'express';
export function rankingsRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  function fmtAge(days) {
    if (days == null) return null;
    return `${Math.floor(days / 365)} yrs, ${days % 365} days`;
  }
  function dedupByDriverValue(rows) {
    const byKey = new Map();
    const out = [];
    for (const r of rows) {
      const key = `${r.driver}|${r.value}`;
      if (byKey.has(key)) {
        byKey.get(key).times += 1;
      } else {
        const e = {
          ...r,
          times: 1
        };
        byKey.set(key, e);
        out.push(e);
      }
    }
    return out.map(e => e.times > 1 ? {
      ...e,
      detail: e.detail ? `${e.detail} — achieved ${e.times}×` : `achieved ${e.times}×`,
      times: e.times
    } : e);
  }
  function addRank(rows) {
    return dedupByDriverValue(rows).map((r, i) => ({
      rank: i + 1,
      ...r
    }));
  }
  function mergeAge(key, dbRows, lowerIsBetter = true) {
    const histRows = all(`SELECT driver, numeric_value AS age_days, detail, 1 AS is_historical
       FROM historical_records WHERE record_key = ?`, key).map(h => ({
      driver: h.driver,
      age_days: h.age_days,
      detail: h.detail,
      is_historical: true
    }));
    const byDriver = {};
    for (const r of [...dbRows, ...histRows]) {
      const existing = byDriver[r.driver];
      if (!existing) {
        byDriver[r.driver] = r;
        continue;
      }
      const better = lowerIsBetter ? r.age_days < existing.age_days : r.age_days > existing.age_days;
      if (better) byDriver[r.driver] = r;
    }
    return Object.values(byDriver).sort((a, b) => lowerIsBetter ? a.age_days - b.age_days : b.age_days - a.age_days).slice(0, 10).map(r => ({
      driver: r.driver,
      value: fmtAge(r.age_days),
      detail: r.detail,
      is_historical: r.is_historical
    }));
  }
  function sumMergeHistorical(key, dbRows, noun) {
    const histRows = all(`SELECT driver, numeric_value AS value, detail FROM historical_records WHERE record_key = ?`, key);
    const byDriver = {};
    for (const r of dbRows) byDriver[r.driver] = {
      driver: r.driver,
      value: r.value,
      detail: r.detail
    };
    for (const h of histRows) {
      const e = byDriver[h.driver];
      if (e) {
        e.value += h.value;
        e.detail = `${e.detail} · ${h.detail}`;
      } else {
        byDriver[h.driver] = {
          driver: h.driver,
          value: h.value,
          detail: h.detail
        };
      }
    }
    return Object.values(byDriver).sort((a, b) => b.value - a.value).slice(0, 10).map(r => ({
      ...r,
      detail: r.detail ?? `${r.value} ${noun}`
    }));
  }
  function maxMergeHistorical(key, dbRows) {
    const histRows = all(`SELECT driver, numeric_value AS value, detail FROM historical_records WHERE record_key = ?`, key);
    const byDriver = {};
    for (const r of [...dbRows, ...histRows]) {
      if (!byDriver[r.driver] || r.value > byDriver[r.driver].value) byDriver[r.driver] = r;
    }
    return Object.values(byDriver).sort((a, b) => b.value - a.value).slice(0, 10);
  }
  function mergeHistorical(key, dbRows, valueField, lowerIsBetter = false) {
    const histRows = all(`SELECT driver, numeric_value AS ${valueField}, detail, 1 AS is_historical
       FROM historical_records WHERE record_key = ?`, key).map(h => ({
      driver: h.driver,
      [valueField]: h[valueField],
      detail: h.detail,
      is_historical: true
    }));
    return [...dbRows, ...histRows].sort((a, b) => lowerIsBetter ? a[valueField] - b[valueField] : b[valueField] - a[valueField]).slice(0, 10);
  }
  router.get('/api/rankings', (_req, res) => {
    const most_race_wins = addRank(all(`
      SELECT d.name AS driver, cs.total_wins AS value,
             cs.total_wins || ' career wins' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_wins > 0 ORDER BY cs.total_wins DESC LIMIT 10
    `));
    const most_podiums = addRank(all(`
      SELECT d.name AS driver, cs.total_podiums AS value,
             cs.total_podiums || ' podiums' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_podiums > 0 ORDER BY cs.total_podiums DESC LIMIT 10
    `));
    const most_poles = addRank(all(`
      SELECT d.name AS driver, cs.total_poles AS value,
             cs.total_poles || ' pole positions' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_poles > 0 ORDER BY cs.total_poles DESC LIMIT 10
    `));
    const most_fastest_laps = addRank(all(`
      SELECT d.name AS driver, cs.total_fastest_laps AS value,
             cs.total_fastest_laps || ' fastest laps' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_fastest_laps > 0 ORDER BY cs.total_fastest_laps DESC LIMIT 10
    `));
    const most_career_points = addRank(all(`
      SELECT d.name AS driver, ROUND(cs.total_points, 1) AS value,
             ROUND(cs.total_points, 1) || ' career points' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_points > 0 ORDER BY cs.total_points DESC LIMIT 10
    `));
    const most_race_starts = addRank(all(`
      SELECT d.name AS driver, cs.total_race_starts AS value,
             cs.total_race_starts || ' race starts' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_race_starts > 0 ORDER BY cs.total_race_starts DESC LIMIT 10
    `));
    const most_championships = addRank(all(`
      SELECT d.name AS driver, cs.world_championships AS value,
             cs.world_championships || ' world championships' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.world_championships > 0 ORDER BY cs.world_championships DESC LIMIT 10
    `));
    const most_dotd = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' Driver of the Day awards' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.driver_of_day = 1 GROUP BY sr.driver_id
      ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const most_dnfs = addRank(all(`
      SELECT d.name AS driver, cs.total_dnfs AS value,
             cs.total_dnfs || ' DNFs' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_dnfs > 0 ORDER BY cs.total_dnfs DESC LIMIT 10
    `));
    const best_win_rate = addRank(all(`
      SELECT d.name AS driver,
             ROUND(cs.total_wins * 100.0 / cs.total_race_starts, 1) AS value,
             cs.total_wins || ' wins from ' || cs.total_race_starts || ' starts' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_race_starts >= 3 AND cs.total_wins > 0
      ORDER BY value DESC LIMIT 10
    `));
    const best_avg_finish = addRank(all(`
      SELECT d.name AS driver,
             ROUND(AVG(sr.finishing_position), 2) AS value,
             'avg P' || ROUND(AVG(sr.finishing_position), 1) || ' over ' || COUNT(*) || ' races' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0 AND sr.finishing_position IS NOT NULL
      GROUP BY sr.driver_id HAVING COUNT(*) >= 3
      ORDER BY value ASC LIMIT 10
    `));
    const best_podium_rate = addRank(all(`
      SELECT d.name AS driver,
             ROUND(cs.total_podiums * 100.0 / cs.total_race_starts, 1) AS value,
             cs.total_podiums || ' podiums from ' || cs.total_race_starts || ' starts' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_race_starts >= 3 AND cs.total_podiums > 0
      ORDER BY value DESC LIMIT 10
    `));
    const most_career_top10 = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' top-10 finishes (Grid26)' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.finishing_position <= 10 AND sr.dnf = 0
      GROUP BY sr.driver_id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const most_top5_career = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' top-5 finishes (Grid26)' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.finishing_position <= 5 AND sr.dnf = 0
      GROUP BY sr.driver_id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const grandSlamDb = all(`
      SELECT d.name AS driver, COUNT(*) AS gs
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.grand_slam = 1
      GROUP BY sr.driver_id ORDER BY gs DESC LIMIT 20
    `).map(r => ({
      driver: r.driver,
      value: r.gs,
      detail: `${r.gs} Grand Slams`
    }));
    const grandSlamHist = all(`SELECT driver, numeric_value AS value, detail FROM historical_records WHERE record_key = 'grand_slams_career'`).map(h => ({
      driver: h.driver,
      value: h.value,
      detail: h.detail
    }));
    const gsByDriver = {};
    for (const r of [...grandSlamDb, ...grandSlamHist]) {
      if (gsByDriver[r.driver]) {
        if (grandSlamDb.find(d => d.driver === r.driver) && grandSlamHist.find(h => h.driver === r.driver)) {
          gsByDriver[r.driver] = {
            ...r,
            value: (grandSlamDb.find(d => d.driver === r.driver)?.value ?? 0) + (grandSlamHist.find(h => h.driver === r.driver)?.value ?? 0),
            detail: `${(grandSlamDb.find(d => d.driver === r.driver)?.value ?? 0) + (grandSlamHist.find(h => h.driver === r.driver)?.value ?? 0)} Grand Slams`
          };
          continue;
        }
      }
      if (!gsByDriver[r.driver]) gsByDriver[r.driver] = r;
    }
    const most_grand_slams = addRank(Object.values(gsByDriver).sort((a, b) => b.value - a.value).slice(0, 10));
    const gsAgeDb = all(`
      SELECT d.name AS driver,
             MIN(CAST(julianday(rw.race_date) - julianday(d.date_of_birth) AS INTEGER)) AS age_days,
             rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.grand_slam = 1 AND d.date_of_birth IS NOT NULL
      GROUP BY sr.driver_id
    `).map(r => ({
      driver: r.driver,
      age_days: r.age_days,
      detail: r.race_name ? `${r.race_name} (${r.year})` : null
    }));
    const youngest_grand_slam = addRank(mergeAge('youngest_grand_slam', gsAgeDb, true));
    const hatTrickDb = all(`
      SELECT d.name AS driver, COUNT(*) AS ht
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.grid_position = 1 AND sr.finishing_position = 1
        AND sr.fastest_lap = 1 AND sr.grand_slam = 0 AND sr.session_type = 'race'
      GROUP BY sr.driver_id ORDER BY ht DESC LIMIT 20
    `).map(r => ({
      driver: r.driver,
      value: r.ht
    }));
    const hatTrickHist = all(`SELECT driver, numeric_value AS value, detail FROM historical_records WHERE record_key = 'hat_tricks_career'`).map(h => ({
      driver: h.driver,
      value: h.value,
      detail: h.detail
    }));
    const htByDriver = {};
    for (const r of hatTrickHist) htByDriver[r.driver] = {
      ...r
    };
    for (const r of hatTrickDb) {
      if (htByDriver[r.driver]) {
        const total = (htByDriver[r.driver].value ?? 0) + r.value;
        htByDriver[r.driver] = {
          ...htByDriver[r.driver],
          value: total,
          detail: `${total} hat tricks`
        };
      } else {
        htByDriver[r.driver] = {
          ...r,
          detail: `${r.value} hat tricks`
        };
      }
    }
    const most_hat_tricks = addRank(Object.values(htByDriver).sort((a, b) => b.value - a.value).slice(0, 10));
    const most_seasons_raced = addRank(all(`
      SELECT d.name AS driver,
             (COUNT(DISTINCT rw.season_id) + COALESCE(csh.race_starts / 24, 0)) AS value,
             COUNT(DISTINCT rw.season_id) || ' Grid26 seasons' AS detail
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      LEFT JOIN career_stats_historical csh ON csh.driver_id = sr.driver_id
      WHERE sr.session_type = 'race'
      GROUP BY sr.driver_id
      ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const ywRawDb = all(`
      SELECT d.name AS driver,
             MIN(CAST(julianday(rw.race_date) - julianday(d.date_of_birth) AS INTEGER)) AS age_days,
             rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1 AND sr.dnf = 0
        AND d.date_of_birth IS NOT NULL
      GROUP BY sr.driver_id ORDER BY age_days ASC
    `).map(r => {
      const fw = get(`
        SELECT rw2.race_name, s2.year FROM session_results sr2
        JOIN race_weekends rw2 ON rw2.id = sr2.race_weekend_id
        JOIN seasons s2 ON s2.id = rw2.season_id
        JOIN drivers d2 ON d2.id = sr2.driver_id
        WHERE sr2.driver_id = (SELECT id FROM drivers WHERE name = ?)
          AND sr2.session_type = 'race' AND sr2.finishing_position = 1 AND sr2.dnf = 0
        ORDER BY rw2.race_date ASC LIMIT 1
      `, r.driver);
      return {
        driver: r.driver,
        age_days: r.age_days,
        detail: fw ? `First win: ${fw.race_name} (${fw.year})` : null
      };
    });
    const youngest_race_winners = addRank(mergeAge('youngest_race_winner', ywRawDb, true));
    const owRawDb = all(`
      SELECT d.name AS driver,
             MAX(CAST(julianday(rw.race_date) - julianday(d.date_of_birth) AS INTEGER)) AS age_days
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1 AND sr.dnf = 0
        AND d.date_of_birth IS NOT NULL
      GROUP BY sr.driver_id
    `).map(r => {
      const lw = get(`
        SELECT rw2.race_name, s2.year FROM session_results sr2
        JOIN race_weekends rw2 ON rw2.id = sr2.race_weekend_id
        JOIN seasons s2 ON s2.id = rw2.season_id
        JOIN drivers d2 ON d2.id = sr2.driver_id
        WHERE sr2.driver_id = (SELECT id FROM drivers WHERE name = ?)
          AND sr2.session_type = 'race' AND sr2.finishing_position = 1 AND sr2.dnf = 0
        ORDER BY rw2.race_date DESC LIMIT 1
      `, r.driver);
      return {
        driver: r.driver,
        age_days: r.age_days,
        detail: lw ? `Latest win: ${lw.race_name} (${lw.year})` : null
      };
    });
    const oldest_race_winners = addRank(mergeAge('oldest_race_winner', owRawDb, false));
    const ypRawDb = all(`
      SELECT d.name AS driver,
             MIN(CAST(julianday(rw.race_date) - julianday(d.date_of_birth) AS INTEGER)) AS age_days,
             rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.qualifying_position = 1 AND d.date_of_birth IS NOT NULL
      GROUP BY sr.driver_id
    `).map(r => ({
      driver: r.driver,
      age_days: r.age_days,
      detail: r.race_name ? `${r.race_name} (${r.year})` : null
    }));
    const youngest_pole_sitters = addRank(mergeAge('youngest_pole_sitter', ypRawDb, true));
    const opRawDb = all(`
      SELECT d.name AS driver,
             MAX(CAST(julianday(rw.race_date) - julianday(d.date_of_birth) AS INTEGER)) AS age_days,
             rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.qualifying_position = 1 AND d.date_of_birth IS NOT NULL
      GROUP BY sr.driver_id
    `).map(r => ({
      driver: r.driver,
      age_days: r.age_days,
      detail: r.race_name ? `Latest pole: ${r.race_name} (${r.year})` : null
    }));
    const oldest_pole_sitters = addRank(mergeAge('oldest_pole_sitter', opRawDb, false));
    const ypodRawDb = all(`
      SELECT d.name AS driver,
             MIN(CAST(julianday(rw.race_date) - julianday(d.date_of_birth) AS INTEGER)) AS age_days,
             rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.finishing_position <= 3 AND sr.dnf = 0
        AND d.date_of_birth IS NOT NULL
      GROUP BY sr.driver_id
    `).map(r => ({
      driver: r.driver,
      age_days: r.age_days,
      detail: r.race_name ? `${r.race_name} (${r.year})` : null
    }));
    const youngest_podium = addRank(mergeAge('youngest_podium', ypodRawDb, true));
    const opodRawDb = all(`
      SELECT d.name AS driver,
             MAX(CAST(julianday(rw.race_date) - julianday(d.date_of_birth) AS INTEGER)) AS age_days,
             rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.finishing_position <= 3 AND sr.dnf = 0
        AND d.date_of_birth IS NOT NULL
      GROUP BY sr.driver_id
    `).map(r => ({
      driver: r.driver,
      age_days: r.age_days,
      detail: r.race_name ? `Latest podium: ${r.race_name} (${r.year})` : null
    }));
    const oldest_podium = addRank(mergeAge('oldest_podium', opodRawDb, false));
    const champDbRows = all(`
      WITH season_pts AS (
        SELECT sr.driver_id, rw.season_id, s.year,
               SUM(sr.points) AS pts
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        WHERE sr.session_type IN ('race','sprint') AND s.locked = 1
        GROUP BY sr.driver_id, rw.season_id
      ),
      season_champs AS (
        SELECT season_id, year, driver_id
        FROM season_pts
        GROUP BY season_id
        HAVING pts = MAX(pts)
      ),
      final_race AS (
        SELECT rw.season_id, MAX(rw.race_date) AS last_date
        FROM race_weekends rw
        JOIN session_results sr ON sr.race_weekend_id = rw.id
        WHERE sr.session_type = 'race'
        GROUP BY rw.season_id
      )
      SELECT d.name AS driver,
             CAST(julianday(fr.last_date) - julianday(d.date_of_birth) AS INTEGER) AS age_days,
             sc.year || ' champion' AS detail
      FROM season_champs sc
      JOIN drivers d ON d.id = sc.driver_id
      JOIN final_race fr ON fr.season_id = sc.season_id
      WHERE d.date_of_birth IS NOT NULL
    `);
    const youngest_champion = addRank(mergeAge('youngest_champion', champDbRows, true));
    const oldest_champion = addRank(mergeAge('oldest_champion', champDbRows, false));
    const comebackDb = all(`
      SELECT d.name AS driver,
             (sr.grid_position - sr.finishing_position) AS positions_gained,
             sr.grid_position, sr.finishing_position, rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
        AND sr.grid_position > sr.finishing_position
      ORDER BY positions_gained DESC LIMIT 50
    `).map(r => ({
      driver: r.driver,
      value: r.positions_gained,
      detail: `P${r.grid_position} → P${r.finishing_position} at ${r.race_name} (${r.year})`
    }));
    const comebackHist = all(`SELECT driver, numeric_value AS value, detail FROM historical_records WHERE record_key = 'biggest_comeback'`).map(h => ({
      driver: h.driver,
      value: h.value,
      detail: h.detail,
      is_historical: true
    }));
    const biggest_single_race_comeback = addRank(dedupByDriverValue([...comebackDb, ...comebackHist].sort((a, b) => b.value - a.value)).slice(0, 10));
    const tracksDbRows = all(`
      SELECT d.name AS driver,
             COUNT(DISTINCT rw.track_id) + COALESCE(hr.circuits, 0) AS tracks
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      LEFT JOIN (
        SELECT driver, numeric_value AS circuits FROM historical_records WHERE record_key = 'circuits_won'
      ) hr ON hr.driver = d.name
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1 AND sr.dnf = 0
      GROUP BY sr.driver_id
    `).map(r => ({
      driver: r.driver,
      value: r.tracks,
      detail: `${r.tracks} different circuits`
    }));
    const tracksHistOnly = all(`
      SELECT hr.driver, hr.numeric_value AS tracks
      FROM historical_records hr
      WHERE hr.record_key = 'circuits_won'
        AND hr.driver NOT IN (
          SELECT DISTINCT d2.name FROM session_results sr2
          JOIN drivers d2 ON d2.id = sr2.driver_id
          WHERE sr2.finishing_position = 1 AND sr2.session_type = 'race'
        )
    `).map(r => ({
      driver: r.driver,
      value: r.tracks,
      detail: `${r.tracks} different circuits`
    }));
    const most_different_tracks_won = addRank([...tracksDbRows, ...tracksHistOnly].sort((a, b) => b.value - a.value).slice(0, 10));
    const sprintWinsDb = all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' Grid26 sprint wins' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'sprint' AND sr.finishing_position = 1
      GROUP BY sr.driver_id ORDER BY value DESC LIMIT 20
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    }));
    const most_sprint_wins = addRank(sumMergeHistorical('sprint_wins_career', sprintWinsDb, 'sprint wins'));
    const highest_single_race_points = addRank(dedupByDriverValue(all(`
      SELECT d.name AS driver, sr.points AS value, rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.points > 0
      ORDER BY sr.points DESC LIMIT 40
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: `${r.value} pts at ${r.race_name} (${r.year})`
    }))).slice(0, 10));
    const biggest_position_loss = addRank(dedupByDriverValue(all(`
      SELECT d.name AS driver,
             (sr.finishing_position - sr.grid_position) AS positions_lost,
             sr.grid_position, sr.finishing_position, rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
        AND sr.finishing_position > sr.grid_position
      ORDER BY positions_lost DESC LIMIT 40
    `).map(r => ({
      driver: r.driver,
      value: r.positions_lost,
      detail: `P${r.grid_position} → P${r.finishing_position} at ${r.race_name} (${r.year})`
    }))).slice(0, 10));
    const winsSeasonDb = all(`
      SELECT d.name AS driver, s.year, COUNT(*) AS wins
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1 AND sr.dnf = 0
      GROUP BY sr.driver_id, rw.season_id ORDER BY wins DESC LIMIT 20
    `).map(r => ({
      driver: r.driver,
      value: r.wins,
      detail: `${r.year} season`
    }));
    const most_wins_single_season = addRank(mergeHistorical('most_wins_single_season', winsSeasonDb, 'value').map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const ptsSeasonDb = all(`
      SELECT d.name AS driver, s.year, SUM(sr.points) AS pts
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.points IS NOT NULL
      GROUP BY sr.driver_id, rw.season_id ORDER BY pts DESC LIMIT 20
    `).map(r => ({
      driver: r.driver,
      value: r.pts,
      detail: `${r.year} season`
    }));
    const most_points_single_season = addRank(mergeHistorical('highest_points_single_season', ptsSeasonDb, 'value').map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const podSeasonDb = all(`
      SELECT d.name AS driver, s.year, COUNT(*) AS podiums
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.finishing_position <= 3 AND sr.dnf = 0
      GROUP BY sr.driver_id, rw.season_id ORDER BY podiums DESC LIMIT 20
    `).map(r => ({
      driver: r.driver,
      value: r.podiums,
      detail: `${r.year} season`
    }));
    const most_podiums_single_season = addRank(mergeHistorical('most_podiums_single_season', podSeasonDb, 'value').map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const polesSeasonDb = all(`
      SELECT d.name AS driver, s.year, COUNT(*) AS poles
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.qualifying_position = 1
      GROUP BY sr.driver_id, rw.season_id ORDER BY poles DESC LIMIT 20
    `).map(r => ({
      driver: r.driver,
      value: r.poles,
      detail: `${r.year} season`
    }));
    const most_poles_single_season = addRank(mergeHistorical('most_poles_single_season', polesSeasonDb, 'value').map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const most_fl_single_season = addRank(all(`
      SELECT d.name AS driver, s.year, COUNT(*) AS fl
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.fastest_lap = 1
      GROUP BY sr.driver_id, rw.season_id ORDER BY fl DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.fl,
      detail: `${r.year} season`
    })));
    const most_positions_gained_season = addRank(all(`
      SELECT d.name AS driver, s.year,
             SUM(CASE WHEN sr.grid_position - sr.finishing_position > 0
                      THEN sr.grid_position - sr.finishing_position ELSE 0 END) AS total_gained
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
      GROUP BY sr.driver_id, rw.season_id HAVING total_gained > 0
      ORDER BY total_gained DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.total_gained,
      detail: `${r.year} season`
    })));
    const most_dnfs_single_season = addRank(all(`
      SELECT d.name AS driver, s.year, COUNT(*) AS dnfs
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.dnf = 1
      GROUP BY sr.driver_id, rw.season_id ORDER BY dnfs DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.dnfs,
      detail: `${r.year} season`
    })));
    const most_positions_gained_career = addRank(all(`
      SELECT d.name AS driver,
             SUM(CASE WHEN sr.grid_position - sr.finishing_position > 0
                      THEN sr.grid_position - sr.finishing_position ELSE 0 END) AS total
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
      GROUP BY sr.driver_id HAVING total > 0
      ORDER BY total DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.total,
      detail: 'Grid26 career total'
    })));
    const most_wins_no_championship = addRank(all(`
      SELECT d.name AS driver, cs.total_wins AS value,
             cs.total_wins || ' wins, 0 championships' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.world_championships = 0 AND cs.total_wins > 0
      ORDER BY cs.total_wins DESC LIMIT 10
    `));
    const most_points_no_win = addRank(all(`
      SELECT d.name AS driver, ROUND(cs.total_points, 1) AS value,
             ROUND(cs.total_points, 1) || ' points, 0 wins' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_wins = 0 AND cs.total_points > 0
      ORDER BY cs.total_points DESC LIMIT 10
    `));
    const most_different_winners_seasons = addRank(all(`
      SELECT s.year, COUNT(DISTINCT sr.driver_id) AS count
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1 AND sr.dnf = 0
      GROUP BY rw.season_id ORDER BY count DESC LIMIT 10
    `).map(r => ({
      driver: `${r.year} Season`,
      value: r.count,
      detail: `${r.year} — ${r.count} different race winners`
    })));
    const allWins = all(`
      SELECT d.name AS driver, rw.race_date
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1 AND sr.dnf = 0
      ORDER BY rw.race_date ASC, rw.round_number ASC
    `);
    const bestStreaks = {};
    let _lastWinner = null,
      _streak = 0;
    for (const w of allWins) {
      if (w.driver === _lastWinner) {
        _streak++;
      } else {
        if (_lastWinner && _streak >= 2 && _streak > (bestStreaks[_lastWinner] ?? 0)) bestStreaks[_lastWinner] = _streak;
        _lastWinner = w.driver;
        _streak = 1;
      }
    }
    if (_lastWinner && _streak >= 2 && _streak > (bestStreaks[_lastWinner] ?? 0)) bestStreaks[_lastWinner] = _streak;
    const streakDbRows = Object.entries(bestStreaks).map(([driver, s]) => ({
      driver,
      value: s,
      detail: `${s} consecutive wins`
    }));
    const streakHistRows = all(`
      SELECT driver, numeric_value AS value, detail FROM historical_records
      WHERE record_key = 'longest_win_streak'
    `).map(h => ({
      driver: h.driver,
      value: h.value,
      detail: h.detail
    }));
    const streakByDriver = {};
    for (const r of [...streakDbRows, ...streakHistRows]) {
      if (!streakByDriver[r.driver] || r.value > streakByDriver[r.driver].value) streakByDriver[r.driver] = r;
    }
    const longest_win_streak = addRank(Object.values(streakByDriver).sort((a, b) => b.value - a.value).slice(0, 10));
    const most_starts_no_podium = addRank(all(`
      SELECT d.name AS driver, cs.total_race_starts AS value,
             cs.total_race_starts || ' starts, 0 podiums' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_podiums = 0 AND cs.total_race_starts >= 10
      ORDER BY cs.total_race_starts DESC LIMIT 10
    `));
    const consistency_index = addRank(all(`
      SELECT d.name AS driver,
             ROUND(SQRT(AVG(finishing_position*finishing_position) - AVG(finishing_position)*AVG(finishing_position)), 2) AS value,
             'avg P' || ROUND(AVG(finishing_position),1) || ' over ' || COUNT(*) || ' races' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.classified = 1 AND sr.finishing_position IS NOT NULL
      GROUP BY sr.driver_id HAVING COUNT(*) >= 10
      ORDER BY value ASC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const race_craft = addRank(all(`
      SELECT d.name AS driver,
             ROUND(AVG(sr.grid_position - sr.finishing_position), 2) AS value,
             COUNT(*) || ' races with grid data' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
      GROUP BY sr.driver_id HAVING COUNT(*) >= 10
      ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const overachiever_ranking = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' races gaining 5+ places' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL
        AND (sr.grid_position - sr.finishing_position) >= 5
      GROUP BY sr.driver_id
      ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const circuit_specialists = addRank(all(`
      SELECT d.name AS driver,
             ROUND(MIN(sub.avg_pos), 2) AS value,
             'P' || ROUND(MIN(sub.avg_pos),1) || ' avg at ' || (
               SELECT t2.name FROM tracks t2
               JOIN race_weekends rw2 ON rw2.track_id = t2.id
               JOIN session_results sr2 ON sr2.race_weekend_id = rw2.id AND sr2.driver_id = sub.driver_id
               WHERE sr2.session_type = 'race' AND sr2.classified = 1 AND sr2.finishing_position IS NOT NULL
               GROUP BY rw2.track_id HAVING COUNT(*) >= 3
               ORDER BY AVG(sr2.finishing_position) ASC LIMIT 1
             ) AS detail
      FROM (
        SELECT sr.driver_id, rw.track_id,
               AVG(sr.finishing_position) AS avg_pos
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        WHERE sr.session_type = 'race' AND sr.classified = 1 AND sr.finishing_position IS NOT NULL
        GROUP BY sr.driver_id, rw.track_id HAVING COUNT(*) >= 3
      ) sub
      JOIN drivers d ON d.id = sub.driver_id
      GROUP BY sub.driver_id
      ORDER BY value ASC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const pole_conversion = addRank(all(`
      SELECT d.name AS driver,
             ROUND(SUM(CASE WHEN sr.finishing_position = 1 THEN 1.0 ELSE 0 END) / COUNT(*) * 100, 1) AS value,
             SUM(CASE WHEN sr.finishing_position = 1 THEN 1 ELSE 0 END) || ' wins from ' || COUNT(*) || ' poles' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.qualifying_position = 1
      GROUP BY sr.driver_id HAVING COUNT(*) >= 3
      ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value + '%',
      detail: r.detail
    })));
    const most_reliable = addRank(all(`
      SELECT d.name AS driver,
             ROUND(cs.total_dnfs * 100.0 / cs.total_race_starts, 1) AS value,
             cs.total_dnfs || ' DNFs from ' || cs.total_race_starts || ' starts' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_race_starts >= 20
      ORDER BY value ASC LIMIT 10
    `));
    const domDb = all(`
      SELECT d.name AS driver,
             ROUND(SUM(sr.points) * 100.0 / (COUNT(DISTINCT rw.id) * 26), 1) AS pct,
             s.year || ' — ' || ROUND(SUM(sr.points),0) || ' pts from ' || COUNT(DISTINCT rw.id) || ' races' AS detail
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race'
      GROUP BY sr.driver_id, rw.season_id
      HAVING COUNT(DISTINCT rw.id) >= 10 AND SUM(sr.points) > 0
      ORDER BY pct DESC LIMIT 20
    `).map(r => ({
      driver: r.driver,
      value: r.pct,
      detail: r.detail
    }));
    const domHist = all(`SELECT driver, numeric_value AS value, detail FROM historical_records WHERE record_key = 'season_dominance'`).map(h => ({
      driver: h.driver,
      value: h.value,
      detail: h.detail,
      is_historical: true
    }));
    const season_dominance_ranking = addRank([...domDb, ...domHist].sort((a, b) => b.value - a.value).slice(0, 10).map(r => ({
      driver: r.driver,
      value: r.value + '%',
      detail: r.detail
    })));
    const most_underperformances = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' times started top-5, finished P10+' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.grid_position <= 5
        AND (sr.finishing_position > 10 OR sr.dnf = 1)
        AND sr.grid_position IS NOT NULL
      GROUP BY sr.driver_id
      ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const best_points_per_start = addRank(all(`
      SELECT d.name AS driver,
             ROUND(cs.total_points * 1.0 / cs.total_race_starts, 2) AS value,
             ROUND(cs.total_points, 0) || ' pts from ' || cs.total_race_starts || ' starts' AS detail
      FROM career_stats_precomputed cs JOIN drivers d ON d.id = cs.driver_id
      WHERE cs.total_race_starts >= 10 AND cs.total_points > 0
      ORDER BY value DESC LIMIT 10
    `));
    const most_sprint_podiums = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' sprint podiums' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'sprint' AND sr.finishing_position <= 3 AND sr.dnf = 0
      GROUP BY sr.driver_id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const most_front_row_starts = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' front-row starts (P1/P2)' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.grid_position <= 2 AND sr.grid_position IS NOT NULL
      GROUP BY sr.driver_id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const most_wins_from_pole = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' lights-to-flag wins' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.grid_position = 1
        AND sr.finishing_position = 1 AND sr.dnf = 0
      GROUP BY sr.driver_id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const best_avg_grid = addRank(all(`
      SELECT d.name AS driver,
             ROUND(AVG(sr.qualifying_position), 2) AS value,
             'avg P' || ROUND(AVG(sr.qualifying_position), 1) || ' over ' || COUNT(*) || ' qualis' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.qualifying_position IS NOT NULL
      GROUP BY sr.driver_id HAVING COUNT(*) >= 10
      ORDER BY value ASC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const deepest_grid_win = addRank(dedupByDriverValue(all(`
      SELECT d.name AS driver, sr.grid_position, rw.race_name, s.year
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1 AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.grid_position > 1
      ORDER BY sr.grid_position DESC LIMIT 50
    `).map(r => ({
      driver: r.driver,
      value: `P${r.grid_position}`,
      detail: `Won from P${r.grid_position} at ${r.race_name} (${r.year})`
    }))).slice(0, 10));
    const most_poles_lost = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' poles without the win' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.qualifying_position = 1
        AND (sr.finishing_position IS NULL OR sr.finishing_position != 1 OR sr.dnf = 1)
      GROUP BY sr.driver_id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const chronoRows = all(`
      SELECT d.name AS driver, sr.finishing_position, sr.dnf, sr.points
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.session_type = 'race'
      ORDER BY sr.driver_id, rw.race_date ASC, rw.round_number ASC
    `);
    const bestPodStreak = {},
      bestPtsStreak = {};
    let _cd = null,
      _pod = 0,
      _pts = 0;
    for (const r of chronoRows) {
      if (r.driver !== _cd) {
        _cd = r.driver;
        _pod = 0;
        _pts = 0;
      }
      const isPod = !r.dnf && r.finishing_position != null && r.finishing_position <= 3;
      const isPts = !r.dnf && (r.points ?? 0) > 0;
      _pod = isPod ? _pod + 1 : 0;
      _pts = isPts ? _pts + 1 : 0;
      if (_pod > (bestPodStreak[_cd] ?? 0)) bestPodStreak[_cd] = _pod;
      if (_pts > (bestPtsStreak[_cd] ?? 0)) bestPtsStreak[_cd] = _pts;
    }
    const streakRows = (map, noun) => Object.entries(map).filter(([, v]) => v >= 2).map(([driver, v]) => ({
      driver,
      value: v,
      detail: `${v} consecutive ${noun}`
    }));
    const longest_podium_streak = addRank(maxMergeHistorical('longest_podium_streak', streakRows(bestPodStreak, 'podiums')));
    const longest_points_streak = addRank(maxMergeHistorical('longest_points_streak', streakRows(bestPtsStreak, 'points finishes')));
    const titleMarginRows = all(`
      WITH season_pts AS (
        SELECT sr.driver_id, s.year, SUM(sr.points) AS pts
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        WHERE sr.session_type IN ('race','sprint') AND s.locked = 1
        GROUP BY sr.driver_id, s.year
      ),
      ranked AS (
        SELECT year, driver_id, pts,
               ROW_NUMBER() OVER (PARTITION BY year ORDER BY pts DESC) AS rn
        FROM season_pts
      )
      SELECT r1.year,
             d1.name AS champion, d2.name AS runner_up,
             ROUND(r1.pts - r2.pts, 0) AS margin,
             ROUND(r1.pts, 0) AS champ_pts, ROUND(r2.pts, 0) AS runner_pts
      FROM ranked r1
      JOIN ranked r2 ON r2.year = r1.year AND r2.rn = 2
      JOIN drivers d1 ON d1.id = r1.driver_id
      JOIN drivers d2 ON d2.id = r2.driver_id
      WHERE r1.rn = 1
    `).map(r => ({
      driver: r.champion,
      value: r.margin,
      detail: `${r.year} — ${r.champ_pts} pts vs ${r.runner_up} (${r.runner_pts})`
    }));
    const biggest_title_margin = addRank([...titleMarginRows].sort((a, b) => b.value - a.value).slice(0, 10));
    const closest_title_fight = addRank([...titleMarginRows].sort((a, b) => a.value - b.value).slice(0, 10));
    const titleRankRows = all(`
      WITH season_pts AS (
        SELECT rw.season_id, s.year, sr.driver_id,
               SUM(sr.points) AS pts,
               COUNT(*) FILTER (WHERE sr.finishing_position = 1
                                  AND sr.session_type = 'race') AS wins
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        WHERE s.locked = 1 AND sr.session_type IN ('race','sprint')
        GROUP BY rw.season_id, sr.driver_id
      )
      SELECT year, driver_id, pts,
             ROW_NUMBER() OVER (PARTITION BY season_id
                                ORDER BY pts DESC, wins DESC, driver_id) AS rn
      FROM season_pts
    `);
    const driverName = {};
    for (const d of all('SELECT id, name FROM drivers')) driverName[d.id] = d.name;
    const runnerUps = {},
      top3s = {};
    for (const r of titleRankRows) {
      if (r.rn === 2) (runnerUps[r.driver_id] ??= []).push(r.year);
      if (r.rn <= 3) (top3s[r.driver_id] ??= []).push(r.year);
    }
    const toTitleTable = (map, noun) => addRank(Object.entries(map).map(([id, years]) => ({
      driver: driverName[id] ?? `#${id}`,
      value: years.length,
      detail: `${noun}: ${years.sort().join(', ')}`
    })).sort((a, b) => b.value - a.value).slice(0, 10));
    const runnerUpsDb = Object.entries(runnerUps).map(([id, years]) => ({
      driver: driverName[id] ?? `#${id}`,
      value: years.length,
      detail: `P2 in ${years.sort().join(', ')}`
    }));
    const most_title_runner_ups = addRank(sumMergeHistorical('title_runner_ups', runnerUpsDb, 'runner-up finishes'));
    const most_top3_title_finishes = toTitleTable(top3s, 'top 3 in');
    const best_teammate_h2h = addRank(all(`
      SELECT d.name AS driver,
             ROUND(SUM(CASE WHEN sr.finishing_position < tm.finishing_position THEN 1.0 ELSE 0 END)
                   * 100.0 / COUNT(*), 1) AS value,
             SUM(CASE WHEN sr.finishing_position < tm.finishing_position THEN 1 ELSE 0 END)
               || ' of ' || COUNT(*) || ' races ahead of teammate' AS detail
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      JOIN driver_team_history dth  ON dth.driver_id = sr.driver_id AND dth.season = s.year
      JOIN driver_team_history dth2 ON dth2.team_id = dth.team_id AND dth2.season = s.year
                                    AND dth2.driver_id != sr.driver_id
      JOIN session_results tm ON tm.race_weekend_id = sr.race_weekend_id
                              AND tm.driver_id = dth2.driver_id AND tm.session_type = 'race'
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race'
        AND sr.classified = 1 AND tm.classified = 1
        AND sr.finishing_position IS NOT NULL AND tm.finishing_position IS NOT NULL
      GROUP BY sr.driver_id HAVING COUNT(*) >= 20
      ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value + '%',
      detail: r.detail
    })));
    const most_win_fl_doubles = addRank(all(`
      SELECT d.name AS driver, COUNT(*) AS value,
             COUNT(*) || ' wins with fastest lap' AS detail
      FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1
        AND sr.fastest_lap = 1 AND sr.dnf = 0
      GROUP BY sr.driver_id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const winPctSeasonDb = all(`
      SELECT d.name AS driver, s.year,
             ROUND(SUM(CASE WHEN sr.finishing_position = 1 AND sr.dnf = 0 THEN 1.0 ELSE 0 END)
                   * 100.0 / COUNT(*), 1) AS value,
             SUM(CASE WHEN sr.finishing_position = 1 AND sr.dnf = 0 THEN 1 ELSE 0 END)
               || ' wins from ' || COUNT(*) || ' races in ' || s.year AS detail
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race'
      GROUP BY sr.driver_id, rw.season_id
      HAVING COUNT(*) >= 10 AND value > 0
      ORDER BY value DESC LIMIT 20
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    }));
    const best_season_win_pct = addRank(mergeHistorical('best_season_win_pct', winPctSeasonDb, 'value').map(r => ({
      driver: r.driver,
      value: r.value + '%',
      detail: r.detail
    })));
    const TEAM_RACE_JOIN = `
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = s.year
      JOIN teams t ON t.id = dth.team_id
    `;
    const team_most_wins = addRank(all(`
      SELECT t.name AS driver, COUNT(*) AS value, COUNT(*) || ' race wins' AS detail
      ${TEAM_RACE_JOIN}
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1 AND sr.dnf = 0
      GROUP BY t.id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const team_most_podiums = addRank(all(`
      SELECT t.name AS driver, COUNT(*) AS value, COUNT(*) || ' podium finishes' AS detail
      ${TEAM_RACE_JOIN}
      WHERE sr.session_type = 'race' AND sr.finishing_position <= 3 AND sr.dnf = 0
      GROUP BY t.id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const team_most_poles = addRank(all(`
      SELECT t.name AS driver, COUNT(*) AS value, COUNT(*) || ' pole positions' AS detail
      ${TEAM_RACE_JOIN}
      WHERE sr.session_type = 'race' AND sr.qualifying_position = 1
      GROUP BY t.id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const team_most_points = addRank(all(`
      SELECT t.name AS driver, ROUND(SUM(sr.points), 0) AS value,
             ROUND(SUM(sr.points), 0) || ' points (incl. sprints)' AS detail
      ${TEAM_RACE_JOIN}
      WHERE sr.session_type IN ('race','sprint')
      GROUP BY t.id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const teamWeekendAgg = `
      SELECT rw.id AS wid, t.id AS tid, t.name AS team,
             SUM(CASE WHEN sr.finishing_position = 1 AND sr.dnf = 0 THEN 1 ELSE 0 END) AS p1,
             SUM(CASE WHEN sr.finishing_position = 2 AND sr.dnf = 0 THEN 1 ELSE 0 END) AS p2,
             SUM(CASE WHEN sr.finishing_position <= 3 AND sr.dnf = 0
                       AND sr.finishing_position IS NOT NULL THEN 1 ELSE 0 END) AS pods,
             SUM(CASE WHEN sr.points > 0 THEN 1 ELSE 0 END) AS scorers,
             SUM(CASE WHEN sr.dnf = 1 THEN 1 ELSE 0 END) AS dnfs
      ${TEAM_RACE_JOIN}
      WHERE sr.session_type = 'race'
      GROUP BY rw.id, t.id
    `;
    const team_most_one_twos = addRank(all(`
      SELECT team AS driver, COUNT(*) AS value, COUNT(*) || ' 1-2 finishes' AS detail
      FROM (${teamWeekendAgg}) WHERE p1 >= 1 AND p2 >= 1
      GROUP BY tid ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const team_most_double_podiums = addRank(all(`
      SELECT team AS driver, COUNT(*) AS value, COUNT(*) || ' races with both cars on the podium' AS detail
      FROM (${teamWeekendAgg}) WHERE pods >= 2
      GROUP BY tid ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const team_most_double_points = addRank(all(`
      SELECT team AS driver, COUNT(*) AS value, COUNT(*) || ' races with both cars scoring' AS detail
      FROM (${teamWeekendAgg}) WHERE scorers >= 2
      GROUP BY tid ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const team_best_avg_finish = addRank(all(`
      SELECT t.name AS driver, ROUND(AVG(sr.finishing_position), 2) AS value,
             'avg P' || ROUND(AVG(sr.finishing_position), 1) || ' over ' || COUNT(*) || ' car-races' AS detail
      ${TEAM_RACE_JOIN}
      WHERE sr.session_type = 'race' AND sr.classified = 1 AND sr.finishing_position IS NOT NULL
      GROUP BY t.id HAVING COUNT(*) >= 20
      ORDER BY value ASC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const team_most_dnfs = addRank(all(`
      SELECT t.name AS driver, COUNT(*) AS value, COUNT(*) || ' retirements' AS detail
      ${TEAM_RACE_JOIN}
      WHERE sr.session_type = 'race' AND sr.dnf = 1
      GROUP BY t.id ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const team_constructor_titles = addRank(all(`
      WITH team_season AS (
        SELECT rw.season_id, s.year, t.id AS tid, t.name AS team, SUM(sr.points) AS pts
        ${TEAM_RACE_JOIN}
        WHERE s.locked = 1 AND sr.session_type IN ('race','sprint')
        GROUP BY rw.season_id, t.id
      ),
      ranked AS (
        SELECT year, tid, team, pts,
               ROW_NUMBER() OVER (PARTITION BY season_id ORDER BY pts DESC) AS rn
        FROM team_season
      )
      SELECT team AS driver, COUNT(*) AS value,
             'champions: ' || GROUP_CONCAT(year, ', ') AS detail
      FROM ranked WHERE rn = 1
      GROUP BY tid ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value,
      detail: r.detail
    })));
    const teamWinRows = all(`
      SELECT t.name AS team, rw.race_date, rw.round_number
      ${TEAM_RACE_JOIN}
      WHERE sr.session_type = 'race' AND sr.finishing_position = 1 AND sr.dnf = 0
      ORDER BY rw.race_date ASC, rw.round_number ASC
    `);
    const teamStreaks = {};
    let _lastTeam = null,
      _tStreak = 0;
    const flushTeamStreak = () => {
      if (_lastTeam && _tStreak >= 2 && _tStreak > (teamStreaks[_lastTeam] ?? 0)) teamStreaks[_lastTeam] = _tStreak;
    };
    for (const w of teamWinRows) {
      if (w.team === _lastTeam) _tStreak++;else {
        flushTeamStreak();
        _lastTeam = w.team;
        _tStreak = 1;
      }
    }
    flushTeamStreak();
    const team_longest_win_streak = addRank(Object.entries(teamStreaks).map(([team, v]) => ({
      driver: team,
      value: v,
      detail: `${v} consecutive race wins`
    })).sort((a, b) => b.value - a.value).slice(0, 10));
    const team_win_rate = addRank(all(`
      SELECT team AS driver,
             ROUND(SUM(CASE WHEN p1 >= 1 THEN 1.0 ELSE 0 END) * 100.0 / COUNT(*), 1) AS value,
             CAST(SUM(CASE WHEN p1 >= 1 THEN 1 ELSE 0 END) AS INTEGER) || ' wins from ' || COUNT(*) || ' races entered' AS detail
      FROM (${teamWeekendAgg})
      GROUP BY tid HAVING SUM(CASE WHEN p1 >= 1 THEN 1 ELSE 0 END) > 0
      ORDER BY value DESC LIMIT 10
    `).map(r => ({
      driver: r.driver,
      value: r.value + '%',
      detail: r.detail
    })));
    res.json({
      most_race_wins,
      most_podiums,
      most_poles,
      most_fastest_laps,
      most_career_points,
      most_race_starts,
      most_championships,
      most_dotd,
      most_dnfs,
      best_win_rate,
      best_avg_finish,
      best_podium_rate,
      most_career_top10,
      most_top5_career,
      most_seasons_raced,
      most_grand_slams,
      most_hat_tricks,
      youngest_race_winners,
      oldest_race_winners,
      youngest_pole_sitters,
      oldest_pole_sitters,
      youngest_podium,
      oldest_podium,
      youngest_champion,
      oldest_champion,
      youngest_grand_slam,
      biggest_single_race_comeback,
      most_different_tracks_won,
      most_sprint_wins,
      highest_single_race_points,
      biggest_position_loss,
      most_wins_single_season,
      most_points_single_season,
      most_podiums_single_season,
      most_poles_single_season,
      most_fl_single_season,
      most_positions_gained_season,
      most_dnfs_single_season,
      most_positions_gained_career,
      most_wins_no_championship,
      most_points_no_win,
      most_different_winners_seasons,
      longest_win_streak,
      most_starts_no_podium,
      consistency_index,
      race_craft,
      overachiever_ranking,
      circuit_specialists,
      pole_conversion,
      most_reliable,
      season_dominance_ranking,
      most_underperformances,
      best_points_per_start,
      most_sprint_podiums,
      most_front_row_starts,
      most_wins_from_pole,
      best_avg_grid,
      deepest_grid_win,
      most_poles_lost,
      longest_podium_streak,
      longest_points_streak,
      biggest_title_margin,
      closest_title_fight,
      most_title_runner_ups,
      most_top3_title_finishes,
      best_teammate_h2h,
      most_win_fl_doubles,
      best_season_win_pct,
      team_most_wins,
      team_most_podiums,
      team_most_poles,
      team_most_points,
      team_most_one_twos,
      team_most_double_podiums,
      team_most_double_points,
      team_best_avg_finish,
      team_most_dnfs,
      team_constructor_titles,
      team_longest_win_streak,
      team_win_rate
    });
  });
  return router;
}
