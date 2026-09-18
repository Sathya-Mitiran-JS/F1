import { Router } from 'express';
import { one, many, weekendInfo, raceRows, qualifyingRows, predictionFor, seasonInsights, syncExperience, refreshStory } from '../experience.js';
import { standings } from '../history.js';
import { buildEstimatedTelemetry } from '../race-telemetry.js';
import { extractRaceNoteEvents, NOTE_INTERPRETATION_VERSION } from '../race-note-events.js';
export function parseLap(value) {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value).trim();
  if (!/^(?:\d{1,2}:)?\d{1,3}(?:\.\d{1,3})?$/.test(text)) throw Error('Lap time must be seconds or m:ss.sss');
  const parts = text.split(':').map(Number);
  const seconds = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0];
  if (seconds < 20 || seconds > 600 || parts.length === 2 && parts[1] >= 60) throw Error('Lap time is outside the supported range');
  return seconds;
}
export function validateResults(rows, qualifying = false) {
  if (!Array.isArray(rows) || !rows.length) throw Error('Enter at least one result.');
  const ids = new Set(),
    positions = new Set(),
    grids = new Set();
  for (const r of rows) {
    if (!Number.isInteger(Number(r.driver_id)) || ids.has(Number(r.driver_id))) throw Error('Each driver must appear once.');
    ids.add(Number(r.driver_id));
    const pos = qualifying ? r.qualifying_position : r.finishing_position;
    if (pos != null && pos !== '') {
      if (!Number.isInteger(Number(pos)) || Number(pos) < 1 || Number(pos) > rows.length || positions.has(Number(pos))) throw Error('Positions must be unique, whole numbers within the grid size.');
      positions.add(Number(pos));
    } else if (qualifying || !r.dnf) throw Error('Every finisher needs a position; mark retired drivers DNF.');
    if (r.grid_position != null && r.grid_position !== '') {
      if (!Number.isInteger(Number(r.grid_position)) || Number(r.grid_position) < 1 || Number(r.grid_position) > rows.length || grids.has(Number(r.grid_position))) throw Error('Starting grid positions must be unique.');
      grids.add(Number(r.grid_position));
    }
    parseLap(r.lap_time);
    for (const sector of ['sector1', 'sector2', 'sector3']) if (r[sector] != null && typeof r[sector] !== 'boolean' && ![0, 1].includes(r[sector])) throw Error('Invalid sector selection.');
  }
  if (rows.filter(r => r.fastest_lap).length > 1) throw Error('Select only one fastest-lap driver.');
  for (const sector of ['sector1', 'sector2', 'sector3']) if (rows.filter(r => r[sector]).length > 1) throw Error('Each fastest sector can belong to only one driver per session.');
}
export function saveTiming(db, wid, session, rows) {
  for (const r of rows) {
    if (r.lap_time === undefined && r.sector1 === undefined) continue;
    db.prepare('INSERT OR REPLACE INTO session_timing VALUES(?,?,?,?,?,?,?)').run(wid, Number(r.driver_id), session, parseLap(r.lap_time), Number(!!r.sector1), Number(!!r.sector2), Number(!!r.sector3));
  }
}
export function experienceRouter(db) {
  const router = Router();
  const check = (id, res) => {
    const w = weekendInfo(db, id);
    if (!w) {
      res.status(404).json({
        error: 'Weekend not found'
      });
      return null;
    }
    if (w.result_origin === 'real' || w.season_locked || w.result_locked) {
      res.status(403).json({
        error: 'This weekend is locked.'
      });
      return null;
    }
    return w;
  };
  router.post('/api/experience/notes/:id/preview', (req, res) => {
    const w = weekendInfo(db, req.params.id);
    if (!w) return res.status(404).json({
      error: 'Weekend not found'
    });
    if (typeof req.body.notes !== 'string' || req.body.notes.length > 30000) return res.status(400).json({
      error: 'Race notes must be text up to 30,000 characters.'
    });
    const roster = many(db, 'SELECT d.id,d.name FROM drivers d JOIN driver_team_history h ON h.driver_id=d.id WHERE h.season=?', w.year);
    const rows = Array.isArray(req.body.results) ? req.body.results : raceRows(db, w.id);
    const drivers = roster.map(d => {
      const r = rows.find(r => Number(r.driver_id) === d.id) ?? {};
      return {
        driver_id: d.id,
        name: d.name,
        dnf: !!r.dnf,
        dnf_reason: String(r.dnf_reason ?? ''),
        finishing_position: r.finishing_position == null || r.finishing_position === '' ? null : Number(r.finishing_position)
      };
    });
    const count = Number(req.body.lap_count) || w.entered_laps || null,
      lapCount = count >= 1 && count <= 200 ? count : null;
    res.json({
      ...extractRaceNoteEvents({
        notes: req.body.notes,
        drivers,
        lapCount
      }),
      version: NOTE_INTERPRETATION_VERSION
    });
  });
  router.get('/api/experience/entry/:id', (req, res) => {
    const w = weekendInfo(db, req.params.id);
    if (!w) return res.status(404).json({
      error: 'Weekend not found'
    });
    const ranks = standings(db, w.year, false, w.round_number - 1);
    const roster = many(db, `SELECT d.id,d.name,d.number,t.name team,t.color_primary team_color FROM driver_team_history h JOIN drivers d ON d.id=h.driver_id JOIN teams t ON t.id=h.team_id WHERE h.season=?`, w.year).map(d => ({
      ...d,
      championship_position: ranks.find(r => r.id === d.id)?.position ?? 999
    })).sort((a, b) => a.championship_position - b.championship_position || a.name.localeCompare(b.name));
    res.json({
      weekend: w,
      roster,
      qualifying: qualifyingRows(db, w.id),
      race: raceRows(db, w.id),
      sprint: raceRows(db, w.id, 'sprint'),
      timing: many(db, 'SELECT * FROM session_timing WHERE weekend_id=?', w.id)
    });
  });
  router.post('/api/experience/qualifying/:id', (req, res) => {
    const w = check(req.params.id, res);
    if (!w) return;
    if (raceRows(db, w.id).length) return res.status(409).json({
      error: 'The race is already recorded. Edit its saved qualifying values with the race result.'
    });
    try {
      const rows = req.body.results;
      validateResults(rows, true);
      const roster = many(db, 'SELECT driver_id FROM driver_team_history WHERE season=?', w.year).map(d => d.driver_id);
      if (rows.length !== roster.length || rows.some(r => !roster.includes(Number(r.driver_id)))) throw Error('Include every driver in this season’s grid.');
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare("DELETE FROM session_results WHERE race_weekend_id=? AND session_type='qualifying'").run(w.id);
        const ins = db.prepare("INSERT INTO session_results(race_weekend_id,driver_id,session_type,qualifying_position,grid_position,classified,points) VALUES(?,?,'qualifying',?,?,0,0)");
        for (const r of rows) ins.run(w.id, Number(r.driver_id), Number(r.qualifying_position), Number(r.grid_position ?? r.qualifying_position));
        saveTiming(db, w.id, 'qualifying', rows);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      res.json({
        ok: true,
        saved: rows.length
      });
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/entry/results', (req, res, next) => {
    const w = check(req.body.weekend_id, res);
    if (!w) return;
    try {
      validateResults(req.body.results);
      if (req.body.session_type !== 'sprint' && req.body.results.some(r => !r.qualifying_position || !r.grid_position)) throw Error('Save the complete qualifying and starting grid before entering the race.');
      const roster = many(db, 'SELECT driver_id FROM driver_team_history WHERE season=?', w.year).map(d => d.driver_id);
      if (req.body.results.length !== roster.length || req.body.results.some(r => !roster.includes(Number(r.driver_id)))) throw Error('Include every driver in this season’s grid.');
      if (req.body.lap_count != null && (!Number.isInteger(Number(req.body.lap_count)) || req.body.lap_count < 1 || req.body.lap_count > 200)) throw Error('Race length must be 1–200 laps.');
      next();
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/experience/prediction/:id', (req, res) => {
    const result = predictionFor(db, Number(req.params.id));
    res.status(result ? 200 : 404).json(result ?? {
      error: 'Weekend not found'
    });
  });
  router.post('/api/experience/prediction/:id', (req, res) => {
    const w = check(req.params.id, res);
    if (!w) return;
    const p = predictionFor(db, w.id);
    if (p.closed) return res.status(409).json({
      error: 'Predictions close when the race is recorded.'
    });
    const winner = Number(req.body.winner_id),
      podium = (req.body.podium ?? []).map(Number),
      valid = p.model.map(d => d.driver_id),
      confidence = Number(req.body.confidence ?? 50);
    if (!valid.includes(winner) || podium.length > 3 || new Set(podium).size !== podium.length || podium.some(d => !valid.includes(d)) || !Number.isInteger(confidence) || confidence < 1 || confidence > 100) return res.status(400).json({
      error: 'Choose drivers from the qualifying grid and confidence from 1–100.'
    });
    db.prepare('INSERT OR REPLACE INTO race_predictions VALUES(?,?,?,?,?,?)').run(w.id, winner, JSON.stringify(podium), confidence, new Date().toISOString(), JSON.stringify(p.model));
    res.json({
      ok: true
    });
  });
  router.get('/api/experience/season/:year', (req, res) => res.json(seasonInsights(db, Number(req.params.year), req.query.through ? Number(req.query.through) : null)));
  router.get('/api/experience/telemetry/:id', (req, res) => {
    const data = buildEstimatedTelemetry(db, Number(req.params.id));
    res.status(data ? 200 : 404).json(data ?? {
      error: 'Weekend not found'
    });
  });
  router.get('/api/race/:id/laps', (req, res, next) => {
    const w = weekendInfo(db, req.params.id);
    if (!w || w.result_origin === 'real') return next();
    const data = buildEstimatedTelemetry(db, w.id);
    res.json(data);
  });
  router.get('/api/driver/:id/story', (req, res) => {
    const data = refreshStory(db, Number(req.params.id));
    res.status(data ? 200 : 404).json(data ?? {
      error: 'Driver not found'
    });
  });
  router.post('/api/driver/:id/story/regenerate', (req, res) => {
    const data = refreshStory(db, Number(req.params.id), {
      force: true
    });
    res.status(data ? 200 : 404).json(data ?? {
      error: 'Driver not found'
    });
  });
  router.use((req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const send = res.json.bind(res);
      res.json = body => {
        if (res.statusCode < 400) {
          try {
            syncExperience(db);
          } catch (e) {
            console.error('[experience refresh]', e.message);
          }
        }
        return send(body);
      };
    }
    next();
  });
  return router;
}
