import { Router } from 'express';
import { applyWeekendRulings, reopenApplyRelock, listFiaBulletins } from '../universe/fia.js';
import { getLapData, generateLapData } from '../universe/laps.js';
export function fiaRouter(db) {
  const router = Router();
  router.get('/api/race/:id/laps', (req, res) => res.json(getLapData(db, parseInt(req.params.id, 10))));
  router.post('/api/race/:id/laps/generate', (req, res) => {
    try {
      res.json(generateLapData(db, parseInt(req.params.id, 10)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/race/:id/fia/apply', (req, res) => {
    try {
      res.json(applyWeekendRulings(db, parseInt(req.params.id, 10)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/race/:id/fia/reopen-apply', (req, res) => {
    const id = parseInt(req.params.id, 10);
    try {
      res.json(reopenApplyRelock(db, id, () => applyWeekendRulings(db, id)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/fia/full', (req, res) => {
    const season = req.query.season ? parseInt(req.query.season, 10) : null;
    res.json(listFiaBulletins(db, season));
  });
  return router;
}
