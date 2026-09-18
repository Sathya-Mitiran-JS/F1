import { refreshRacecraftHighlights } from '../universe/racecraft-highlights.js';
import { Router } from 'express';
import { saveTiming } from './experience.js';
import { rebuildPrecomputed } from './extrapolation.js';
import { generateAndSaveNarrative } from './narrative.js';
import { anyProviderConfigured } from '../ai/provider.js';
import { generateNewsForWeekend } from '../universe/news.js';
import { updatePerceptionAfterRace } from '../universe/perception.js';
import { applyManualRelEvents, getManualRelEvents } from '../universe/relationships.js';
import { updateDriverProfilesAfterRace, updateTeamProfilesAfterRace } from '../universe/autoProfile.js';
const WEATHER_OPTIONS = new Set(['dry', 'light_rain', 'heavy_rain', 'changing', 'extreme', 'wet', 'mixed']);
const F1_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
function calcPoints(finishingPosition, fastestLap, dnf) {
  if (dnf || finishingPosition == null) return 0;
  let pts = F1_POINTS[finishingPosition - 1] ?? 0;
  return pts;
}
export function entryRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  router.get('/api/entry/seasons', (_req, res) => {
    res.json(all('SELECT id, year, locked, is_current FROM seasons ORDER BY year DESC'));
  });
  router.get('/api/entry/tracks', (_req, res) => {
    res.json(all('SELECT * FROM tracks ORDER BY name'));
  });
  router.get('/api/entry/weekend/:year', (req, res) => {
    const year = parseInt(req.params.year, 10);
    const season = get('SELECT id FROM seasons WHERE year = ?', year);
    if (!season) return res.status(404).json({
      error: `Season ${year} not found`
    });
    const weekends = all(`
      SELECT rw.*, t.name AS track_name, t.city, t.country
      FROM race_weekends rw
      JOIN tracks t ON t.id = rw.track_id
      WHERE rw.season_id = ?
      ORDER BY rw.round_number
    `, season.id);
    res.json(weekends);
  });
  router.post('/api/entry/weekend', (req, res) => {
    const {
      season_year,
      track_id,
      round_number,
      race_name,
      race_date,
      is_sprint_weekend
    } = req.body;
    if (!season_year || !track_id || !round_number) {
      return res.status(400).json({
        error: 'season_year, track_id and round_number are required'
      });
    }
    let season = get('SELECT id FROM seasons WHERE year = ?', season_year);
    if (!season) {
      const r = run('INSERT INTO seasons (year) VALUES (?)', season_year);
      season = {
        id: Number(r.lastInsertRowid)
      };
    }
    let weekend = get('SELECT * FROM race_weekends WHERE season_id = ? AND round_number = ?', season.id, round_number);
    if (!weekend) {
      const r = run(`
        INSERT INTO race_weekends (season_id, track_id, round_number, race_name, race_date, is_sprint_weekend)
        VALUES (?, ?, ?, ?, ?, ?)
      `, season.id, track_id, round_number, race_name ?? null, race_date ?? null, is_sprint_weekend ? 1 : 0);
      weekend = get('SELECT * FROM race_weekends WHERE id = ?', Number(r.lastInsertRowid));
    }
    res.json(weekend);
  });
  router.post('/api/entry/highlights/:weekendId', async (req, res) => {
    const wid = parseInt(req.params.weekendId, 10);
    const weekend = get(`
      SELECT rw.id, rw.season_id, rw.race_notes, s.year, s.locked
      FROM race_weekends rw JOIN seasons s ON s.id = rw.season_id WHERE rw.id = ?
    `, wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    const results = all(`
      SELECT driver_id, qualifying_position, grid_position, finishing_position,
             dnf, dnf_reason, fastest_lap, driver_of_day, all_laps_led, grand_slam
      FROM session_results WHERE race_weekend_id = ? AND session_type = 'race'
    `, wid);
    if (!results.length) return res.status(400).json({
      error: 'No results to scan'
    });
    scanHighlights(db, wid, 'race', results, weekend.year, weekend.race_notes);
    if (anyProviderConfigured()) {
      generateAndSaveNarrative(db, wid).catch(e => console.error('[narrative]', e.message));
    }
    res.json({
      ok: true,
      race_weekend_id: wid
    });
  });
  router.get('/api/entry/weekend-by-id/:id', (req, res) => {
    const wid = parseInt(req.params.id, 10);
    const weekend = get(`
      SELECT rw.*, s.year AS season_year, t.name AS track_name, t.city, t.country
      FROM race_weekends rw
      JOIN seasons s ON s.id = rw.season_id
      JOIN tracks t ON t.id = rw.track_id
      WHERE rw.id = ?
    `, wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    res.json(weekend);
  });
  router.get('/api/entry/relationship-events/:weekendId', (req, res) => {
    const wid = parseInt(req.params.weekendId, 10);
    res.json(getManualRelEvents(db, wid));
  });
  router.get('/api/entry/results/:weekendId', (req, res) => {
    const wid = parseInt(req.params.weekendId, 10);
    const weekend = get('SELECT id FROM race_weekends WHERE id = ?', wid);
    if (!weekend) return res.status(404).json({
      error: 'Race weekend not found'
    });
    const results = all(`
      SELECT
        sr.*,
        d.name AS driver_name,
        d.number AS driver_number
      FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.race_weekend_id = ? AND sr.session_type != 'qualifying'
      ORDER BY sr.session_type, sr.finishing_position
    `, wid);
    res.json(results);
  });
  router.post('/api/entry/results', async (req, res) => {
    const {
      weekend_id,
      session_type,
      results,
      race_notes,
      weather,
      relationship_event,
      relationship_events
    } = req.body;
    if (!weekend_id || !session_type || !Array.isArray(results)) {
      return res.status(400).json({
        error: 'weekend_id, session_type and results[] are required'
      });
    }
    if (!['race', 'sprint'].includes(session_type)) {
      return res.status(400).json({
        error: 'session_type must be "race" or "sprint"'
      });
    }
    try {
      const weekend = get(`
      SELECT rw.id, rw.season_id, s.year, s.locked
      FROM race_weekends rw
      JOIN seasons s ON s.id = rw.season_id
      WHERE rw.id = ?
    `, weekend_id);
      if (!weekend) return res.status(404).json({
        error: 'Race weekend not found'
      });
      if (weekend.locked) {
        return res.status(403).json({
          error: `Season ${weekend.year} is locked and cannot be edited`
        });
      }
      const existingResults = all(`
      SELECT driver_id, qualifying_position, grid_position, finishing_position,
             dnf, dnf_reason, fastest_lap, driver_of_day, all_laps_led
      FROM session_results WHERE race_weekend_id = ? AND session_type = ?
      ORDER BY driver_id
    `, weekend_id, session_type);
      const existingNotes = get('SELECT race_notes FROM race_weekends WHERE id = ?', weekend_id)?.race_notes ?? null;
      db.exec('BEGIN IMMEDIATE');
      run('DELETE FROM session_results WHERE race_weekend_id = ? AND session_type = ?', weekend_id, session_type);
      const seenDrivers = new Set();
      const dedupedResults = [];
      for (let i = results.length - 1; i >= 0; i--) {
        const did = Number(results[i]?.driver_id);
        if (!did || seenDrivers.has(did)) continue;
        seenDrivers.add(did);
        dedupedResults.unshift(results[i]);
      }
      for (const entry of dedupedResults) {
        const {
          driver_id,
          qualifying_position,
          grid_position,
          finishing_position,
          dnf,
          dnf_reason,
          fastest_lap,
          driver_of_day,
          all_laps_led
        } = entry;
        const isDnf = dnf ? 1 : 0;
        const isFastestLap = fastest_lap ? 1 : 0;
        const isDriverOfDay = driver_of_day ? 1 : 0;
        const isAllLapsLed = all_laps_led ? 1 : 0;
        const finPos = finishing_position ?? null;
        const gridPos = grid_position ?? null;
        const isGrandSlam = gridPos === 1 && finPos === 1 && isFastestLap && isAllLapsLed ? 1 : 0;
        const points = session_type === 'sprint' ? isDnf ? 0 : Math.max(0, 9 - (finPos ?? 99)) : calcPoints(finPos, isFastestLap, isDnf);
        const podium = !isDnf && finPos !== null && finPos <= 3 ? 1 : 0;
        const classified = isDnf ? 0 : 1;
        run(`
        INSERT INTO session_results (
          race_weekend_id, driver_id, session_type,
          qualifying_position, grid_position, finishing_position,
          classified, points, dnf, dnf_reason,
          fastest_lap, driver_of_day, podium, all_laps_led, grand_slam
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, weekend_id, driver_id, session_type, qualifying_position ?? null, gridPos, finPos, classified, points, isDnf, dnf_reason ?? null, isFastestLap, isDriverOfDay, podium, isAllLapsLed, isGrandSlam);
      }
      if (race_notes !== undefined) {
        run('UPDATE race_weekends SET race_notes = ? WHERE id = ?', race_notes ?? null, weekend_id);
      }
      if (weather !== undefined && session_type === 'race') {
        const w = WEATHER_OPTIONS.has(weather) ? weather : 'dry';
        run('UPDATE race_weekends SET weather = ? WHERE id = ?', w, weekend_id);
      }
      if (session_type === 'race') {
        const events = Array.isArray(relationship_events) ? relationship_events : relationship_event?.driver_a_id ? [relationship_event] : [];
        if (relationship_events !== undefined || relationship_event !== undefined) {
          try {
            const roundNo = get('SELECT round_number FROM race_weekends WHERE id = ?', weekend_id)?.round_number;
            applyManualRelEvents(db, weekend_id, events, {
              season: weekend.year,
              round: roundNo
            });
          } catch (e) {
            console.error('[relationship-events]', e.message);
          }
        }
      }
      if (session_type === 'race') for (const r of dedupedResults) run("UPDATE session_results SET qualifying_position=?,grid_position=? WHERE race_weekend_id=? AND driver_id=? AND session_type='qualifying'", r.qualifying_position ?? null, r.grid_position ?? null, weekend_id, r.driver_id);
      saveTiming(db, Number(weekend_id), session_type, dedupedResults);
      run("UPDATE race_weekends SET result_origin='played',is_extrapolated=0 WHERE id=?", weekend_id);
      if (req.body.lap_count != null) run('UPDATE race_weekends SET entered_laps=? WHERE id=?', Number(req.body.lap_count), weekend_id);
      db.exec('COMMIT');
      rebuildPrecomputed(db);
      const incomingSorted = [...results].sort((a, b) => (a.driver_id ?? 0) - (b.driver_id ?? 0));
      const resultsChanged = existingResults.length !== incomingSorted.length || existingResults.some((ex, i) => {
        const inc = incomingSorted[i];
        if (!inc) return true;
        return Number(ex.driver_id) !== Number(inc.driver_id) || (ex.qualifying_position ?? null) !== (inc.qualifying_position ?? null) || (ex.grid_position ?? null) !== (inc.grid_position ?? null) || (ex.finishing_position ?? null) !== (inc.finishing_position ?? null) || !!ex.dnf !== !!inc.dnf || (ex.dnf_reason ?? null) !== (inc.dnf_reason ?? null) || !!ex.fastest_lap !== !!inc.fastest_lap || !!ex.driver_of_day !== !!inc.driver_of_day || !!ex.all_laps_led !== !!inc.all_laps_led;
      });
      const incomingNotes = race_notes !== undefined ? race_notes ?? null : existingNotes;
      const notesChanged = incomingNotes !== existingNotes;
      if (resultsChanged || notesChanged) {
        const enrichedResults = results.map(r => {
          const gp = r.grid_position ?? null;
          const fp = r.finishing_position ?? null;
          const isGS = gp === 1 && fp === 1 && r.fastest_lap && r.all_laps_led ? 1 : 0;
          return {
            ...r,
            grand_slam: isGS
          };
        });
        const notesText = incomingNotes;
        scanHighlights(db, weekend_id, session_type, enrichedResults, weekend.year, notesText);
        if (session_type === 'race') {
          try {
            updatePerceptionAfterRace(db, weekend_id);
          } catch (e) {
            console.error('[perception]', e.message);
          }
          try {
            generateNewsForWeekend(db, weekend_id);
          } catch (e) {
            console.error('[news]', e.message);
          }
        }
        if (anyProviderConfigured() && session_type === 'race') {
          generateAndSaveNarrative(db, weekend_id).catch(e => console.error('[narrative]', e.message));
          updateDriverProfilesAfterRace(db, weekend_id).catch(e => console.error('[auto-profile:drivers]', e.message));
          updateTeamProfilesAfterRace(db, weekend_id).catch(e => console.error('[auto-profile:teams]', e.message));
        }
      }
      res.json({
        ok: true,
        saved: dedupedResults.length
      });
    } catch (e) {
      try {
        db.exec('ROLLBACK');
      } catch {}
      console.error('[entry/save] failed:', e);
      if (!res.headersSent) res.status(500).json({
        error: `Failed to save results: ${e.message}`
      });
    }
  });
  return router;
}
export function scanHighlights(db, weekendId, sessionType, results, seasonYear, raceNotes) {
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  run('DELETE FROM race_highlights WHERE race_weekend_id = ?', weekendId);
  if (sessionType !== 'race') return;
  const weekend = get('SELECT race_name FROM race_weekends WHERE id = ?', weekendId);
  const raceName = weekend?.race_name ?? 'the race';
  const insert = (driverId, category, headline, detail, numericValue) => run(`INSERT INTO race_highlights (race_weekend_id, driver_id, category, headline, detail, numeric_value)
         VALUES (?, ?, ?, ?, ?, ?)`, weekendId, driverId ?? null, category, headline, detail ?? null, numericValue ?? null);
  const driverName = id => get('SELECT name FROM drivers WHERE id = ?', id)?.name ?? `Driver ${id}`;
  const pointsFor = driverId => get('SELECT points FROM session_results WHERE race_weekend_id = ? AND driver_id = ? AND session_type = ?', weekendId, driverId, sessionType)?.points ?? 0;
  const finishers = results.filter(r => !r.dnf && r.finishing_position != null).sort((a, b) => a.finishing_position - b.finishing_position);
  const dnfDrivers = results.filter(r => r.dnf);
  const winner = finishers[0];
  const p2driver = finishers[1];
  const p3driver = finishers[2];
  const flDriver = results.find(r => r.fastest_lap);
  const dotdDriver = results.find(r => r.driver_of_day);
  const seasonId = get('SELECT season_id FROM race_weekends WHERE id = ?', weekendId)?.season_id;
  if (winner) {
    const n = driverName(winner.driver_id);
    const csp = get('SELECT total_wins, total_race_starts FROM career_stats_precomputed WHERE driver_id = ?', winner.driver_id);
    const totalWins = csp?.total_wins ?? 0;
    const WIN_MILESTONES = new Set([1, 5, 10, 20, 25, 50, 75, 100]);
    const gridCtx = winner.grid_position && winner.grid_position > 1 ? ` from P${winner.grid_position} on the grid` : '';
    if (WIN_MILESTONES.has(totalWins)) {
      const label = totalWins === 1 ? 'maiden F1 victory' : `career win #${totalWins}`;
      insert(winner.driver_id, 'milestone_win', `${n} takes their ${label}!`, `Historic moment at ${raceName}${gridCtx}. Win number ${totalWins}.`, totalWins);
    } else {
      insert(winner.driver_id, 'race_win', `${n} wins the ${raceName}!`, `Takes the chequered flag${gridCtx} — ${pointsFor(winner.driver_id)} points scored.`, pointsFor(winner.driver_id));
    }
  }
  for (const [d, pos] of [[p2driver, 2], [p3driver, 3]]) {
    if (!d) continue;
    const n = driverName(d.driver_id);
    const csp = get('SELECT total_podiums FROM career_stats_precomputed WHERE driver_id = ?', d.driver_id);
    const total = csp?.total_podiums ?? 0;
    const POD_MILESTONES = new Set([1, 5, 10, 25, 50, 100, 150, 200]);
    if (POD_MILESTONES.has(total)) {
      const label = total === 1 ? 'maiden podium' : `podium #${total}`;
      insert(d.driver_id, 'milestone_podium', `${n} reaches ${label}!`, `P${pos} at ${raceName} — career podium number ${total}.`, total);
    } else {
      insert(d.driver_id, 'podium_result', `${n} finishes P${pos} at ${raceName}`, `${pointsFor(d.driver_id)} pts · ${total} career podiums total.`, pointsFor(d.driver_id));
    }
  }
  const poleDriver = results.find(r => r.qualifying_position === 1);
  if (poleDriver) {
    const n = driverName(poleDriver.driver_id);
    const csp = get('SELECT total_poles FROM career_stats_precomputed WHERE driver_id = ?', poleDriver.driver_id);
    const totalPoles = csp?.total_poles ?? 0;
    const POLE_MILESTONES = new Set([1, 5, 10, 25, 50, 100]);
    if (POLE_MILESTONES.has(totalPoles)) {
      const label = totalPoles === 1 ? 'maiden pole position' : `pole position #${totalPoles}`;
      insert(poleDriver.driver_id, 'pole', `${n} takes their ${label}!`, `Qualified P1 at ${raceName} — ${totalPoles} career poles total.`, totalPoles);
    } else {
      insert(poleDriver.driver_id, 'pole', `${n} starts from pole at ${raceName}`, `${totalPoles} career poles — led the field to the grid.`, totalPoles);
    }
  }
  if (flDriver) {
    const n = driverName(flDriver.driver_id);
    const csp = get('SELECT total_fastest_laps FROM career_stats_precomputed WHERE driver_id = ?', flDriver.driver_id);
    const totalFL = csp?.total_fastest_laps ?? 1;
    const FL_MILESTONES = new Set([1, 5, 10, 25, 50]);
    if (FL_MILESTONES.has(totalFL)) {
      insert(flDriver.driver_id, 'fastest_lap', `${n} sets fastest lap #${totalFL} of their career!`, `Landmark at ${raceName} — ${totalFL} career fastest laps.`, totalFL);
    } else {
      insert(flDriver.driver_id, 'fastest_lap', `${n} sets the fastest lap`, `${totalFL} career fastest laps — P${flDriver.finishing_position ?? '?'} in the race.`, flDriver.finishing_position);
    }
  }
  if (dotdDriver) {
    const n = driverName(dotdDriver.driver_id);
    const finish = dotdDriver.finishing_position ? `Finished P${dotdDriver.finishing_position}.` : '';
    insert(dotdDriver.driver_id, 'driver_of_day', `${n} voted Driver of the Day`, `Outstanding performance at ${raceName} recognised by the fans. ${finish}`.trim(), null);
  }
  const notesLow = (raceNotes ?? '').toLowerCase();
  const racHasRain = /rain|wet race|heavy rain|damp|aquaplan|spray/.test(notesLow);
  const racHasPenalty = /time penalty|penalty|penalt/.test(notesLow);
  const allGainsArr = finishers.filter(r => r.grid_position && r.finishing_position).map(r => r.grid_position - r.finishing_position);
  const raceMaxGain = allGainsArr.length > 0 ? Math.max(...allGainsArr) : 0;
  const gainThreshold = Math.max(5, Math.ceil(raceMaxGain * 0.55));
  for (const entry of finishers) {
    if (!entry.driver_id || !entry.grid_position || !entry.finishing_position) continue;
    const gained = entry.grid_position - entry.finishing_position;
    if (gained <= 0) continue;
    const toPodium = entry.finishing_position <= 3 && entry.grid_position > 3;
    const largeGain = gained >= gainThreshold;
    if (!toPodium && !largeGain) continue;
    const n = driverName(entry.driver_id);
    const surname = n.split(' ').pop().toLowerCase();
    const driverInNotes = notesLow.includes(surname);
    const DESCS = entry.finishing_position === 1 ? ['Stunning drive to victory', 'Extraordinary comeback win', 'Conquered the field to take the win'] : entry.finishing_position <= 3 ? ['Brilliant charge to the podium', 'Clawed way onto the podium', 'Sensational recovery to the top three'] : gained === raceMaxGain ? ["The race's biggest mover", 'Sliced through the field', 'Outstanding charge up the order'] : ['Impressive recovery', 'Fought hard through the pack', 'Carved through the midfield'];
    const desc = DESCS[Number(entry.driver_id) % DESCS.length];
    let condCtx = '';
    if (racHasRain) condCtx = ' in treacherous wet conditions';else if (racHasPenalty && driverInNotes) condCtx = ' despite a time penalty';
    const headline = toPodium ? `${n} charges from P${entry.grid_position} to P${entry.finishing_position}${condCtx}!` : `${n} gains ${gained} positions${condCtx} at ${raceName}`;
    insert(entry.driver_id, 'comeback', headline, `${desc}: P${entry.grid_position} → P${entry.finishing_position} (+${gained} places).${racHasRain && gained >= raceMaxGain * 0.7 ? ' Exceptional car control in treacherous conditions.' : ''}`.trim(), gained);
  }
  for (const entry of dnfDrivers) {
    if (!entry.driver_id) continue;
    const n = driverName(entry.driver_id);
    const reason = entry.dnf_reason ? ` (${entry.dnf_reason})` : '';
    if (entry.grid_position && entry.grid_position <= 3) {
      insert(entry.driver_id, 'dnf_from_lead', `Heartbreak for ${n} — DNF from P${entry.grid_position}`, `Retired${reason} after starting from the front row at ${raceName}.`, entry.grid_position);
    } else {
      const csp = get('SELECT total_dnfs FROM career_stats_precomputed WHERE driver_id = ?', entry.driver_id);
      if ((csp?.total_dnfs ?? 0) === 1) {
        insert(entry.driver_id, 'first_dnf', `${n} suffers their first career DNF!`, `Retired${reason} at ${raceName}.`, null);
      }
    }
  }
  if (winner && p2driver) {
    const wTeam = get('SELECT team_id FROM driver_team_history WHERE driver_id = ? AND season = ?', winner.driver_id, seasonYear);
    const p2Team = get('SELECT team_id FROM driver_team_history WHERE driver_id = ? AND season = ?', p2driver.driver_id, seasonYear);
    if (wTeam && p2Team && Number(wTeam.team_id) === Number(p2Team.team_id)) {
      const team = get('SELECT name FROM teams WHERE id = ?', wTeam.team_id)?.name ?? 'The team';
      const wn = driverName(winner.driver_id),
        p2n = driverName(p2driver.driver_id);
      insert(null, 'team_1_2', `${team} complete a 1-2 finish at ${raceName}!`, `${wn} leads ${p2n} home — a perfect team result.`, null);
    }
  }
  if (winner) {
    const recent = all(`
      SELECT sr.finishing_position FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.driver_id = ? AND sr.session_type = 'race'
      ORDER BY s.year DESC, rw.round_number DESC LIMIT 6
    `, winner.driver_id);
    let streak = 0;
    for (const r of recent) {
      if (r.finishing_position === 1) streak++;else break;
    }
    if (streak >= 2) {
      const n = driverName(winner.driver_id);
      insert(winner.driver_id, 'win_streak', `${n} wins for the ${streak === 2 ? '2nd' : streak === 3 ? '3rd' : `${streak}th`} race in a row!`, `${streak} consecutive victories — dominant run of form.`, streak);
    }
  }
  for (const d of [winner, p2driver, p3driver].filter(Boolean)) {
    const recent = all(`
      SELECT sr.finishing_position FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.driver_id = ? AND sr.session_type = 'race'
      ORDER BY s.year DESC, rw.round_number DESC LIMIT 10
    `, d.driver_id);
    let streak = 0;
    for (const r of recent) {
      if (r.finishing_position != null && r.finishing_position <= 3) streak++;else break;
    }
    if (streak >= 3) {
      const n = driverName(d.driver_id);
      insert(d.driver_id, 'podium_streak', `${n} on a ${streak}-race podium streak!`, `${streak} consecutive podium finishes — exceptional consistency.`, streak);
    }
  }
  for (const entry of finishers) {
    if (!entry.driver_id || entry.finishing_position > 10) continue;
    const recent = all(`
      SELECT sr.finishing_position, sr.dnf FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.driver_id = ? AND sr.session_type = 'race'
      ORDER BY s.year DESC, rw.round_number DESC LIMIT 22
    `, entry.driver_id);
    let streak = 0;
    for (const r of recent) {
      if (!r.dnf && r.finishing_position != null && r.finishing_position <= 10) streak++;else break;
    }
    if (new Set([5, 10, 15, 20]).has(streak)) {
      const n = driverName(entry.driver_id);
      insert(entry.driver_id, 'points_streak', `${n} scores points for the ${streak}th race running!`, `${streak} consecutive points finishes — remarkable reliability.`, streak);
    }
  }
  if (seasonId && winner) {
    const currentRound = get('SELECT round_number FROM race_weekends WHERE id = ?', weekendId)?.round_number ?? 999;
    const standings = all(`
      SELECT dth.driver_id, d.name, COALESCE(SUM(sr.points), 0) AS pts
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
        AND sr.session_type = 'race'
        AND sr.race_weekend_id IN (
          SELECT id FROM race_weekends WHERE season_id = ? AND round_number <= ?
        )
      WHERE dth.season = ?
      GROUP BY dth.driver_id ORDER BY pts DESC LIMIT 3
    `, seasonId, currentRound, seasonYear);
    if (standings.length >= 2) {
      const leader = standings[0],
        second = standings[1];
      const gap = leader.pts - second.pts;
      if (Number(leader.driver_id) === Number(winner.driver_id)) {
        insert(winner.driver_id, 'championship_lead', `${leader.name} leads the championship by ${gap} points`, `After ${raceName}: ${leader.name} ${leader.pts}pts · ${second.name} ${second.pts}pts.`, gap);
      }
    }
  }
  for (const entry of finishers) {
    if (!entry.driver_id || entry.finishing_position < 2 || entry.finishing_position > 8) continue;
    const hist = get('SELECT best_finish FROM career_stats_historical WHERE driver_id = ?', entry.driver_id);
    const histBest = hist?.best_finish ?? 99;
    const prevSR = get(`
      SELECT MIN(finishing_position) AS best FROM session_results
      WHERE driver_id = ? AND session_type = 'race' AND race_weekend_id != ? AND finishing_position IS NOT NULL
    `, entry.driver_id, weekendId);
    const effectivePrevBest = Math.min(histBest, prevSR?.best ?? 99);
    if (entry.finishing_position < effectivePrevBest) {
      const n = driverName(entry.driver_id);
      const prevLabel = effectivePrevBest >= 99 ? 'no prior finish' : `P${effectivePrevBest}`;
      insert(entry.driver_id, 'personal_best', `${n} achieves a career-best P${entry.finishing_position}!`, `New personal best at ${raceName} — beats previous best of ${prevLabel}.`, entry.finishing_position);
    }
  }
  const gsDriver = results.find(r => r.grand_slam);
  if (winner && poleDriver && flDriver && Number(winner.driver_id) === Number(poleDriver.driver_id) && Number(winner.driver_id) === Number(flDriver.driver_id) && !gsDriver) {
    const n = driverName(winner.driver_id);
    insert(winner.driver_id, 'hat_trick', `${n} completes the hat trick at ${raceName}!`, `Pole position, race win AND fastest lap — dominant from start to finish.`, null);
  }
  if (winner && winner.grid_position && winner.grid_position >= 15) {
    const n = driverName(winner.driver_id);
    insert(winner.driver_id, 'back_of_grid_win', `${n} wins from P${winner.grid_position} on the grid — one for the ages!`, `Started at the back, conquered the field, took the chequered flag at ${raceName}.`, winner.grid_position);
  }
  if (gsDriver) {
    const n = driverName(gsDriver.driver_id);
    const prevGS = get(`
      SELECT COUNT(*) AS cnt FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.driver_id = ? AND sr.grand_slam = 1 AND rw.id != ?
    `, gsDriver.driver_id, weekendId) ?? {
      cnt: 0
    };
    const totalGS = (prevGS.cnt ?? 0) + 1;
    const ordinal = totalGS === 1 ? '1st' : totalGS === 2 ? '2nd' : totalGS === 3 ? '3rd' : `${totalGS}th`;
    insert(gsDriver.driver_id, 'grand_slam', `🏆 Grand Slam — ${n} leads every lap at ${raceName}!`, `Pole position, race win, fastest lap, and led every single lap. The ${ordinal} Grand Slam of ${n}'s career — the rarest achievement in Formula 1.`, totalGS);
  }
  refreshRacecraftHighlights(db, weekendId);
}
async function _deleteme(db, weekendId, sessionType, results, seasonYear, raceNotes) {
  if (sessionType !== 'race') return;
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const driverName = id => get('SELECT name FROM drivers WHERE id = ?', id)?.name ?? `Driver ${id}`;
  const teamOf = driverId => {
    const t = get(`SELECT t.name FROM driver_team_history dth JOIN teams t ON t.id = dth.team_id
                   WHERE dth.driver_id = ? AND dth.season = ?`, driverId, seasonYear);
    return t?.name ?? null;
  };
  const ptsFor = driverId => get('SELECT points FROM session_results WHERE race_weekend_id = ? AND driver_id = ? AND session_type = ?', weekendId, driverId, 'race')?.points ?? 0;
  const weekend = get(`
    SELECT rw.*, s.year AS season_year, t.name AS track_name, t.city, t.country, rw.round_number
    FROM race_weekends rw JOIN seasons s ON s.id = rw.season_id JOIN tracks t ON t.id = rw.track_id
    WHERE rw.id = ?
  `, weekendId);
  if (!weekend) return;
  const raceName = weekend.race_name ?? `Round ${weekend.round_number}`;
  const seasonId = weekend.season_id;
  const currentRound = weekend.round_number;
  const totalRounds = get('SELECT COUNT(*) AS n FROM race_weekends WHERE season_id = ?', seasonId)?.n ?? '?';
  const finishers = results.filter(r => !r.dnf && r.finishing_position != null).sort((a, b) => a.finishing_position - b.finishing_position);
  const dnfs = results.filter(r => r.dnf);
  const winner = finishers[0];
  const p2 = finishers[1];
  const p3 = finishers[2];
  const flDriver = results.find(r => r.fastest_lap);
  const dotdDriver = results.find(r => r.driver_of_day);
  const movers = finishers.filter(r => r.grid_position && r.finishing_position).map(r => ({
    ...r,
    gained: r.grid_position - r.finishing_position
  })).sort((a, b) => b.gained - a.gained);
  const bigMover = movers[0];
  const standingsAfter = all(`
    SELECT dth.driver_id, d.name, COALESCE(SUM(sr.points), 0) AS pts
    FROM driver_team_history dth JOIN drivers d ON d.id = dth.driver_id
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
      AND sr.session_type = 'race'
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ? AND round_number <= ?)
    WHERE dth.season = ?
    GROUP BY dth.driver_id ORDER BY pts DESC LIMIT 6
  `, seasonId, currentRound, seasonYear);
  const standingsBefore = all(`
    SELECT dth.driver_id, d.name, COALESCE(SUM(sr.points), 0) AS pts
    FROM driver_team_history dth JOIN drivers d ON d.id = dth.driver_id
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
      AND sr.session_type = 'race'
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ? AND round_number < ?)
    WHERE dth.season = ?
    GROUP BY dth.driver_id ORDER BY pts DESC LIMIT 6
  `, seasonId, currentRound, seasonYear);
  const constructorsAfter = all(`
    SELECT t.name AS team, COALESCE(SUM(sr.points), 0) AS pts
    FROM driver_team_history dth
    JOIN teams t ON t.id = dth.team_id
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
      AND sr.session_type = 'race'
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ? AND round_number <= ?)
    WHERE dth.season = ?
    GROUP BY t.id ORDER BY pts DESC LIMIT 5
  `, seasonId, currentRound, seasonYear);
  let winnerStreak = null;
  if (winner) {
    const recentWins = all(`
      SELECT sr.driver_id, rw.round_number
      FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE rw.season_id = ? AND rw.round_number <= ? AND sr.session_type = 'race' AND sr.finishing_position = 1
      ORDER BY rw.round_number DESC
    `, seasonId, currentRound);
    let streak = 0;
    for (const r of recentWins) {
      if (r.driver_id === winner.driver_id) streak++;else break;
    }
    if (streak >= 2) winnerStreak = streak;
  }
  const prevYear = seasonYear - 1;
  const defendingChamp = get(`
    SELECT d.name FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    JOIN drivers d ON d.id = sr.driver_id
    WHERE s.year = ? AND sr.session_type = 'race'
    GROUP BY sr.driver_id ORDER BY SUM(sr.points) DESC LIMIT 1
  `, prevYear);
  const teamGroups = {};
  for (const r of results) {
    const team = teamOf(r.driver_id);
    if (!team) continue;
    if (!teamGroups[team]) teamGroups[team] = [];
    teamGroups[team].push(r);
  }
  const teamSituations = [];
  for (const [team, drivers] of Object.entries(teamGroups)) {
    if (drivers.length < 2) continue;
    const sorted = [...drivers].sort((a, b) => (a.finishing_position ?? 99) - (b.finishing_position ?? 99));
    const [d1, d2] = sorted;
    const n1 = driverName(d1.driver_id),
      n2 = driverName(d2.driver_id);
    const fp1 = d1.finishing_position,
      fp2 = d2.finishing_position;
    if (d1.dnf && !d2.dnf) {
      teamSituations.push(`${n2} finished P${fp2} for ${team} while teammate ${n1} retired${d1.dnf_reason ? ` (${d1.dnf_reason})` : ''}`);
    } else if (!d1.dnf && d2.dnf) {
      teamSituations.push(`${n1} finished P${fp1} for ${team} while teammate ${n2} retired${d2.dnf_reason ? ` (${d2.dnf_reason})` : ''}`);
    } else if (!d1.dnf && !d2.dnf && fp1 && fp2 && fp1 <= 6 && Math.abs(fp1 - fp2) <= 2) {
      teamSituations.push(`${team} teammates: ${n1} P${fp1}, ${n2} P${fp2} — both scored in close proximity`);
    }
  }
  let titleRivalsAreTeammates = null;
  if (standingsAfter.length >= 2) {
    const p1c = standingsAfter[0],
      p2c = standingsAfter[1];
    const team1 = get(`SELECT t.name FROM driver_team_history dth JOIN teams t ON t.id = dth.team_id WHERE dth.driver_id = ? AND dth.season = ?`, p1c.driver_id, seasonYear);
    const team2 = get(`SELECT t.name FROM driver_team_history dth JOIN teams t ON t.id = dth.team_id WHERE dth.driver_id = ? AND dth.season = ?`, p2c.driver_id, seasonYear);
    if (team1?.name && team1.name === team2?.name) {
      titleRivalsAreTeammates = `${p1c.name} and ${p2c.name} are TEAMMATES at ${team1.name} and the top two in the championship`;
    }
  }
  const facts = [];
  if (winner) {
    const wGrid = winner.grid_position ? `P${winner.grid_position}` : 'unknown';
    const wTeam = teamOf(winner.driver_id) ?? '?';
    const wName = driverName(winner.driver_id);
    const isDefending = defendingChamp?.name === wName;
    facts.push(`RACE WINNER: ${wName}${isDefending ? ' (defending champion)' : ''} (${wTeam}), started ${wGrid}, scored ${ptsFor(winner.driver_id)} pts`);
    if (winnerStreak) facts.push(`${wName} has now won ${winnerStreak} consecutive races`);
    if (winner.grand_slam) facts.push(`${wName} completed a Grand Slam (pole + win + fastest lap + led every lap)`);
  }
  if (p2) {
    const n = driverName(p2.driver_id),
      isDefending = defendingChamp?.name === n;
    facts.push(`P2: ${n}${isDefending ? ' (defending champion)' : ''} (${teamOf(p2.driver_id) ?? '?'}), started P${p2.grid_position ?? '?'}, scored ${ptsFor(p2.driver_id)} pts`);
  }
  if (p3) {
    const n = driverName(p3.driver_id),
      isDefending = defendingChamp?.name === n;
    facts.push(`P3: ${n}${isDefending ? ' (defending champion)' : ''} (${teamOf(p3.driver_id) ?? '?'}), started P${p3.grid_position ?? '?'}, scored ${ptsFor(p3.driver_id)} pts`);
  }
  if (flDriver) facts.push(`Fastest lap: ${driverName(flDriver.driver_id)} (finished P${flDriver.finishing_position})`);
  if (dotdDriver) facts.push(`Driver of the Day: ${driverName(dotdDriver.driver_id)}`);
  if (bigMover && bigMover.gained >= 3) {
    facts.push(`Biggest position gain: ${driverName(bigMover.driver_id)} P${bigMover.grid_position}→P${bigMover.finishing_position} (+${bigMover.gained} places)`);
  }
  const top10rest = finishers.filter(r => r.finishing_position >= 4 && r.finishing_position <= 10);
  if (top10rest.length > 0) {
    facts.push(`Other points finishers: ${top10rest.map(r => `P${r.finishing_position} ${driverName(r.driver_id)} (${ptsFor(r.driver_id)}pts)`).join(', ')}`);
  }
  if (dnfs.length > 0) {
    facts.push(`Retirements (DNF): ${dnfs.map(r => `${driverName(r.driver_id)}${r.dnf_reason ? ` — ${r.dnf_reason}` : ' — reason unknown'}`).join('; ')}`);
  } else {
    facts.push(`Retirements: none — all drivers finished`);
  }
  if (standingsAfter.length >= 2) {
    const ldr = standingsAfter[0],
      p2s = standingsAfter[1];
    facts.push(`Drivers' championship after Round ${currentRound}: 1st ${ldr.name} ${ldr.pts}pts, 2nd ${p2s.name} ${p2s.pts}pts (gap: ${ldr.pts - p2s.pts}pts)`);
    standingsAfter.slice(2, 5).forEach((s, i) => facts.push(`${i + 3}rd ${s.name} ${s.pts}pts`));
    if (titleRivalsAreTeammates) facts.push(`TITLE FIGHT NOTE: ${titleRivalsAreTeammates}`);
    if (winner) {
      const wName = driverName(winner.driver_id);
      const wBefore = standingsBefore.find(s => s.name === wName);
      const lBefore = standingsBefore[0];
      const lAfter = standingsAfter[0];
      if (wBefore && lBefore && lBefore.name !== wName) {
        const change = lBefore.pts - wBefore.pts - (lAfter.pts - (standingsAfter.find(s => s.name === wName)?.pts ?? 0));
        if (change > 0) facts.push(`${wName} cut ${change} pts off the gap to championship leader ${lAfter.name}`);else if (change < 0) facts.push(`${wName} now trails leader ${lAfter.name} by ${Math.abs(change)} more pts than before this race`);
      }
    }
  }
  if (constructorsAfter.length >= 2) {
    facts.push(`Constructors' championship: ${constructorsAfter.slice(0, 4).map((t, i) => `${i + 1}. ${t.team} ${t.pts}pts`).join(', ')}`);
  }
  teamSituations.forEach(s => facts.push(`INTRA-TEAM: ${s}`));
  const teamRosters = {};
  for (const r of results) {
    const team = teamOf(r.driver_id);
    if (!team) continue;
    if (!teamRosters[team]) teamRosters[team] = [];
    teamRosters[team].push(driverName(r.driver_id));
  }
  const rosterLines = Object.entries(teamRosters).map(([team, drivers]) => `  ${team}: ${drivers.join(' & ')}`).join('\n');
  const notesBlock = raceNotes?.trim() ? `=== RACE NOTES — READ FIRST ===
The following events were recorded by the race director for THIS race specifically. You MUST reference every incident, stat, and detail from these notes somewhere in your narrative. This is not optional.

${raceNotes.trim()}

` : '';
  const narrativePrompt = `You are the narrator for Grid26, a personal Formula 1 universe. Tell the story of this race the way a commentator would — engaged, vivid, like you watched it happen. You care about the championship, the rivalries, the drama. But every fact you state must be accurate: no invented incidents, no wrong teammate pairs, no nonsensical logic.

RACE: ${raceName} — Round ${currentRound} of ${totalRounds}, ${seasonYear} Grid26 Championship
CIRCUIT: ${weekend.track_name}, ${weekend.city}, ${weekend.country}

${notesBlock}=== IMPORTANT: THIS IS A FICTIONAL F1 UNIVERSE ===
Grid26 has different team line-ups from real-world F1. Ignore everything you know about real F1 team compositions. Use ONLY the rosters below.

=== TEAM ROSTERS — the only valid teammate pairs ===
${rosterLines}

=== VERIFIED FACTS ===
Every position, point total, gap, and retirement you mention must come from this list or the RACE NOTES above.

${facts.map(f => `• ${f}`).join('\n')}

=== YOUR REPORT ===
Write 8 paragraphs, minimum 1000 words. No headers or bullet points — just story.

1. THE WIN: How did the winner take it — from which grid slot, did they control it or fight through the field? Set the scene.
2. THE CHALLENGE: Who pushed the winner hardest? Was there a real battle or a comfortable victory? Be honest about what the race was.
3. THE PODIUM: Tell P2 and P3's individual stories — their grid spots, who they had to beat, what this result means for their title chances.
4. THE RACE NOTES STORY: Write a full paragraph about this specific event: "${raceNotes?.trim() || 'no notes — describe the most interesting midfield moment instead'}". Use the exact details as written. Do not skip this.
5. THE MIDFIELD: The points battle. The biggest mover's journey through the field. Who scored unexpectedly, who had a difficult afternoon.
6. INCIDENTS AND TEAMS: Any retirements from VERIFIED FACTS only. Intra-team situations from the INTRA-TEAM facts. If the top two championship contenders are teammates, explore that dynamic.
7. THE CHAMPIONSHIP: State the exact standings. Who leads, by how many points. What the constructors' fight looks like. What each result means for the title race going forward.
8. THE VERDICT: What does this result tell us about the winner's momentum, the challengers' situation, and where the season is heading?

=== RULES ===
• Use only driver names from VERIFIED FACTS — never substitute or invent
• Only use teammate pairs from TEAM ROSTERS above — this is a fictional universe, real-world F1 team knowledge does not apply here
• Racing terminology in notes: "g" or "G" means g-force (gravitational force), not a lap number or corner. "30g" = driver experienced 30 times the force of gravity — an extremely dangerous impact
• If VERIFIED FACTS say "none — all drivers finished", write zero DNFs
• Championship reasoning must be logical: a team's points only go up, never down, as drivers score more points
• All gap sizes, point totals, and positions must match VERIFIED FACTS exactly
• RACE NOTES must be included — if something is in the notes, it goes in the report
• Past tense. Write like a storyteller, not a secretary filing a report. Have opinions, describe the atmosphere, make the reader feel the race — but stay accurate.`;
  console.log('[AI] Fact sheet:\n' + facts.map(f => '  ' + f).join('\n'));
  console.log('[AI] Notes:', raceNotes?.trim() || '(none)');
  console.log('[AI] Roster:\n' + rosterLines);
  let narrative = null;
  try {
    const narrativeRes = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt: narrativePrompt,
        stream: false,
        options: {
          temperature: 0.85,
          num_predict: 6000
        }
      }),
      signal: AbortSignal.timeout(180_000)
    });
    if (narrativeRes.ok) {
      const d = await narrativeRes.json();
      const text = (d.response ?? '').trim();
      if (text.length > 200) narrative = text;
      console.log(`[AI] Narrative generated: ${text.length} chars`);
    } else {
      console.error('[AI] Ollama narrative error:', narrativeRes.status);
    }
  } catch (e) {
    console.error('[AI] Narrative generation failed:', e.message);
  }
  if (!narrative) return;
  const insert = (driverId, category, headline, detail, numericValue) => run(`INSERT INTO race_highlights (race_weekend_id, driver_id, category, headline, detail, numeric_value)
         VALUES (?, ?, ?, ?, ?, ?)`, weekendId, driverId ?? null, category, headline, detail ?? null, numericValue ?? null);
  run('UPDATE race_weekends SET narrative = ? WHERE id = ?', narrative, weekendId);
  insert(null, 'race_narrative', `${raceName} — Race Report`, narrative, null);
  if (!raceNotes?.trim()) {
    console.log(`[AI] No notes — skipping highlight generation`);
    return;
  }
  try {
    const hlRes = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        stream: false,
        format: 'json',
        options: {
          temperature: 0.5,
          num_predict: 800
        },
        messages: [{
          role: 'system',
          content: 'You extract race highlights from notes. Respond with valid JSON only.'
        }, {
          role: 'user',
          content: `Race: ${raceName}. Drivers in this race: ${results.map(r => driverName(r.driver_id)).join(', ')}.

Race notes: ${raceNotes.trim()}

Extract 0-3 highlight moments from the notes that are NOT already covered by the win, podium, pole, or fastest lap. Each highlight must name a specific driver from the list above and describe a concrete event.

Respond with JSON: {"highlights": [{"headline": "≤75 chars", "detail": "1-2 sentences", "category": "battle|strategy|incident|weather|penalty|safety_car"}]}`
        }]
      }),
      signal: AbortSignal.timeout(30_000)
    });
    if (hlRes.ok) {
      const hlData = await hlRes.json();
      const hlText = hlData.message?.content ?? '';
      const match = hlText.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        const VALID_CATS = new Set(['battle', 'strategy', 'incident', 'weather', 'penalty', 'safety_car', 'race_notes']);
        if (Array.isArray(parsed.highlights)) {
          for (const nh of parsed.highlights.slice(0, 3)) {
            if (nh?.headline && nh?.detail) {
              const rawCat = (nh.category ?? 'race_notes').split(/[|,/]/)[0].trim().toLowerCase().replace(/\s+/g, '_');
              insert(null, VALID_CATS.has(rawCat) ? rawCat : 'race_notes', nh.headline, nh.detail, null);
            }
          }
          console.log(`[AI] ${parsed.highlights.length} note highlights added`);
        }
      }
    }
  } catch (e) {
    console.error('[AI] Highlights generation failed:', e.message);
  }
}
