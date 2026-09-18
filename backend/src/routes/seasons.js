import { Router } from 'express';
import { rebuildPrecomputed } from './extrapolation.js';
import { computeSeasonAwards } from './awards.js';
import { applyTeamDevelopment } from '../universe/simLayers.js';
import { applySeasonEvolution } from '../universe/evolution.js';
import { generateTeamEpithets } from '../universe/teamIdentity.js';
import { developProspects } from '../universe/academy.js';
import { seedSponsors, applySponsorRevenue, applyInjuriesAndRecovery, applyRegulationReset, detectFarewellTours, generateEsportsNews } from '../universe/extras.js';
import { seedTeamStaff, generateOffseasonStorylines, persistDynasties, detectUnderdogs, generateSeasonArc, generateTeamSocial } from '../universe/expansion2.js';
import { runSillySeasonScouting, resolveBackgroundThreads } from '../universe/sillyseason.js';
import { reconcileChampionNumber } from '../database.js';
import { scanAchievements, reconcileHallOfFame } from '../universe/legacy.js';
import { publishEventNews } from '../universe/news.js';
import { renewContractsForSeason, publishContractNews } from '../universe/contracts.js';
import { generateTeamSeasonNews, refreshAllTeamStories } from '../universe/teams.js';
export function seasonsRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  function buildDriverStandings(seasonId, year, throughRound) {
    const roundClause = throughRound != null ? 'AND round_number <= ?' : '';
    const params = throughRound != null ? [year, seasonId, throughRound] : [year, seasonId];
    return all(`
      SELECT
        d.id, d.name, d.short_name, d.number, d.nationality,
        t.name          AS team,
        t.color_primary AS team_color,
        COALESCE(SUM(sr.points), 0)                                              AS points,
        COUNT(*) FILTER (WHERE sr.finishing_position = 1)                        AS wins,
        COUNT(*) FILTER (WHERE sr.finishing_position <= 3
                           AND sr.finishing_position IS NOT NULL)                 AS podiums,
        COUNT(*) FILTER (WHERE sr.dnf = 1)                                       AS dnfs,
        COUNT(*) FILTER (WHERE sr.classified = 1)                                AS races_entered,
        COUNT(*) FILTER (WHERE sr.fastest_lap = 1)                               AS fastest_laps
      FROM drivers d
      JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?
      JOIN teams t ON t.id = dth.team_id
      LEFT JOIN session_results sr ON sr.driver_id = d.id
        AND sr.session_type = 'race'
        AND sr.race_weekend_id IN (
          SELECT id FROM race_weekends
          WHERE season_id = ? ${roundClause}
        )
      GROUP BY d.id
      ORDER BY points DESC, wins DESC
    `, ...params);
  }
  function buildConstructorStandings(seasonId, year, throughRound) {
    const roundClause = throughRound != null ? 'AND round_number <= ?' : '';
    const params = throughRound != null ? [year, seasonId, throughRound] : [year, seasonId];
    return all(`
      SELECT
        t.id, t.name, t.color_primary, t.color_secondary, t.short_name,
        COALESCE(SUM(sr.points), 0)                                      AS points,
        COUNT(*) FILTER (WHERE sr.finishing_position = 1)                AS wins,
        COUNT(*) FILTER (WHERE sr.finishing_position <= 3
                           AND sr.finishing_position IS NOT NULL)         AS podiums,
        COUNT(*) FILTER (WHERE sr.dnf = 1)                               AS dnfs,
        COUNT(*) FILTER (WHERE sr.classified = 1)                        AS races_entered
      FROM teams t
      JOIN driver_team_history dth ON dth.team_id = t.id AND dth.season = ?
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
        AND sr.session_type = 'race'
        AND sr.race_weekend_id IN (
          SELECT id FROM race_weekends
          WHERE season_id = ? ${roundClause}
        )
      GROUP BY t.id
      ORDER BY points DESC, wins DESC
    `, ...params);
  }
  router.get('/api/standings/drivers/:year', (req, res) => {
    const year = parseInt(req.params.year, 10);
    const season = get('SELECT id FROM seasons WHERE year = ?', year);
    if (!season) return res.status(404).json({
      error: `Season ${year} not found`
    });
    const throughRound = req.query.through_round != null ? parseInt(req.query.through_round, 10) : null;
    const current = buildDriverStandings(season.id, year, throughRound);
    let prevMap = {};
    if (throughRound != null && throughRound > 1) {
      const prev = buildDriverStandings(season.id, year, throughRound - 1);
      prev.forEach((r, i) => {
        prevMap[r.id] = i + 1;
      });
    } else if (throughRound == null) {
      const lastCompleted = get(`
        SELECT rw.round_number FROM race_weekends rw
        WHERE rw.season_id = ?
          AND EXISTS (
            SELECT 1 FROM session_results sr
            WHERE sr.race_weekend_id = rw.id
              AND sr.session_type = 'race'
              AND sr.finishing_position IS NOT NULL
          )
        ORDER BY rw.round_number DESC LIMIT 1
      `, season.id);
      if (lastCompleted && lastCompleted.round_number > 1) {
        const prev = buildDriverStandings(season.id, year, lastCompleted.round_number - 1);
        prev.forEach((r, i) => {
          prevMap[r.id] = i + 1;
        });
      }
    }
    const result = current.map((r, i) => {
      const pos = i + 1;
      const prevPos = prevMap[r.id];
      const position_change = prevPos != null ? prevPos - pos : null;
      return {
        position: pos,
        position_change,
        ...r
      };
    });
    res.json(result);
  });
  router.get('/api/standings/constructors/:year', (req, res) => {
    const year = parseInt(req.params.year, 10);
    const season = get('SELECT id FROM seasons WHERE year = ?', year);
    if (!season) return res.status(404).json({
      error: `Season ${year} not found`
    });
    const throughRound = req.query.through_round != null ? parseInt(req.query.through_round, 10) : null;
    const current = buildConstructorStandings(season.id, year, throughRound);
    let prevMap = {};
    if (throughRound != null && throughRound > 1) {
      const prev = buildConstructorStandings(season.id, year, throughRound - 1);
      prev.forEach((r, i) => {
        prevMap[r.id] = i + 1;
      });
    } else if (throughRound == null) {
      const lastCompleted = get(`
        SELECT rw.round_number FROM race_weekends rw
        WHERE rw.season_id = ?
          AND EXISTS (
            SELECT 1 FROM session_results sr
            WHERE sr.race_weekend_id = rw.id
              AND sr.session_type = 'race'
              AND sr.finishing_position IS NOT NULL
          )
        ORDER BY rw.round_number DESC LIMIT 1
      `, season.id);
      if (lastCompleted && lastCompleted.round_number > 1) {
        const prev = buildConstructorStandings(season.id, year, lastCompleted.round_number - 1);
        prev.forEach((r, i) => {
          prevMap[r.id] = i + 1;
        });
      }
    }
    const result = current.map((r, i) => {
      const pos = i + 1;
      const prevPos = prevMap[r.id];
      const position_change = prevPos != null ? prevPos - pos : null;
      return {
        position: pos,
        position_change,
        ...r
      };
    });
    res.json(result);
  });
  router.get('/api/season/:year/races', (req, res) => {
    const year = parseInt(req.params.year, 10);
    const season = get('SELECT id FROM seasons WHERE year = ?', year);
    if (!season) return res.status(404).json({
      error: 'Season not found'
    });
    const weekends = all(`
      SELECT rw.id, rw.round_number, rw.race_name, rw.race_date,
             rw.is_extrapolated, rw.result_locked, rw.result_origin, rw.source_url, rw.is_sprint_weekend,
             COALESCE(t.circuit_name,t.name) AS circuit_name,
             t.city, t.country, t.circuit_length_km
      FROM race_weekends rw
      JOIN tracks t ON t.id = rw.track_id
      WHERE rw.season_id = ?
      ORDER BY rw.round_number
    `, season.id);
    const result = weekends.map(w => {
      const podium = all(`
        SELECT d.name, sr.finishing_position, t.color_primary as team_color
        FROM session_results sr
        JOIN drivers d ON d.id = sr.driver_id
        LEFT JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?
        LEFT JOIN teams t ON t.id = COALESCE(sr.team_id, dth.team_id)
        WHERE sr.race_weekend_id = ?
          AND sr.session_type = 'race'
          AND sr.finishing_position IN (1, 2, 3)
        ORDER BY sr.finishing_position ASC
        LIMIT 3
      `, year, w.id);
      const p1 = podium.find(p => p.finishing_position === 1);
      const p2 = podium.find(p => p.finishing_position === 2);
      const p3 = podium.find(p => p.finishing_position === 3);
      return {
        ...w,
        winner: p1 ? p1.name : null,
        winner_team_color: p1 ? p1.team_color : null,
        p2_driver: p2 ? p2.name : null,
        p3_driver: p3 ? p3.name : null
      };
    });
    res.json(result);
  });
  router.get('/api/seasons', (_req, res) => {
    res.json(all('SELECT id, year, locked, is_current FROM seasons ORDER BY year DESC'));
  });
  router.post('/api/seasons/advance', (req, res) => {
    const currentSeason = get('SELECT id, year FROM seasons WHERE is_current = 1');
    if (!currentSeason) return res.status(400).json({
      error: 'No current season found'
    });
    const nextYear = Number(currentSeason.year) + 1;
    let nextSeason = get('SELECT id, year FROM seasons WHERE year = ?', nextYear);
    if (!nextSeason) {
      const r = db.prepare('INSERT INTO seasons (year) VALUES (?)').run(nextYear);
      nextSeason = {
        id: Number(r.lastInsertRowid),
        year: nextYear
      };
    } else {
      nextSeason = {
        id: Number(nextSeason.id),
        year: nextSeason.year
      };
    }
    const ensureTrack = (name, circuit, city, country, lengthKm) => {
      const ex = get('SELECT id FROM tracks WHERE city = ?', city);
      if (ex) return Number(ex.id);
      const r = db.prepare('INSERT INTO tracks (name, circuit_name, city, country, circuit_length_km) VALUES (?, ?, ?, ?, ?)').run(name, circuit, city, country, lengthKm);
      return Number(r.lastInsertRowid);
    };
    ensureTrack('Bahrain Grand Prix', 'Desert Ring', 'Bahrain', 'Bahrain', 5.4);
    ensureTrack('Saudi Arabian Grand Prix', 'Sand Kingdom', 'Saudi Arabia', 'Saudi Arabia', 6.1);
    ensureTrack('Australian Grand Prix', 'Southern Isle', 'Australia', 'Australia', 5.2);
    ensureTrack('Chinese Grand Prix', 'Jade River', 'China', 'China', 5.4);
    ensureTrack('Azerbaijan Grand Prix', 'Caspian City', 'Azerbaijan', 'Azerbaijan', 6);
    ensureTrack('United States Grand Prix', 'Daylight Park', 'USA', 'United States', 5.5);
    ensureTrack('Italian Grand Prix', 'Torque Valley', 'Italy', 'Italy', 5.7);
    ensureTrack('Monaco Grand Prix', 'Royal Gardens', 'Monaco', 'Monaco', 3.3);
    ensureTrack('Spanish Grand Prix', 'Iberian Circuit', 'Spain', 'Spain', 4.6);
    ensureTrack('Canadian Grand Prix', 'Maple Land', 'Canada', 'Canada', 4.3);
    ensureTrack('Austrian Grand Prix', 'Summit Ring', 'Austria', 'Austria', 4.3);
    ensureTrack('British Grand Prix', 'Oakshire', 'United Kingdom', 'United Kingdom', 5.8);
    ensureTrack('Hungarian Grand Prix', 'Danube Park', 'Hungary', 'Hungary', 4.3);
    ensureTrack('Belgian Grand Prix', 'Heritage Circuit', 'Belgium', 'Belgium', 7);
    ensureTrack('Dutch Grand Prix', 'Dune Coast', 'Netherlands', 'Netherlands', 4.2);
    ensureTrack('Emilia Romagna Grand Prix', 'Green Park', 'Green Park', 'Italy', 4.9);
    ensureTrack('Singapore Grand Prix', 'Lion City', 'Singapore', 'Singapore', 4.9);
    ensureTrack('Japanese Grand Prix', 'Cypress Hill', 'Japan', 'Japan', 5.8);
    ensureTrack('Qatar Grand Prix', 'Desert Moon', 'Qatar', 'Qatar', 5.4);
    ensureTrack('Miami Grand Prix', 'Lone Star', 'Lone Star', 'United States', 5.4);
    ensureTrack('Mexican Grand Prix', 'Aztec Land', 'Mexico', 'Mexico', 4.3);
    ensureTrack('Brazilian Grand Prix', 'Emerald Hills', 'Brazil', 'Brazil', 4.3);
    ensureTrack('Las Vegas Grand Prix', 'Electric District', 'Electric District', 'United States', 6.2);
    ensureTrack('Portuguese Grand Prix', 'Atlantic Cliffs', 'Portugal', 'Portugal', 4.6);
    ensureTrack('German Grand Prix', 'Black Forest', 'Germany', 'Germany', 4.5);
    ensureTrack('Malaysian Grand Prix', 'Monsoon Park', 'Malaysia', 'Malaysia', 5.5);
    ensureTrack('Turkish Grand Prix', 'Bosphorus Ring', 'Turkey', 'Turkey', 5.3);
    ensureTrack('Tuscan Grand Prix', 'Vineyard Circuit', 'Vineyard', 'Italy', 5.2);
    ensureTrack('European Grand Prix', 'Union Park', 'Europe', 'Europe', 5.4);
    ensureTrack('Madrid Grand Prix', 'Royal Avenue', 'Royal Avenue', 'Spain', 5.5);
    ensureTrack('French Grand Prix', 'Azure Plains', 'France', 'France', 5.8);
    ensureTrack('Andalusian Grand Prix', 'Sunset Ridge', 'Sunset Ridge', 'Spain', 4.4);
    ensureTrack('South African Grand Prix', 'Baobab Circuit', 'South Africa', 'South Africa', 4.2);
    ensureTrack('Abu Dhabi Grand Prix', 'Sunset Harbor', 'UAE', 'United Arab Emirates', 5.2);
    db.exec('BEGIN');
    try {
      if (nextYear === 2027) {
        const getTrackId = city => {
          const t = get('SELECT id FROM tracks WHERE city = ?', city);
          return t ? Number(t.id) : null;
        };
        const cal = [{
          r: 1,
          city: 'Bahrain',
          race: 'Bahrain Grand Prix',
          date: '2027-03-07'
        }, {
          r: 2,
          city: 'Saudi Arabia',
          race: 'Saudi Arabian Grand Prix',
          date: '2027-03-14'
        }, {
          r: 3,
          city: 'Australia',
          race: 'Australian Grand Prix',
          date: '2027-03-21'
        }, {
          r: 4,
          city: 'China',
          race: 'Chinese Grand Prix',
          date: '2027-03-28'
        }, {
          r: 5,
          city: 'Azerbaijan',
          race: 'Azerbaijan Grand Prix',
          date: '2027-04-04'
        }, {
          r: 6,
          city: 'USA',
          race: 'United States Grand Prix',
          date: '2027-04-11'
        }, {
          r: 7,
          city: 'Italy',
          race: 'Italian Grand Prix',
          date: '2027-04-18'
        }, {
          r: 8,
          city: 'Monaco',
          race: 'Monaco Grand Prix',
          date: '2027-04-25'
        }, {
          r: 9,
          city: 'Spain',
          race: 'Spanish Grand Prix',
          date: '2027-05-02'
        }, {
          r: 10,
          city: 'Canada',
          race: 'Canadian Grand Prix',
          date: '2027-05-09'
        }, {
          r: 11,
          city: 'Austria',
          race: 'Austrian Grand Prix',
          date: '2027-05-16'
        }, {
          r: 12,
          city: 'United Kingdom',
          race: 'British Grand Prix',
          date: '2027-05-23'
        }, {
          r: 13,
          city: 'Hungary',
          race: 'Hungarian Grand Prix',
          date: '2027-05-30'
        }, {
          r: 14,
          city: 'Belgium',
          race: 'Belgian Grand Prix',
          date: '2027-06-06'
        }, {
          r: 15,
          city: 'Netherlands',
          race: 'Dutch Grand Prix',
          date: '2027-06-13'
        }, {
          r: 16,
          city: 'Green Park',
          race: 'Emilia Romagna Grand Prix',
          date: '2027-06-20'
        }, {
          r: 17,
          city: 'Singapore',
          race: 'Singapore Grand Prix',
          date: '2027-06-27'
        }, {
          r: 18,
          city: 'Japan',
          race: 'Japanese Grand Prix',
          date: '2027-07-04'
        }, {
          r: 19,
          city: 'Qatar',
          race: 'Qatar Grand Prix',
          date: '2027-07-11'
        }, {
          r: 20,
          city: 'Lone Star',
          race: 'Miami Grand Prix',
          date: '2027-07-18'
        }, {
          r: 21,
          city: 'Mexico',
          race: 'Mexican Grand Prix',
          date: '2027-07-25'
        }, {
          r: 22,
          city: 'Brazil',
          race: 'Brazilian Grand Prix',
          date: '2027-08-01'
        }, {
          r: 23,
          city: 'Electric District',
          race: 'Las Vegas Grand Prix',
          date: '2027-08-08'
        }, {
          r: 24,
          city: 'Portugal',
          race: 'Portuguese Grand Prix',
          date: '2027-08-15'
        }, {
          r: 25,
          city: 'Germany',
          race: 'German Grand Prix',
          date: '2027-08-22'
        }, {
          r: 26,
          city: 'Malaysia',
          race: 'Malaysian Grand Prix',
          date: '2027-08-29'
        }, {
          r: 27,
          city: 'Turkey',
          race: 'Turkish Grand Prix',
          date: '2027-09-05'
        }, {
          r: 28,
          city: 'Vineyard',
          race: 'Tuscan Grand Prix',
          date: '2027-09-12'
        }, {
          r: 29,
          city: 'Europe',
          race: 'European Grand Prix',
          date: '2027-09-19'
        }, {
          r: 30,
          city: 'Royal Avenue',
          race: 'Madrid Grand Prix',
          date: '2027-09-26'
        }, {
          r: 31,
          city: 'France',
          race: 'French Grand Prix',
          date: '2027-10-03'
        }, {
          r: 32,
          city: 'Sunset Ridge',
          race: 'Andalusian Grand Prix',
          date: '2027-10-10'
        }, {
          r: 33,
          city: 'South Africa',
          race: 'South African Grand Prix',
          date: '2027-10-17'
        }, {
          r: 34,
          city: 'UAE',
          race: 'Abu Dhabi Grand Prix',
          date: '2027-10-24'
        }];
        for (const c of cal) {
          const exists = get('SELECT id FROM race_weekends WHERE season_id = ? AND round_number = ?', nextSeason.id, c.r);
          if (exists) continue;
          const tid = getTrackId(c.city);
          if (!tid) {
            console.warn('Track not found: ' + c.city);
            continue;
          }
          db.prepare('INSERT INTO race_weekends (season_id, track_id, round_number, race_name, race_date, is_sprint_weekend) VALUES (?,?,?,?,?,0)').run(nextSeason.id, tid, c.r, c.race, c.date);
        }
      } else {
        const currentRaces = all('SELECT track_id, round_number, race_name, race_date, is_sprint_weekend FROM race_weekends WHERE season_id = ? ORDER BY round_number', Number(currentSeason.id));
        for (const race of currentRaces) {
          const exists = get('SELECT id FROM race_weekends WHERE season_id = ? AND round_number = ?', nextSeason.id, race.round_number);
          if (exists) continue;
          let nextDate = null;
          if (race.race_date) {
            const d = new Date(race.race_date);
            d.setFullYear(d.getFullYear() + 1);
            nextDate = d.toISOString().split('T')[0];
          }
          db.prepare('INSERT INTO race_weekends (season_id, track_id, round_number, race_name, race_date, is_sprint_weekend) VALUES (?,?,?,?,?,?)').run(nextSeason.id, race.track_id, race.round_number, race.race_name, nextDate, race.is_sprint_weekend);
        }
      }
      const currentDrivers = all('SELECT driver_id, team_id FROM driver_team_history WHERE season = ?', Number(currentSeason.year));
      for (const d of currentDrivers) {
        const exists = get('SELECT id FROM driver_team_history WHERE driver_id = ? AND season = ?', d.driver_id, nextYear);
        if (!exists) {
          db.prepare('INSERT INTO driver_team_history (driver_id, team_id, season) VALUES (?,?,?)').run(d.driver_id, d.team_id, nextYear);
        }
      }
      db.prepare('UPDATE seasons SET locked = 1, is_current = 0 WHERE id = ?').run(Number(currentSeason.id));
      db.prepare('UPDATE seasons SET is_current = 1 WHERE id = ?').run(nextSeason.id);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    const champion = db.prepare(`
      SELECT dth.driver_id, d.name AS driver_name, COALESCE(SUM(sr.points), 0) AS pts
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
        AND sr.session_type IN ('race', 'sprint')
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
      WHERE dth.season = ?
      GROUP BY dth.driver_id
      ORDER BY pts DESC
      LIMIT 1
    `).get(Number(currentSeason.id), Number(currentSeason.year));
    let championName = null;
    let championNumber = null;
    if (champion) {
      const champId = Number(champion.driver_id);
      championName = champion.driver_name;
      rebuildPrecomputed(db);
      const prevNo1 = db.prepare('SELECT id, number, permanent_number FROM drivers WHERE number = 1 AND id != ?').get(champId);
      const champHasOne = db.prepare('SELECT number FROM drivers WHERE id = ?').get(champId);
      if (prevNo1 || champHasOne && Number(champHasOne.number) !== 1) {
        if (prevNo1) db.prepare('UPDATE drivers SET number = 9997 WHERE id = ?').run(Number(prevNo1.id));
        db.prepare('UPDATE drivers SET number = 9996 WHERE id = ?').run(champId);
        db.prepare('UPDATE drivers SET number = 1 WHERE id = ?').run(champId);
        if (prevNo1) {
          const revertTo = Number(prevNo1.permanent_number) || Number(prevNo1.number) || 9998;
          const taken = db.prepare('SELECT 1 FROM drivers WHERE number = ? AND id != ?').get(revertTo, Number(prevNo1.id));
          db.prepare('UPDATE drivers SET number = ? WHERE id = ?').run(taken ? 9995 : revertTo, Number(prevNo1.id));
        }
      }
      const finalChamp = db.prepare('SELECT number FROM drivers WHERE id = ?').get(champId);
      championNumber = finalChamp ? Number(finalChamp.number) : null;
    }
    try {
      computeSeasonAwards(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[awards]', e.message);
    }
    let evolution = null;
    try {
      evolution = applySeasonEvolution(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[evolution]', e.message);
    }
    try {
      scanAchievements(db);
    } catch (e) {
      console.error('[achievements]', e.message);
    }
    try {
      developProspects(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[academy]', e.message);
    }
    let hofInducted = [];
    try {
      hofInducted = reconcileHallOfFame(db, Number(currentSeason.year)).inducted;
    } catch (e) {
      console.error('[hof]', e.message);
    }
    try {
      const signings = renewContractsForSeason(db, nextYear);
      publishContractNews(db, nextYear, signings);
    } catch (e) {
      console.error('[contracts]', e.message);
    }
    try {
      for (const name of hofInducted) {
        const d = get('SELECT id FROM drivers WHERE name = ?', name);
        publishEventNews(db, {
          season: Number(currentSeason.year),
          source: 'formula1',
          category: 'record',
          headline: `${name} enters the Grid26 Hall of Fame`,
          summary: `${name}'s career has crossed the threshold for immortality — a Hall of Fame induction confirmed.`,
          importance: 5,
          driverIds: d ? [Number(d.id)] : []
        });
      }
    } catch (e) {
      console.error('[hof-news]', e.message);
    }
    try {
      if (champion) {
        publishEventNews(db, {
          season: Number(currentSeason.year),
          source: 'formula1',
          category: 'championship',
          headline: `${championName} is the ${currentSeason.year} World Champion`,
          summary: `The ${currentSeason.year} season is complete. ${championName} takes the title with ${champion.pts} points and will carry #1 in ${nextYear}.`,
          importance: 5,
          driverIds: [Number(champion.driver_id)]
        });
      }
    } catch (e) {
      console.error('[news]', e.message);
    }
    let developmentReport = [];
    try {
      developmentReport = applyTeamDevelopment(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[development]', e.message);
    }
    try {
      seedSponsors(db);
    } catch (e) {
      console.error('[sponsors-seed]', e.message);
    }
    try {
      applySponsorRevenue(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[sponsor-rev]', e.message);
    }
    try {
      applyInjuriesAndRecovery(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[injuries]', e.message);
    }
    try {
      detectFarewellTours(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[farewell]', e.message);
    }
    try {
      generateEsportsNews(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[esports]', e.message);
    }
    try {
      applyRegulationReset(db, nextYear);
    } catch (e) {
      console.error('[regulations]', e.message);
    }
    try {
      seedTeamStaff(db);
    } catch (e) {
      console.error('[staff]', e.message);
    }
    try {
      generateOffseasonStorylines(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[offseason]', e.message);
    }
    try {
      persistDynasties(db);
    } catch (e) {
      console.error('[dynasty]', e.message);
    }
    try {
      detectUnderdogs(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[underdog]', e.message);
    }
    generateSeasonArc(db, Number(currentSeason.year)).catch(e => console.error('[arc]', e.message));
    try {
      runSillySeasonScouting(db, nextYear, {
        tick: 'advance'
      });
    } catch (e) {
      console.error('[scouting]', e.message);
    }
    try {
      resolveBackgroundThreads(db);
    } catch (e) {
      console.error('[bg-resolve]', e.message);
    }
    try {
      for (const r of db.prepare(`SELECT rw.id FROM race_weekends rw WHERE rw.season_id=?
        AND EXISTS(SELECT 1 FROM session_results sr WHERE sr.race_weekend_id=rw.id AND sr.session_type='race')
        ORDER BY rw.round_number DESC LIMIT 3`).all(Number(currentSeason.id))) generateTeamSocial(db, r.id);
    } catch (e) {
      console.error('[team-social]', e.message);
    }
    try {
      generateTeamSeasonNews(db, Number(currentSeason.year));
    } catch (e) {
      console.error('[team-news]', e.message);
    }
    try {
      refreshAllTeamStories(db);
    } catch (e) {
      console.error('[team-story]', e.message);
    }
    generateTeamEpithets(db, Number(currentSeason.year)).catch(e => console.error('[epithets]', e.message));
    try {
      db.prepare(`UPDATE driver_contracts SET status = 'expired' WHERE status = 'active' AND end_season <= ?`).run(Number(currentSeason.year));
      const confIns = db.prepare(`
        INSERT OR IGNORE INTO driver_confidence (driver_id, season, confidence, updated_at)
        VALUES (?,?,?,datetime('now'))`);
      for (const d of db.prepare('SELECT driver_id FROM driver_team_history WHERE season = ?').all(nextYear)) {
        const prev = db.prepare('SELECT confidence FROM driver_confidence WHERE driver_id = ? AND season = ?').get(Number(d.driver_id), Number(currentSeason.year));
        const start = prev ? 50 + (Number(prev.confidence) - 50) * 0.6 : 50;
        confIns.run(Number(d.driver_id), nextYear, Math.round(start * 10) / 10);
      }
    } catch (e) {
      console.error('[contracts]', e.message);
    }
    res.json({
      ok: true,
      locked_year: currentSeason.year,
      current_year: nextYear,
      season_id: nextSeason.id,
      champion: champion ? {
        name: championName,
        number: championNumber,
        points: champion.pts
      } : null,
      development: developmentReport,
      evolution
    });
  });
  router.post('/api/seasons/:year/activate', (req, res) => {
    const year = parseInt(req.params.year, 10);
    if (!year || year < 2000 || year > 2100) {
      return res.status(400).json({
        error: 'Invalid year'
      });
    }
    const season = get('SELECT id, year, locked FROM seasons WHERE year = ?', year);
    if (!season) return res.status(404).json({
      error: `Season ${year} not found`
    });
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE seasons SET is_current = 0').run();
      db.prepare('UPDATE seasons SET is_current = 1, locked = 0 WHERE id = ?').run(Number(season.id));
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    rebuildPrecomputed(db);
    res.json({
      ok: true,
      current_year: year
    });
  });
  router.get('/api/season/:year/progression', (req, res) => {
    const year = parseInt(req.params.year, 10);
    const season = get('SELECT id FROM seasons WHERE year = ?', year);
    if (!season) return res.status(404).json({
      error: 'Season not found'
    });
    const weekends = all(`
      SELECT id, round_number, race_name
      FROM race_weekends
      WHERE season_id = ?
      ORDER BY round_number
    `, season.id);
    const driverRows = all(`
      SELECT d.id, d.name, t.name AS team, t.color_primary AS team_color
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      JOIN teams t ON t.id = dth.team_id
      WHERE dth.season = ?
      ORDER BY d.name
    `, year);
    const cumPoints = {};
    const cumWins = {};
    for (const d of driverRows) {
      cumPoints[d.id] = 0;
      cumWins[d.id] = 0;
    }
    const progression = [];
    for (const w of weekends) {
      const roundResults = all(`
        SELECT driver_id, points, finishing_position, grid_position, dnf
        FROM session_results
        WHERE race_weekend_id = ? AND session_type = 'race'
      `, w.id);
      const posMap = {},
        gridMap = {},
        dnfMap = {};
      for (const r of roundResults) {
        if (cumPoints[r.driver_id] !== undefined) {
          cumPoints[r.driver_id] += r.points || 0;
          if (r.finishing_position === 1 && !r.dnf) cumWins[r.driver_id]++;
        }
        posMap[r.driver_id] = r.dnf || r.finishing_position == null ? null : r.finishing_position;
        gridMap[r.driver_id] = r.grid_position ?? null;
        dnfMap[r.driver_id] = !!r.dnf;
      }
      const roundObj = {
        round: w.round_number,
        race_name: w.race_name,
        has_results: roundResults.length > 0
      };
      for (const d of driverRows) {
        roundObj[d.id] = cumPoints[d.id];
        roundObj[`pos_${d.id}`] = posMap[d.id] !== undefined ? posMap[d.id] : null;
        roundObj[`grid_${d.id}`] = gridMap[d.id] !== undefined ? gridMap[d.id] : null;
        roundObj[`dnf_${d.id}`] = dnfMap[d.id] === true;
        roundObj[`wins_${d.id}`] = cumWins[d.id];
      }
      progression.push(roundObj);
    }
    res.json({
      drivers: driverRows,
      progression
    });
  });
  return router;
}
