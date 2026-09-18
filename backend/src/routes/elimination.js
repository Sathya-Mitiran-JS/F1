import { Router } from 'express';
import { getEliminationRecommendations, placeOnNotice, clearNotice, eliminateTeam, listReentryCandidates, reenterTeam } from '../universe/elimination.js';
import { makeRookie, ROOKIE_NAMES } from '../universe/expansion.js';
function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
function reentryRookie(db, teamId, nationality, startSeason, idx) {
  const names = ROOKIE_NAMES[nationality] ?? ROOKIE_NAMES.International;
  let name = names[idx - 1] ?? `Prospect ${idx}`;
  if (db.prepare('SELECT 1 FROM drivers WHERE name = ?').get(name)) name = `${name} ${startSeason}`;
  return makeRookie(db, name, nationality, teamId, startSeason, 46, hash(teamId * 7 + idx + startSeason));
}
export function eliminationRouter(db) {
  const router = Router();
  const cur = () => Number((db.prepare('SELECT year FROM seasons WHERE is_current = 1').get() ?? {}).year);
  router.get('/api/elimination/recommendations', (req, res) => {
    const season = req.query.season ? parseInt(req.query.season, 10) : cur();
    try {
      res.json(getEliminationRecommendations(db, season));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/teams/:id/notice', (req, res) => {
    try {
      res.json(placeOnNotice(db, parseInt(req.params.id, 10), req.body?.season ?? cur()));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/teams/:id/notice/clear', (req, res) => {
    try {
      res.json(clearNotice(db, parseInt(req.params.id, 10), req.body?.season ?? cur()));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/teams/:id/eliminate', (req, res) => {
    try {
      res.json(eliminateTeam(db, parseInt(req.params.id, 10), req.body?.season ?? cur(), {
        force: req.body?.force === true
      }));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/teams/:id/lifecycle', (req, res) => {
    const rows = db.prepare('SELECT * FROM team_lifecycle_events WHERE team_id = ? ORDER BY id').all(parseInt(req.params.id, 10));
    res.json({
      team_id: parseInt(req.params.id, 10),
      events: rows
    });
  });
  router.get('/api/reentry/candidates', (_req, res) => {
    try {
      res.json({
        candidates: listReentryCandidates(db)
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/reentry/:teamId/admit', (req, res) => {
    const fee = Number(req.body?.fee ?? 0);
    const season = req.body?.season ?? cur() + 1;
    try {
      res.json(reenterTeam(db, parseInt(req.params.teamId, 10), fee, season, {
        makeRookie: reentryRookie
      }));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  return router;
}
