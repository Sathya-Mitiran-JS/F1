import { Router } from 'express';
const STORY_TYPES = ['rivalry', 'feud', 'civil_war', 'redemption', 'custom'];
const EVENT_TYPES = ['controversy', 'upgrade', 'injury', 'penalty', 'contract', 'retirement', 'rookie', 'transfer', 'milestone', 'custom'];
const EVENT_TEMPLATES = {
  controversy: (d, t) => ({
    headline: `${d?.name ?? t?.name} at the centre of a paddock storm`,
    detail: `Stewards' documents, leaked radio and a frosty press conference — ${d?.name ?? t?.name} spends the week denying everything.`
  }),
  injury: d => ({
    headline: `${d?.name} carrying an injury into the next round`,
    detail: `A training incident leaves ${d?.name} managing pain through the weekend. The team insists there is no question of missing the race.`
  }),
  penalty: d => ({
    headline: `Grid penalty for ${d?.name}`,
    detail: `Component changes beyond the allocation hand ${d?.name} a grid drop at the next round.`
  }),
  contract: (d, t) => ({
    headline: `Contract stand-off between ${d?.name} and ${t?.name ?? 'the team'}`,
    detail: `Negotiations stall over length and status. Rival team principals suddenly very complimentary about ${d?.name} in interviews.`
  }),
  retirement: d => ({
    headline: `${d?.name} hints at retirement`,
    detail: `"There is a life after racing" — five words from ${d?.name} that set every paddock rumour mill spinning.`
  }),
  rookie: d => ({
    headline: `${d?.name} tipped as the breakout star`,
    detail: `Junior category dominance and blistering test pace — the paddock agrees ${d?.name} is the name to watch.`
  })
};
export function directorRouter(db) {
  const router = Router();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const parseJson = (s, fb) => {
    try {
      return s ? JSON.parse(s) : fb;
    } catch {
      return fb;
    }
  };
  router.get('/api/director/storylines', (req, res) => {
    const status = req.query.status;
    const rows = status ? all('SELECT * FROM storylines WHERE status = ? ORDER BY id DESC', String(status)) : all("SELECT * FROM storylines ORDER BY status = 'active' DESC, id DESC");
    res.json(rows.map(r => ({
      ...r,
      drivers: parseJson(r.drivers_json, []).map(id => get('SELECT id, name FROM drivers WHERE id = ?', id)).filter(Boolean),
      teams: parseJson(r.teams_json, []).map(id => get('SELECT id, name FROM teams WHERE id = ?', id)).filter(Boolean)
    })));
  });
  router.post('/api/director/storylines', (req, res) => {
    const {
      title,
      story_type,
      description,
      driver_ids,
      team_ids
    } = req.body ?? {};
    if (!title) return res.status(400).json({
      error: 'title required'
    });
    const type = STORY_TYPES.includes(story_type) ? story_type : 'custom';
    const cur = get('SELECT year FROM seasons WHERE is_current = 1');
    const r = run(`
      INSERT INTO storylines (title, story_type, status, season_start, description, drivers_json, teams_json, updated_at)
      VALUES (?,?,'active',?,?,?,?,datetime('now'))
    `, title, type, cur ? Number(cur.year) : null, description ?? null, JSON.stringify((driver_ids ?? []).map(Number)), JSON.stringify((team_ids ?? []).map(Number)));
    if (cur) {
      run(`INSERT INTO universe_events (season, event_type, headline, detail) VALUES (?,?,?,?)`, Number(cur.year), 'milestone', `Storyline: ${title}`, description ?? null);
    }
    res.json({
      ok: true,
      id: Number(r.lastInsertRowid)
    });
  });
  router.patch('/api/director/storylines/:id', (req, res) => {
    const id = parseInt(req.params.id, 10);
    const story = get('SELECT * FROM storylines WHERE id = ?', id);
    if (!story) return res.status(404).json({
      error: 'Storyline not found'
    });
    const {
      status,
      description,
      title
    } = req.body ?? {};
    const cur = get('SELECT year FROM seasons WHERE is_current = 1');
    run(`
      UPDATE storylines SET
        title = COALESCE(?, title),
        description = COALESCE(?, description),
        status = COALESCE(?, status),
        season_resolved = CASE WHEN ? = 'resolved' THEN ? ELSE season_resolved END,
        updated_at = datetime('now')
      WHERE id = ?
    `, title ?? null, description ?? null, status ?? null, status ?? '', cur ? Number(cur.year) : null, id);
    res.json({
      ok: true
    });
  });
  router.delete('/api/director/storylines/:id', (req, res) => {
    run('DELETE FROM storylines WHERE id = ?', parseInt(req.params.id, 10));
    res.json({
      ok: true
    });
  });
  router.post('/api/director/events', (req, res) => {
    const {
      event_type,
      driver_id,
      team_id,
      headline,
      detail,
      round_number
    } = req.body ?? {};
    const type = EVENT_TYPES.includes(event_type) ? event_type : 'custom';
    const cur = get('SELECT year FROM seasons WHERE is_current = 1');
    if (!cur) return res.status(400).json({
      error: 'No current season'
    });
    const driver = driver_id ? get('SELECT id, name FROM drivers WHERE id = ?', Number(driver_id)) : null;
    const team = team_id ? get('SELECT id, name FROM teams WHERE id = ?', Number(team_id)) : null;
    let h = headline,
      dt = detail;
    if (!h && EVENT_TEMPLATES[type]) {
      const tpl = EVENT_TEMPLATES[type](driver, team);
      h = tpl.headline;
      dt = dt ?? tpl.detail;
    }
    if (!h) return res.status(400).json({
      error: 'headline required (no template for this event type without one)'
    });
    const r = run(`
      INSERT INTO universe_events (season, round_number, event_type, headline, detail, driver_id, team_id)
      VALUES (?,?,?,?,?,?,?)
    `, Number(cur.year), round_number ?? null, type, h, dt ?? null, driver ? Number(driver.id) : null, team ? Number(team.id) : null);
    res.json({
      ok: true,
      id: Number(r.lastInsertRowid),
      headline: h
    });
  });
  router.delete('/api/director/events/:id', (req, res) => {
    run('DELETE FROM universe_events WHERE id = ?', parseInt(req.params.id, 10));
    res.json({
      ok: true
    });
  });
  return router;
}
