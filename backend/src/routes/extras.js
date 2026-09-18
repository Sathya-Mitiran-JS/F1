import { Router } from 'express';
import { generatePressConference, getPressConferences, generateForum, getForum } from '../universe/media.js';
import { setSetupBias, setRegulationEra, seedSponsors } from '../universe/extras.js';
import { anyProviderConfigured } from '../ai/provider.js';
export function extrasRouter(db) {
  const router = Router();
  const all = (q, ...p) => db.prepare(q).all(...p);
  const get = (q, ...p) => db.prepare(q).get(...p);
  router.get('/api/race/:id/press', (req, res) => res.json(getPressConferences(db, parseInt(req.params.id, 10))));
  router.post('/api/race/:id/press/:driverId', async (req, res) => {
    try {
      res.json(await generatePressConference(db, parseInt(req.params.id, 10), parseInt(req.params.driverId, 10), {
        force: req.body?.force === true
      }));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/race/:id/forum', (req, res) => res.json(getForum(db, parseInt(req.params.id, 10))));
  router.post('/api/race/:id/forum/generate', async (req, res) => {
    try {
      res.json(await generateForum(db, parseInt(req.params.id, 10)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/team/:id/sponsors', (req, res) => res.json({
    team_id: parseInt(req.params.id, 10),
    sponsors: all('SELECT * FROM sponsors WHERE team_id = ? ORDER BY revenue_base DESC', parseInt(req.params.id, 10))
  }));
  router.post('/api/sponsors/seed', (_req, res) => res.json({
    seeded: seedSponsors(db)
  }));
  router.get('/api/injuries', (_req, res) => res.json({
    injured: all(`SELECT dp.driver_id, d.name, dp.fitness, dp.injured_season, dp.injured_until_round
    FROM driver_profiles dp JOIN drivers d ON d.id = dp.driver_id WHERE dp.fitness < 100 ORDER BY dp.fitness`)
  }));
  router.post('/api/race/:id/setup', (req, res) => {
    try {
      res.json(setSetupBias(db, parseInt(req.params.id, 10), req.body?.bias));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/seasons/:year/regulation', (req, res) => {
    try {
      res.json(setRegulationEra(db, parseInt(req.params.year, 10), req.body?.era));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/farewell-tours', (_req, res) => res.json({
    drivers: all(`SELECT dp.driver_id, d.name, dp.farewell_start_season
    FROM driver_profiles dp JOIN drivers d ON d.id = dp.driver_id WHERE dp.farewell_tour = 1`)
  }));
  return router;
}
