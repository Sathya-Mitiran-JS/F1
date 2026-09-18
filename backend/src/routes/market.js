import { Router } from 'express';
import { listThreads, getThread, markThreadRead, startRecruitment, generateDriverReply, dropDriver, respondToDrop } from '../universe/messaging.js';
import { assignToAcademy } from '../universe/academy.js';
import { anyProviderConfigured } from '../ai/provider.js';
export function marketRouter(db) {
  const router = Router();
  const get = (q, ...p) => db.prepare(q).get(...p);
  const cur = () => Number((get('SELECT year FROM seasons WHERE is_current = 1') ?? {}).year);
  router.get('/api/messages/threads', (req, res) => {
    res.json({
      threads: listThreads(db, {
        driverId: req.query.driver_id ? parseInt(req.query.driver_id, 10) : null,
        teamId: req.query.team_id ? parseInt(req.query.team_id, 10) : null,
        status: req.query.status || null
      })
    });
  });
  router.get('/api/messages/thread/:id', (req, res) => {
    const t = getThread(db, parseInt(req.params.id, 10));
    if (!t) return res.status(404).json({
      error: 'Thread not found'
    });
    res.json(t);
  });
  router.post('/api/messages/thread/:id/read', (req, res) => res.json(markThreadRead(db, parseInt(req.params.id, 10))));
  router.post('/api/recruit', async (req, res) => {
    const {
      team_id,
      driver_id,
      offer_terms
    } = req.body ?? {};
    if (!team_id || !driver_id) return res.status(400).json({
      error: 'team_id and driver_id required'
    });
    try {
      res.json(await startRecruitment(db, parseInt(team_id, 10), parseInt(driver_id, 10), {
        offerTerms: offer_terms ?? null
      }));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/messages/thread/:id/reply', async (req, res) => {
    try {
      res.json(await generateDriverReply(db, parseInt(req.params.id, 10), {
        situation: req.body?.situation
      }));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/teams/:teamId/drop/:driverId', (req, res) => {
    try {
      res.json(dropDriver(db, parseInt(req.params.teamId, 10), parseInt(req.params.driverId, 10), req.body?.season ?? cur()));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/messages/thread/:id/drop-response', (req, res) => {
    const branch = req.body?.branch;
    if (!['plead', 'threaten', 'accept'].includes(branch)) return res.status(400).json({
      error: 'branch must be plead | threaten | accept'
    });
    try {
      res.json(respondToDrop(db, parseInt(req.params.id, 10), branch));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/prospects/:id/academy', (req, res) => {
    if (!req.body?.team_id) return res.status(400).json({
      error: 'team_id required'
    });
    try {
      res.json(assignToAcademy(db, parseInt(req.params.id, 10), parseInt(req.body.team_id, 10)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  return router;
}
