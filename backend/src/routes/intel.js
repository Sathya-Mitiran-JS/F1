import { Router } from 'express';
import { rivalryScorecards, contractHistory, mediaSentimentTrend, generateCareerStory } from '../universe/profileIntel.js';
import { teamCompare, generateTeamEpithets } from '../universe/teamIdentity.js';
import { anyProviderConfigured } from '../ai/provider.js';
export function intelRouter(db) {
  const router = Router();
  const get = (q, ...p) => db.prepare(q).get(...p);
  const cur = () => Number((get('SELECT year FROM seasons WHERE is_current = 1') ?? {}).year);
  router.get('/api/driver/:id/intel', (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!get('SELECT 1 FROM drivers WHERE id = ?', id)) return res.status(404).json({
      error: 'Driver not found'
    });
    res.json({
      rivalry_scorecards: rivalryScorecards(db, id),
      contract_history: contractHistory(db, id),
      media_sentiment: mediaSentimentTrend(db, id)
    });
  });
  router.get('/api/driver/:id/story', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!anyProviderConfigured()) {
      const stored = get('SELECT story FROM driver_career_story WHERE driver_id = ?', id);
      return res.json({
        driver_id: id,
        story: stored?.story ?? null,
        cached: true,
        note: stored?.story ? 'Using cached story (No AI configured)' : 'No AI provider configured'
      });
    }
    try {
      const r = await generateCareerStory(db, id);
      res.json({
        driver_id: id,
        story: r.story,
        cached: r.cached,
        provider: r.provider
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/driver/:id/story/regenerate', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!anyProviderConfigured()) return res.status(500).json({
      error: 'No AI provider configured'
    });
    try {
      const r = await generateCareerStory(db, id, {
        force: req.body?.force === true
      });
      res.json({
        driver_id: id,
        ...r
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/team/:id/compare/:rivalId', (req, res) => {
    const cmp = teamCompare(db, parseInt(req.params.id, 10), parseInt(req.params.rivalId, 10));
    if (!cmp) return res.status(404).json({
      error: 'Team(s) not found'
    });
    res.json(cmp);
  });
  router.post('/api/teams/epithets', async (req, res) => {
    try {
      res.json(await generateTeamEpithets(db, req.body?.season ?? cur(), {
        force: req.body?.force === true
      }));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  return router;
}
