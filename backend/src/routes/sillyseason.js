import { Router } from 'express';
import { runSillySeasonScouting, resetScoutingTick, driverReachOut, resolveBackgroundThreads, rebalanceGrid } from '../universe/sillyseason.js';
export function sillySeasonRouter(db) {
  const router = Router();
  const get = (q, ...p) => db.prepare(q).get(...p);
  const all = (q, ...p) => db.prepare(q).all(...p);
  const cur = () => Number((get('SELECT year FROM seasons WHERE is_current=1') ?? {}).year);
  router.post('/api/sillyseason/scout', (req, res) => {
    const season = req.body?.season ?? cur();
    const tick = req.body?.tick ?? 'manual';
    if (req.body?.force) resetScoutingTick(db, season, tick);
    try {
      res.json(runSillySeasonScouting(db, season, {
        tick
      }));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/sillyseason/resolve-background', (_req, res) => {
    try {
      res.json(resolveBackgroundThreads(db));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/sillyseason/rebalance', (req, res) => {
    try {
      res.json(rebalanceGrid(db, req.body?.season ?? cur()));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/driver/:id/follow', (req, res) => {
    const v = req.body?.follow === false ? 0 : 1;
    db.prepare('UPDATE driver_profiles SET player_engaged=? WHERE driver_id=?').run(v, parseInt(req.params.id, 10));
    res.json({
      ok: true,
      followed: !!v
    });
  });
  router.post('/api/driver/:id/reach-out', (req, res) => {
    if (!req.body?.team_id) return res.status(400).json({
      error: 'team_id required'
    });
    try {
      res.json(driverReachOut(db, parseInt(req.params.id, 10), parseInt(req.body.team_id, 10)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/sillyseason/dashboard', (_req, res) => {
    const yr = cur();
    const seats = all(`
      SELECT t.id team_id, t.name team, d.id driver_id, d.name driver,
        (SELECT MAX(end_season) FROM driver_contracts WHERE driver_id=d.id AND status='active') contract_end,
        (SELECT COUNT(*) FROM message_threads mt WHERE mt.driver_id=d.id AND mt.status='open' AND mt.kind IN ('recruitment','buyout_approach')) suitors,
        (SELECT COUNT(*) FROM message_threads mt WHERE mt.status='open' AND mt.displaced_driver_id=d.id) under_threat
      FROM driver_team_history dth JOIN teams t ON t.id=dth.team_id JOIN drivers d ON d.id=dth.driver_id
      WHERE dth.season=? AND COALESCE((SELECT status FROM team_attributes WHERE team_id=t.id),'active')!='eliminated'
      ORDER BY t.name, d.name`, yr);
    const rows = seats.map(s => {
      let status = 'safe';
      if (s.under_threat > 0) status = 'at-risk';
      if (s.suitors > 0) status = 'in-talks';
      if (s.contract_end != null && s.contract_end <= yr && s.suitors === 0) status = 'expiring';
      return {
        ...s,
        status
      };
    });
    return res.json({
      season: yr,
      seats: rows
    });
  });
  return router;
}
