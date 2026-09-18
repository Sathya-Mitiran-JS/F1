import { Router } from 'express';
import { computeTheme } from '../universe/profileTheme.js';
import { legacyScore, signatureTrait, circuitAffinity, careerPrediction, crossroads, mentorArcs, warRoom, teamChemistry, strategyIdentity, teamFinancials, teamLegacy, dynastyTracker, rivalryStandings, overtakeIndex, h2hProbability } from '../universe/analytics.js';
import { getOffseason, getTeamSocial, generateRivalryDocumentary, generateDriverPodcast, generateSeasonArc, generatePowerRankingShow } from '../universe/expansion2.js';
import { buildThreadMcq, pickMcqOption } from '../universe/messaging.js';
import { aiDashboard, runPrefetchOnce } from '../ai/prefetch.js';
export function expansion2Router(db) {
  const router = Router();
  const get = (q, ...p) => db.prepare(q).get(...p);
  const all = (q, ...p) => db.prepare(q).all(...p);
  const cur = () => Number((get('SELECT year FROM seasons WHERE is_current=1') ?? {}).year);
  router.get('/api/driver/:id/profile-plus', (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!get('SELECT 1 FROM drivers WHERE id=?', id)) return res.status(404).json({
      error: 'Not found'
    });
    res.json({
      theme: computeTheme(db, id),
      legacy: legacyScore(db, id),
      signature: signatureTrait(db, id),
      crossroads: crossroads(db, id),
      affinity: circuitAffinity(db, id),
      prediction: careerPrediction(db, id),
      mentor_arcs: mentorArcs(db, id),
      offseason: getOffseason(db, id),
      podcasts: all('SELECT season, transcript_json, generated_by_ai FROM driver_podcasts WHERE driver_id=? ORDER BY id DESC LIMIT 3', id).map(p => ({
        season: p.season,
        ai: !!p.generated_by_ai,
        qa: JSON.parse(p.transcript_json)
      }))
    });
  });
  router.get('/api/driver/:a/rivalry-doc/:b', async (req, res) => {
    try {
      res.json(await generateRivalryDocumentary(db, parseInt(req.params.a, 10), parseInt(req.params.b, 10)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/driver/:id/podcast', async (req, res) => {
    try {
      res.json(await generateDriverPodcast(db, parseInt(req.params.id, 10)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/team/:id/profile-plus', (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!get('SELECT 1 FROM teams WHERE id=?', id)) return res.status(404).json({
      error: 'Not found'
    });
    const staff = get('SELECT * FROM team_staff WHERE team_id=?', id);
    res.json({
      war_room: warRoom(db, id),
      legacy: teamLegacy(db, id),
      chemistry: teamChemistry(db, id),
      strategy_identity: strategyIdentity(db, id),
      financials: teamFinancials(db, id),
      staff: staff || null,
      social: getTeamSocial(db, id)
    });
  });
  router.post('/api/messages/thread/:id/mcq', (req, res) => {
    try {
      res.json(buildThreadMcq(db, parseInt(req.params.id, 10)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/messages/thread/:id/choose', (req, res) => {
    if (!req.body?.option) return res.status(400).json({
      error: 'option required'
    });
    try {
      res.json(pickMcqOption(db, parseInt(req.params.id, 10), req.body.option));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/race/:id/pitwall', (req, res) => {
    const id = parseInt(req.params.id, 10);
    const w = get('SELECT sim_details, season_id FROM race_weekends rw WHERE id=?', id);
    let notes = [];
    try {
      notes = JSON.parse(w?.sim_details || '{}').strategy_notes || [];
    } catch {}
    const yr = get('SELECT year FROM seasons WHERE id=?', w?.season_id)?.year;
    const drivers = all(`SELECT d.name, sr.grid_position gp, sr.finishing_position fp, sr.dnf,
        (SELECT COUNT(*) FROM lap_data ld WHERE ld.race_weekend_id=? AND ld.driver_id=sr.driver_id AND ld.pit_stop=1) stops
      FROM session_results sr JOIN drivers d ON d.id=sr.driver_id WHERE sr.race_weekend_id=? AND sr.session_type='race' ORDER BY sr.finishing_position`, id, id).map(r => ({
      name: r.name,
      stops: r.stops,
      grid: r.gp,
      finish: r.fp,
      verdict: r.dnf ? 'retired' : r.gp != null && r.fp != null ? r.gp - r.fp >= 2 ? 'strategy paid off' : r.gp - r.fp <= -2 ? 'strategy backfired' : 'held station' : '—'
    }));
    res.json({
      race_weekend_id: id,
      season: yr,
      strategy_calls: notes,
      drivers
    });
  });
  router.get('/api/race/:id/highlight-reel', (req, res) => {
    const id = parseInt(req.params.id, 10);
    const rows = all('SELECT * FROM race_highlights WHERE race_weekend_id=? ORDER BY importance DESC, id LIMIT 8', id);
    res.json({
      race_weekend_id: id,
      reel: rows
    });
  });
  router.get('/api/meta/overtake-index', (_req, res) => res.json({
    circuits: overtakeIndex(db)
  }));
  router.get('/api/season/:year/arc', async (req, res) => {
    const yr = parseInt(req.params.year, 10);
    const stored = get('SELECT label, framing FROM season_arcs WHERE season=?', yr);
    if (stored) return res.json(stored);
    try {
      res.json(await generateSeasonArc(db, yr));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/season/:year/rivalry-standings', (req, res) => res.json({
    season: parseInt(req.params.year, 10),
    rivalries: rivalryStandings(db, parseInt(req.params.year, 10))
  }));
  router.get('/api/meta/dynasties', (_req, res) => res.json({
    dynasties: dynastyTracker(db)
  }));
  router.get('/api/season/:year/awards-ceremony', (req, res) => {
    const yr = parseInt(req.params.year, 10);
    const awards = all('SELECT award_key, award_name, category, winner_name, explanation, driver_id, team_id FROM season_awards WHERE season=? ORDER BY CASE category WHEN \'official\' THEN 0 WHEN \'performance\' THEN 1 ELSE 2 END, id', yr);
    res.json({
      season: yr,
      ceremony: awards
    });
  });
  router.get('/api/season/:year/power-ranking', (req, res) => {
    const yr = parseInt(req.params.year, 10);
    const row = get('SELECT round_number, body FROM power_ranking_shows WHERE season=? ORDER BY round_number DESC LIMIT 1', yr);
    if (row) return res.json(row);
    const lastRound = get(`SELECT MAX(rw.round_number) r FROM race_weekends rw WHERE rw.season_id=(SELECT id FROM seasons WHERE year=?) AND EXISTS(SELECT 1 FROM session_results sr WHERE sr.race_weekend_id=rw.id AND sr.session_type='race')`, yr)?.r;
    if (!lastRound) return res.json({
      round_number: null,
      body: 'No races yet.'
    });
    res.json(generatePowerRankingShow(db, yr, lastRound));
  });
  router.get('/api/wiki', (req, res) => {
    const season = req.query.season ? parseInt(req.query.season, 10) : null;
    const type = req.query.type || null;
    const feed = [];
    const push = (kind, rows) => rows.forEach(r => feed.push({
      kind,
      ...r
    }));
    if (!type || type === 'news') push('news', all(`SELECT season, round_number, headline title, summary detail, source FROM news ${season ? 'WHERE season=?' : ''} ORDER BY id DESC LIMIT 200`, ...(season ? [season] : [])));
    if (!type || type === 'event') push('event', all(`SELECT season, round_number, headline title, detail, event_type FROM universe_events ${season ? 'WHERE season=?' : ''} ORDER BY id DESC LIMIT 200`, ...(season ? [season] : [])));
    if (!type || type === 'fia') push('fia', all(`SELECT season, round_number, headline title, ruling detail, kind fia_kind FROM fia_bulletins ${season ? 'WHERE season=?' : ''} ORDER BY id DESC LIMIT 100`, ...(season ? [season] : [])));
    if (!type || type === 'team_lifecycle') push('team_lifecycle', all(`SELECT season, event_type title, detail FROM team_lifecycle_events ${season ? 'WHERE season=?' : ''} ORDER BY id DESC LIMIT 50`, ...(season ? [season] : [])));
    feed.sort((a, b) => (b.season ?? 0) - (a.season ?? 0) || (b.round_number ?? 0) - (a.round_number ?? 0));
    res.json({
      count: feed.length,
      feed: feed.slice(0, 300)
    });
  });
  router.get('/api/h2h/:a/:b', (req, res) => {
    try {
      res.json(h2hProbability(db, parseInt(req.params.a, 10), parseInt(req.params.b, 10)));
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.post('/api/predictions', (req, res) => {
    const {
      race_weekend_id,
      driver_a_id,
      driver_b_id,
      predicted_id
    } = req.body ?? {};
    if (!driver_a_id || !driver_b_id || !predicted_id) return res.status(400).json({
      error: 'driver_a_id, driver_b_id, predicted_id required'
    });
    const info = db.prepare('INSERT INTO user_predictions (kind, race_weekend_id, driver_a_id, driver_b_id, predicted_id) VALUES (?,?,?,?,?)').run('h2h', race_weekend_id ?? null, driver_a_id, driver_b_id, predicted_id);
    res.json({
      ok: true,
      id: Number(info.lastInsertRowid)
    });
  });
  router.get('/api/predictions/leaderboard', (_req, res) => {
    const user = get("SELECT COUNT(*) total, SUM(correct) correct FROM user_predictions WHERE resolved=1");
    const sim = get("SELECT COUNT(*) total, SUM(correct) correct FROM sim_prediction_log");
    const pct = (c, t) => t > 0 ? Math.round(c / t * 100) : null;
    res.json({
      you: {
        resolved: user?.total ?? 0,
        correct: user?.correct ?? 0,
        accuracy_pct: pct(user?.correct ?? 0, user?.total ?? 0),
        pending: get('SELECT COUNT(*) n FROM user_predictions WHERE resolved=0')?.n ?? 0
      },
      sim: {
        resolved: sim?.total ?? 0,
        correct: sim?.correct ?? 0,
        accuracy_pct: pct(sim?.correct ?? 0, sim?.total ?? 0)
      }
    });
  });
  router.get('/api/meta/ai-dashboard', (_req, res) => res.json(aiDashboard(db)));
  router.post('/api/meta/prefetch', async (_req, res) => {
    try {
      res.json(await runPrefetchOnce(db));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  return router;
}
