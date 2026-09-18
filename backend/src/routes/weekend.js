import { Router } from 'express';
import { qualifyingRows } from '../experience.js';
import { rebuildPrecomputed, buildProfiles, buildTeamMomentum, buildAllTrackHistories, circuitType, simulateRace, persistRaceResults, makeSeed, seededRand, gauss, CIRCUIT_SIGMA, CIRCUIT_DNF, parseDirectorOpts, applyUnderdogVictory } from './extrapolation.js';
import { loadUniverseContext, attrQualiAdj, attrSigmaMult, rollWeather, rollSafetyCars, tyreStrategyNotes, updateConfidenceAfterRace, TYRE_SETS } from '../universe/simLayers.js';
import { scanHighlights } from './entry.js';
import { generateAndSaveNarrative, anyProviderConfigured } from './narrative.js';
import { generateNewsForWeekend } from '../universe/news.js';
import { updatePerceptionAfterRace } from '../universe/perception.js';
import { updateDriverProfilesAfterRace, updateTeamProfilesAfterRace } from '../universe/autoProfile.js';
const parseJson = (s, fb = null) => {
  try {
    return s ? JSON.parse(s) : fb;
  } catch {
    return fb;
  }
};
function oneRemaining(db, seasonId, round) {
  return db.prepare('SELECT COALESCE(SUM(25+8*is_sprint_weekend),0) points FROM race_weekends WHERE season_id=? AND round_number>?').get(seasonId, round).points;
}
export function weekendRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function loadWeekend(wid) {
    return get(`
      SELECT rw.*, s.year AS season_year, s.locked AS season_locked,
             t.name AS track_name, t.circuit_name, t.city, t.country, t.circuit_length_km,
             (SELECT COUNT(*) FROM race_weekends WHERE season_id = rw.season_id) AS total_rounds
      FROM race_weekends rw
      JOIN seasons s ON s.id = rw.season_id
      JOIN tracks t ON t.id = rw.track_id
      WHERE rw.id = ?
    `, wid);
  }
  const qualiRows = wid => qualifyingRows(db, wid);
  const raceExists = wid => !!get(`SELECT 1 FROM session_results WHERE race_weekend_id = ? AND session_type = 'race' LIMIT 1`, wid);
  router.get('/api/weekend/:id/hub', (req, res) => {
    const wid = parseInt(req.params.id, 10);
    const weekend = loadWeekend(wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    const quali = qualiRows(wid);
    const hasRace = raceExists(wid);
    res.json({
      weekend: {
        id: weekend.id,
        race_name: weekend.race_name,
        round_number: weekend.round_number,
        race_date: weekend.race_date,
        season_year: weekend.season_year,
        season_locked: !!weekend.season_locked,
        total_rounds: weekend.total_rounds,
        is_sprint_weekend: !!weekend.is_sprint_weekend,
        is_extrapolated: !!weekend.is_extrapolated,
        result_origin: weekend.result_origin,
        track: {
          name: weekend.track_name,
          circuit: weekend.circuit_name,
          city: weekend.city,
          country: weekend.country,
          length_km: weekend.circuit_length_km
        },
        weather: weekend.weather,
        safety_cars: weekend.safety_cars,
        sim_details: parseJson(weekend.sim_details),
        has_narrative: !!weekend.narrative,
        race_notes: weekend.race_notes
      },
      qualifying: {
        exists: quali.length > 0,
        results: quali,
        analysis: quali.length ? qualiAnalysis(db, wid, weekend, quali) : null
      },
      race: {
        exists: hasRace,
        can_run: quali.length > 0 && !hasRace && !weekend.season_locked
      },
      stage: hasRace ? 'post' : quali.length ? 'race' : 'preview'
    });
  });
  router.get('/api/weekend/:id/preview', (req, res) => {
    const wid = parseInt(req.params.id, 10);
    const weekend = loadWeekend(wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    const year = Number(weekend.season_year);
    const seasonId = Number(weekend.season_id);
    const standings = all(`
      SELECT d.id, d.name, t.name AS team, t.color_primary AS team_color,
             COALESCE(SUM(sr.points), 0) AS pts,
             COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race') AS wins
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      JOIN teams t ON t.id = dth.team_id
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
        AND sr.session_type IN ('race','sprint')
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ? AND round_number < ?)
      WHERE dth.season = ?
      GROUP BY d.id ORDER BY pts DESC
    `, seasonId, weekend.round_number, year);
    const roundsLeft = Number(weekend.total_rounds) - Number(weekend.round_number) + 1;
    const maxRemaining = roundsLeft * 33;
    const leader = standings[0];
    const championshipContext = {
      round: weekend.round_number,
      total_rounds: weekend.total_rounds,
      standings_top: standings.slice(0, 8).map((s, i) => ({
        position: i + 1,
        ...s,
        gap: leader ? Number(leader.pts) - Number(s.pts) : 0,
        mathematically_alive: leader ? Number(leader.pts) - Number(s.pts) <= maxRemaining : true
      })),
      max_points_remaining: maxRemaining
    };
    const form = {};
    for (const s of standings) {
      const recent = all(`
        SELECT sr.finishing_position AS p, sr.dnf
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons se ON se.id = rw.season_id
        WHERE sr.driver_id = ? AND sr.session_type = 'race'
          AND (se.year < ? OR (se.year = ? AND rw.round_number < ?))
        ORDER BY se.year DESC, rw.round_number DESC LIMIT 3
      `, s.id, year, year, weekend.round_number);
      form[s.id] = recent.map(r => r.dnf ? 'DNF' : `P${r.p}`);
    }
    const teamForm = all(`
      SELECT t.name AS team, t.color_primary AS team_color,
        AVG(sr.finishing_position) FILTER (WHERE rw.round_number >= ? - 3 AND rw.round_number < ?) AS recent_avg,
        AVG(sr.finishing_position) FILTER (WHERE rw.round_number < ?) AS season_avg
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = ?
      JOIN teams t ON t.id = dth.team_id
      WHERE rw.season_id = ? AND sr.session_type = 'race' AND sr.classified = 1
      GROUP BY t.id ORDER BY recent_avg
    `, weekend.round_number, weekend.round_number, weekend.round_number, year, seasonId);
    const circType = circuitType(weekend.track_name, weekend.country);
    const trackCharacteristics = {
      circuit_type: circType,
      variance: CIRCUIT_SIGMA[circType],
      dnf_risk: CIRCUIT_DNF[circType],
      compounds: TYRE_SETS[circType]?.compounds,
      deg_level: TYRE_SETS[circType]?.deg >= 1 ? 'high' : TYRE_SETS[circType]?.deg >= 0.8 ? 'medium' : 'low',
      safety_car_probability: {
        street: 0.55,
        mixed: 0.32,
        power: 0.28,
        tech: 0.30
      }[circType] ?? 0.32,
      wet_probability: 0.18,
      past_winners: all(`
        SELECT d.name, s.year FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        JOIN drivers d ON d.id = sr.driver_id
        WHERE rw.track_id = ? AND sr.finishing_position = 1 AND sr.session_type = 'race' AND rw.id != ?
        ORDER BY s.year DESC LIMIT 5
      `, weekend.track_id, wid)
    };
    const uni = loadUniverseContext(db, year);
    const teamMomentum = buildTeamMomentum(db, seasonId, year);
    const profiles = buildProfiles(db, seasonId, year, teamMomentum, uni);
    const histories = buildAllTrackHistories(db, [Number(weekend.track_id)], year);
    const trackBonus = histories[Number(weekend.track_id)] ?? {};
    const rated = profiles.map(p => {
      const circuitAdj = trackBonus[p.id] != null ? (trackBonus[p.id] - p.baseExpectedPos) * 0.25 : 0;
      return {
        ...p,
        predicted: p.baseExpectedPos + circuitAdj,
        circuitAdj
      };
    }).sort((a, b) => a.predicted - b.predicted);
    const contenders = rated.slice(0, 5).map((p, i) => ({
      rank: i + 1,
      driver_id: p.id,
      name: p.name,
      team: p.team,
      predicted_position: Math.round(p.predicted * 10) / 10,
      track_boost: Math.round(-p.circuitAdj * 10) / 10
    }));
    const darkHorses = rated.slice(6).filter(p => p.circuitAdj < -0.8 || p.trajectory > 0.12).slice(0, 3).map(p => ({
      driver_id: p.id,
      name: p.name,
      team: p.team,
      reason: p.circuitAdj < -0.8 ? 'strong record at this circuit' : 'in-season form surging'
    }));
    res.json({
      weekend: {
        id: wid,
        race_name: weekend.race_name,
        round_number: weekend.round_number
      },
      championship: championshipContext,
      driver_form: form,
      team_form: teamForm.map(t => ({
        ...t,
        trend: t.recent_avg != null && t.season_avg != null ? t.season_avg - t.recent_avg > 0.5 ? 'rising' : t.recent_avg - t.season_avg > 0.5 ? 'falling' : 'steady' : 'steady'
      })),
      track: trackCharacteristics,
      predictions: {
        contenders,
        dark_horses: darkHorses
      }
    });
  });
  function qualiAnalysis(db, wid, weekend, quali) {
    const year = Number(weekend.season_year);
    const uni = loadUniverseContext(db, year);
    const teamMomentum = buildTeamMomentum(db, Number(weekend.season_id), year);
    const profiles = buildProfiles(db, Number(weekend.season_id), year, teamMomentum, uni);
    const expected = Object.fromEntries(profiles.map(p => [p.id, p.baseExpectedPos]));
    const surprises = [],
      strugglers = [];
    for (const q of quali) {
      const exp = expected[q.driver_id];
      if (exp == null) continue;
      const delta = exp - q.position;
      if (delta >= 3.5) surprises.push({
        driver: q.driver,
        position: q.position,
        expected: Math.round(exp),
        delta: Math.round(delta * 10) / 10
      });
      if (delta <= -3.5) strugglers.push({
        driver: q.driver,
        position: q.position,
        expected: Math.round(exp),
        delta: Math.round(delta * 10) / 10
      });
    }
    const pole = quali[0];
    const simDetails = parseJson(weekend.sim_details);
    return {
      pole: pole ? {
        driver: pole.driver,
        team: pole.team
      } : null,
      conditions: simDetails?.quali_weather ?? 'dry',
      surprises: surprises.slice(0, 3),
      strugglers: strugglers.slice(0, 3),
      front_row: quali.slice(0, 2).map(q => q.driver)
    };
  }
  router.post('/api/weekend/:id/qualifying/simulate', (req, res) => {
    const wid = parseInt(req.params.id, 10);
    const weekend = loadWeekend(wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    if (weekend.season_locked) return res.status(403).json({
      error: 'Season is locked'
    });
    if (raceExists(wid) && !weekend.is_extrapolated) {
      return res.status(400).json({
        error: 'Race already has real results — qualifying is settled'
      });
    }
    const year = Number(weekend.season_year);
    const seasonId = Number(weekend.season_id);
    const opts = parseDirectorOpts(req.body?.options ?? {});
    const uni = loadUniverseContext(db, year);
    const teamMomentum = buildTeamMomentum(db, seasonId, year);
    const profiles = buildProfiles(db, seasonId, year, teamMomentum, uni);
    if (!profiles.length) return res.status(400).json({
      error: 'No driver profiles built'
    });
    const seed = makeSeed(year, Number(weekend.round_number));
    const rand = seededRand(seed);
    const weather = rollWeather(rand, {
      forceWet: opts.wet_race,
      weatherChaos: opts.weather_chaos
    });
    const qualiWet = weather.quali === 'wet' ? 1 : 0;
    const circType = circuitType(weekend.track_name, weekend.country);
    const sigma = Math.max((CIRCUIT_SIGMA[circType] ?? 1.7) * 1.5, 3.0) * (qualiWet ? 1.25 : 1);
    const teamDay = {};
    for (const p of profiles) if (!(p.team in teamDay)) teamDay[p.team] = gauss(rand, 0, 0.7);
    const order = profiles.map(p => ({
      id: p.id,
      roll: opts.force_pole_id && p.id === Number(opts.force_pole_id) ? -9999 : p.baseExpectedPos + teamDay[p.team] * 0.5 + attrQualiAdj(uni, p.id, {
        wet: !!qualiWet
      }) + gauss(rand, 0, sigma * attrSigmaMult(uni, p.id))
    })).sort((a, b) => a.roll - b.roll);
    db.exec('BEGIN');
    try {
      run(`DELETE FROM session_results WHERE race_weekend_id = ? AND session_type = 'qualifying'`, wid);
      const ins = db.prepare(`
        INSERT INTO session_results
          (race_weekend_id, driver_id, session_type, qualifying_position, grid_position,
           finishing_position, classified, points, dnf, fastest_lap, podium)
        VALUES (?,?,'qualifying',?,?,?,1,0,0,0,0)
      `);
      order.forEach((d, i) => ins.run(wid, d.id, i + 1, i + 1, i + 1));
      const existing = parseJson(weekend.sim_details) ?? {};
      run('UPDATE race_weekends SET weather = ?, sim_details = ? WHERE id = ?', weather.race, JSON.stringify({
        ...existing,
        quali_weather: weather.quali,
        circuit_type: circType,
        race_weather_planned: weather.race,
        wet_factor: weather.wetFactor
      }), wid);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    const quali = qualiRows(wid);
    res.json({
      ok: true,
      conditions: weather.quali,
      race_forecast: weather.race,
      results: quali,
      analysis: qualiAnalysis(db, wid, loadWeekend(wid), quali)
    });
  });
  router.post('/api/weekend/:id/qualifying/manual', (req, res) => {
    const wid = parseInt(req.params.id, 10);
    const weekend = loadWeekend(wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    if (weekend.season_locked) return res.status(403).json({
      error: 'Season is locked'
    });
    const results = req.body?.results;
    if (!Array.isArray(results) || !results.length) {
      return res.status(400).json({
        error: 'results[] with { driver_id, position } required'
      });
    }
    db.exec('BEGIN');
    try {
      run(`DELETE FROM session_results WHERE race_weekend_id = ? AND session_type = 'qualifying'`, wid);
      const ins = db.prepare(`
        INSERT INTO session_results
          (race_weekend_id, driver_id, session_type, qualifying_position, grid_position,
           finishing_position, classified, points, dnf, fastest_lap, podium)
        VALUES (?,?,'qualifying',?,?,?,1,0,0,0,0)
      `);
      for (const r of results) {
        if (!r.driver_id || !r.position) continue;
        ins.run(wid, Number(r.driver_id), Number(r.position), Number(r.position), Number(r.position));
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    const quali = qualiRows(wid);
    res.json({
      ok: true,
      results: quali,
      analysis: qualiAnalysis(db, wid, weekend, quali)
    });
  });
  router.post('/api/weekend/:id/race/simulate', (req, res) => {
    const wid = parseInt(req.params.id, 10);
    const weekend = loadWeekend(wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    if (weekend.season_locked) return res.status(403).json({
      error: 'Season is locked'
    });
    const quali = qualiRows(wid);
    if (!quali.length) {
      return res.status(400).json({
        error: 'Qualifying has not run yet — complete qualifying first'
      });
    }
    const hasReal = raceExists(wid) && !weekend.is_extrapolated;
    if (hasReal) return res.status(400).json({
      error: 'Race already has real entered results'
    });
    const year = Number(weekend.season_year);
    const seasonId = Number(weekend.season_id);
    const opts = parseDirectorOpts(req.body?.options ?? {});
    const uni = loadUniverseContext(db, year);
    const teamMomentum = buildTeamMomentum(db, seasonId, year);
    const profiles = buildProfiles(db, seasonId, year, teamMomentum, uni);
    if (!profiles.length) return res.status(400).json({
      error: 'No driver profiles built'
    });
    applyUnderdogVictory(opts, profiles);
    const allRounds = all(`SELECT round_number FROM race_weekends WHERE season_id = ? ORDER BY round_number`, seasonId).map(r => r.round_number);
    const totalRounds = Math.max(...allRounds, Number(weekend.round_number));
    const histories = buildAllTrackHistories(db, [Number(weekend.track_id)], year);
    const trackBonus = histories[Number(weekend.track_id)] ?? {};
    const circType = circuitType(weekend.track_name, weekend.country);
    const seed = makeSeed(year, Number(weekend.round_number));
    const rand = seededRand(seed);
    const simDetails = parseJson(weekend.sim_details) ?? {};
    let weather;
    if (opts.wet_race) weather = {
      race: 'wet',
      wetFactor: 1
    };else if (opts.weather_chaos) weather = {
      race: 'mixed',
      wetFactor: 0.65
    };else if (weekend.weather) weather = {
      race: weekend.weather,
      wetFactor: simDetails.wet_factor ?? (weekend.weather === 'wet' ? 1 : weekend.weather === 'mixed' ? 0.65 : 0)
    };else weather = rollWeather(rand);
    const safetyCars = rollSafetyCars(rand, circType, weather.wetFactor ?? 0, opts.chaos || opts.legendary_race);
    const lateSeason = Number(weekend.round_number) > totalRounds * 0.7;
    const fixedGrid = Object.fromEntries(quali.map(q => [q.driver_id, q.position]));
    const raceCtx = {
      wet: weather.race !== 'dry',
      wetFactor: weather.wetFactor ?? 0,
      form: {},
      uni,
      lateSeason,
      safetyCars,
      fixedGrid
    };
    const raceResults = simulateRace(profiles, Number(weekend.round_number), totalRounds, Number(weekend.round_number), rand, false, circType, trackBonus, opts, raceCtx);
    const sprintResults = weekend.is_sprint_weekend ? simulateRace(profiles, Number(weekend.round_number), totalRounds, Number(weekend.round_number), seededRand(seed + 5000), true, circType, trackBonus, opts, raceCtx) : null;
    const strategyNotes = tyreStrategyNotes(rand, raceResults, profiles, uni, circType, weather.race);
    db.exec('BEGIN');
    try {
      run(`DELETE FROM session_results WHERE race_weekend_id = ? AND session_type IN ('race','sprint')`, wid);
      persistRaceResults(db, wid, raceResults, sprintResults);
      run('UPDATE race_weekends SET weather = ?, safety_cars = ?, sim_details = ? WHERE id = ?', weather.race, safetyCars, JSON.stringify({
        ...simDetails,
        compounds: TYRE_SETS[circType]?.compounds ?? null,
        strategy_notes: strategyNotes,
        circuit_type: circType
      }), wid);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    rebuildPrecomputed(db);
    try {
      updateConfidenceAfterRace(db, year, raceResults, year);
    } catch (e) {
      console.error('[confidence]', e.message);
    }
    try {
      scanHighlights(db, wid, 'race', raceResults, year, null);
    } catch (e) {
      console.error('[highlights]', e.message);
    }
    try {
      updatePerceptionAfterRace(db, wid);
    } catch (e) {
      console.error('[perception]', e.message);
    }
    try {
      generateNewsForWeekend(db, wid);
    } catch (e) {
      console.error('[news]', e.message);
    }
    if (anyProviderConfigured()) {
      generateAndSaveNarrative(db, wid).catch(e => console.error('[narrative]', e.message));
      updateDriverProfilesAfterRace(db, wid).catch(e => console.error('[auto-profile:drivers]', e.message));
      updateTeamProfilesAfterRace(db, wid).catch(e => console.error('[auto-profile:teams]', e.message));
    }
    const winner = raceResults.find(r => r.finishing_position === 1);
    res.json({
      ok: true,
      winner: winner ? get('SELECT name FROM drivers WHERE id = ?', winner.driver_id)?.name : null,
      weather: weather.race,
      safety_cars: safetyCars
    });
  });
  router.get('/api/weekend/:id/post', (req, res) => {
    const wid = parseInt(req.params.id, 10);
    const weekend = loadWeekend(wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    if (!raceExists(wid)) return res.status(400).json({
      error: 'No race results yet'
    });
    const year = Number(weekend.season_year);
    const seasonId = Number(weekend.season_id);
    const round = Number(weekend.round_number);
    const results = all(`
      SELECT sr.finishing_position, sr.grid_position, sr.points, sr.dnf, sr.dnf_reason,
             sr.fastest_lap, sr.driver_of_day, sr.grand_slam,
             d.id AS driver_id, d.name AS driver, t.name AS team, t.color_primary AS team_color
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      LEFT JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?
      LEFT JOIN teams t ON t.id = dth.team_id
      WHERE sr.race_weekend_id = ? AND sr.session_type = 'race'
      ORDER BY CASE WHEN sr.finishing_position IS NULL THEN 9999 ELSE sr.finishing_position END
    `, year, wid);
    const standingsAt = through => all(`
      SELECT d.id, d.name, t.name AS team, t.color_primary AS team_color, COALESCE(SUM(sr.points),0) AS pts
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      JOIN teams t ON t.id = dth.team_id
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
        AND sr.session_type IN ('race','sprint')
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ? AND round_number <= ?)
      WHERE dth.season = ?
      GROUP BY d.id ORDER BY pts DESC
    `, seasonId, through, year);
    const before = standingsAt(round - 1);
    const after = standingsAt(round);
    const beforePos = Object.fromEntries(before.map((s, i) => [s.id, i + 1]));
    const standingsUpdate = after.map((s, i) => ({
      position: i + 1,
      ...s,
      moved: beforePos[s.id] != null ? beforePos[s.id] - (i + 1) : 0,
      gap: Number(after[0].pts) - Number(s.pts)
    }));
    const roundsLeft = Number(weekend.total_rounds) - round;
    const maxRemaining = oneRemaining(db, seasonId, round);
    const leader = standingsUpdate[0];
    const implications = {
      leader: leader?.name,
      leader_pts: leader?.pts,
      rounds_left: roundsLeft,
      max_points_remaining: maxRemaining,
      title_alive: standingsUpdate.filter(s => s.gap <= maxRemaining).length,
      clinched: roundsLeft >= 0 && standingsUpdate.length > 1 && Number(standingsUpdate[1].gap) > maxRemaining
    };
    const ratings = results.map(r => {
      let score;
      if (r.dnf) score = 3.0;else {
        score = 8.2 - (r.finishing_position - 1) * 0.28;
        const gained = (r.grid_position ?? r.finishing_position) - r.finishing_position;
        score += Math.max(-1.5, Math.min(2.2, gained * 0.14));
        if (r.finishing_position === 1) score += 0.8;
        if (r.fastest_lap) score += 0.3;
        if (r.driver_of_day) score += 0.4;
        if (r.grand_slam) score = 10;
      }
      return {
        driver_id: r.driver_id,
        driver: r.driver,
        team: r.team,
        team_color: r.team_color,
        finish: r.dnf ? 'DNF' : `P${r.finishing_position}`,
        rating: Math.max(1, Math.min(10, Math.round(score * 10) / 10))
      };
    }).sort((a, b) => b.rating - a.rating);
    const records = all(`
      SELECT category, headline, detail FROM race_highlights
      WHERE race_weekend_id = ? AND category IN
        ('milestone_win','milestone_podium','grand_slam','back_of_grid_win','max_points','hat_trick','pole','win_streak','championship_lead')
      ORDER BY id
    `, wid);
    const highlights = all('SELECT category, headline, detail FROM race_highlights WHERE race_weekend_id = ? ORDER BY id', wid);
    res.json({
      weekend: {
        id: wid,
        race_name: weekend.race_name,
        round_number: round,
        weather: weekend.weather,
        safety_cars: weekend.safety_cars,
        sim_details: parseJson(weekend.sim_details)
      },
      results,
      standings_update: standingsUpdate.slice(0, 12),
      constructor_standings: all(`
        SELECT t.name, t.color_primary AS team_color, COALESCE(SUM(sr.points),0) AS pts
        FROM driver_team_history dth
        JOIN teams t ON t.id = dth.team_id
        LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
          AND sr.session_type IN ('race','sprint')
          AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ? AND round_number <= ?)
        WHERE dth.season = ?
        GROUP BY t.id ORDER BY pts DESC
      `, seasonId, round, year),
      implications,
      ratings,
      records,
      highlights,
      narrative: weekend.narrative ?? null
    });
  });
  return router;
}
