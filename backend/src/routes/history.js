import { Router } from 'express';
import { HISTORY, standings, isHistory } from '../history.js';
import { recordBook } from '../history-records.js';
export function historyRouter(db) {
  const router = Router();
  let realCache = null,
    combinedCache = null,
    combinedStamp = null;
  router.get('/api/history/records', (req, res) => {
    if (req.query.scope !== 'combined') {
      realCache ??= recordBook(db, 'real');
      return res.json(realCache);
    }
    const stamp = JSON.stringify([db.prepare('PRAGMA data_version').get(), db.prepare('SELECT total_changes() n').get()]);
    if (stamp !== combinedStamp) {
      combinedCache = recordBook(db, 'combined');
      combinedStamp = stamp;
    }
    res.json(combinedCache);
  });
  router.get('/api/seasons', (_req, res) => res.json(db.prepare(`SELECT s.id,s.year,s.locked,s.is_current,COUNT(rw.id) rounds,SUM(rw.result_origin='real') real_rounds,SUM(rw.result_origin='played' AND EXISTS(SELECT 1 FROM session_results sr WHERE sr.race_weekend_id=rw.id AND sr.session_type='race')) played_rounds,SUM(rw.result_origin='simulation' AND EXISTS(SELECT 1 FROM session_results sr WHERE sr.race_weekend_id=rw.id AND sr.session_type='race')) simulated_rounds FROM seasons s LEFT JOIN race_weekends rw ON rw.season_id=s.id GROUP BY s.id ORDER BY s.year DESC`).all().map(s => ({
    ...s,
    origin: s.year < 2026 ? 'real' : s.year === 2026 ? 'mixed' : 'game'
  }))));
  for (const kind of ['drivers', 'constructors']) router.get(`/api/standings/${kind}/:year`, (req, res) => {
    const year = Number(req.params.year);
    if (!db.prepare('SELECT 1 FROM seasons WHERE year=?').get(year)) return res.status(404).json({
      error: 'Season not found'
    });
    const through = req.query.through_round == null ? null : Number(req.query.through_round);
    if (through !== null && (!Number.isInteger(through) || through < 1)) return res.status(400).json({
      error: 'Invalid round'
    });
    res.json(standings(db, year, kind === 'constructors', through));
  });
  router.get('/api/history/season/:year', (req, res) => {
    const year = Number(req.params.year),
      s = db.prepare('SELECT * FROM seasons WHERE year=?').get(year);
    if (!s) return res.status(404).json({
      error: 'Season not found'
    });
    const counts = db.prepare(`SELECT COUNT(*) total,SUM(result_origin='real') real,SUM(result_origin='played' AND EXISTS(SELECT 1 FROM session_results sr WHERE sr.race_weekend_id=rw.id AND sr.session_type='race')) played,SUM(result_origin='simulation' AND EXISTS(SELECT 1 FROM session_results sr WHERE sr.race_weekend_id=rw.id AND sr.session_type='race')) simulated FROM race_weekends rw WHERE season_id=?`).get(s.id);
    res.json({
      year,
      origin: year < 2026 ? 'real' : year === 2026 ? 'mixed' : 'game',
      counts,
      drivers: standings(db, year),
      constructors: standings(db, year, true),
      cutoff: HISTORY.cutoff,
      source: `https://www.formula1.com/en/results/${Math.min(year, 2026)}/races`
    });
  });
  router.get('/api/history/race/:id', (req, res) => {
    const w = db.prepare(`SELECT rw.*,s.year,t.circuit_name,t.city,t.country,t.circuit_length_km FROM race_weekends rw JOIN seasons s ON s.id=rw.season_id JOIN tracks t ON t.id=rw.track_id WHERE rw.id=?`).get(Number(req.params.id));
    if (!w) return res.status(404).json({
      error: 'Race not found'
    });
    const results = db.prepare(`SELECT sr.*,d.name driver,t.name team,t.color_primary team_color FROM session_results sr JOIN drivers d ON d.id=sr.driver_id LEFT JOIN teams t ON t.id=sr.team_id WHERE sr.race_weekend_id=? ORDER BY sr.session_type,sr.display_order,sr.finishing_position`).all(w.id);
    res.json({
      weekend: w,
      results,
      sources: HISTORY.sources
    });
  });
  router.get('/api/race/:id/results', (req, res, next) => {
    const w = db.prepare('SELECT result_origin FROM race_weekends WHERE id=?').get(Number(req.params.id));
    if (w?.result_origin !== 'real') return next();
    res.json(db.prepare(`SELECT sr.*,sr.finishing_position position,d.name driver,d.nationality,COALESCE(sr.race_number,d.number) number,t.name team,t.color_primary team_color FROM session_results sr JOIN drivers d ON d.id=sr.driver_id LEFT JOIN teams t ON t.id=sr.team_id WHERE sr.race_weekend_id=? AND sr.session_type='race' ORDER BY sr.display_order`).all(Number(req.params.id)));
  });
  router.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    let year, round, wid;
    const m = req.path.match(/^\/api\/extrapolate\/(\d+)\/race\/(\d+)/);
    if (m) {
      year = Number(m[1]);
      wid = Number(m[2]);
    }
    if (req.path.startsWith('/api/entry/')) wid = wid ?? Number(req.body?.race_weekend_id ?? req.body?.weekend_id);
    if (wid) {
      const w = db.prepare('SELECT rw.round_number,s.year,rw.result_origin FROM race_weekends rw JOIN seasons s ON s.id=rw.season_id WHERE rw.id=?').get(wid);
      if (w?.result_origin === 'real') return res.status(409).json({
        error: 'This race is verified real history through Monza 2026 and cannot be simulated or edited.'
      });
    }
    if (req.path === '/api/entry/weekend') {
      year = Number(req.body?.season_year);
      round = Number(req.body?.round_number);
      if (isHistory(year, round)) return res.status(409).json({
        error: 'The historical calendar is read-only.'
      });
    }
    next();
  });
  return router;
}
