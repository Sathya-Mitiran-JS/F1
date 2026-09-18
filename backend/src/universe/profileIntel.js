import { generate, hashInput } from '../ai/provider.js';
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
function h2hOverRaces(db, aId, bId) {
  const rows = all(db, `
    SELECT a.race_weekend_id, a.finishing_position afp, a.dnf adnf, a.points apts,
           b.finishing_position bfp, b.dnf bdnf, b.points bpts
    FROM session_results a
    JOIN session_results b ON b.race_weekend_id = a.race_weekend_id AND b.session_type = 'race'
    WHERE a.driver_id = ? AND b.driver_id = ? AND a.session_type = 'race'`, aId, bId);
  let aAhead = 0,
    bAhead = 0,
    aPts = 0,
    bPts = 0,
    races = 0;
  for (const r of rows) {
    races++;
    aPts += Number(r.apts || 0);
    bPts += Number(r.bpts || 0);
    const ap = r.adnf ? 999 : r.afp ?? 998;
    const bp = r.bdnf ? 999 : r.bfp ?? 998;
    if (ap < bp) aAhead++;else if (bp < ap) bAhead++;
  }
  return {
    races,
    wins: aAhead,
    losses: bAhead,
    points_for: aPts,
    points_against: bPts,
    points_margin: aPts - bPts
  };
}
export function rivalryScorecards(db, driverId) {
  const id = Number(driverId);
  const name = get(db, 'SELECT name FROM drivers WHERE id = ?', id)?.name;
  if (!name) return null;
  const mates = all(db, `
    SELECT DISTINCT o.driver_id, d.name,
           GROUP_CONCAT(DISTINCT me.season) seasons, t.name team
    FROM driver_team_history me
    JOIN driver_team_history o ON o.team_id = me.team_id AND o.season = me.season AND o.driver_id != me.driver_id
    JOIN drivers d ON d.id = o.driver_id
    JOIN teams t ON t.id = me.team_id
    WHERE me.driver_id = ?
    GROUP BY o.driver_id`, id);
  const teammates = mates.map(m => ({
    driver_id: Number(m.driver_id),
    name: m.name,
    team: m.team,
    seasons_together: String(m.seasons || '').split(',').filter(Boolean).map(Number),
    ...h2hOverRaces(db, id, Number(m.driver_id)),
    kind: 'teammate'
  })).filter(x => x.races > 0).sort((a, b) => b.races - a.races);
  const mateIds = new Set(teammates.map(t => t.driver_id));
  const rivalRows = all(db, `
    SELECT CASE WHEN driver_a_id = ? THEN driver_b_id ELSE driver_a_id END other, rel_type, tension
    FROM driver_relationships
    WHERE (driver_a_id = ? OR driver_b_id = ?) AND rel_type IN ('rivalry','conflict')`, id, id, id);
  const rivals = [];
  for (const r of rivalRows) {
    const oid = Number(r.other);
    if (mateIds.has(oid)) continue;
    const nm = get(db, 'SELECT name FROM drivers WHERE id = ?', oid)?.name;
    if (!nm) continue;
    rivals.push({
      driver_id: oid,
      name: nm,
      rel_type: r.rel_type,
      tension: r.tension,
      ...h2hOverRaces(db, id, oid),
      kind: 'rival'
    });
  }
  rivals.sort((a, b) => (b.tension ?? 0) - (a.tension ?? 0));
  return {
    driver_id: id,
    name,
    teammates,
    rivals
  };
}
export function contractHistory(db, driverId) {
  const id = Number(driverId);
  const contracts = all(db, `
    SELECT dc.start_season, dc.end_season, dc.role, dc.status, dc.salary_m, t.name team, t.id team_id
    FROM driver_contracts dc JOIN teams t ON t.id = dc.team_id
    WHERE dc.driver_id = ? ORDER BY dc.start_season, dc.end_season`, id);
  const timeline = contracts.map(c => {
    let event = 'signed';
    if (c.status === 'terminated') event = 'terminated';else if (c.status === 'expired') event = 'completed';else if (c.status === 'active') event = 'active';
    return {
      team: c.team,
      team_id: c.team_id,
      role: c.role,
      salary_m: c.salary_m,
      start_season: c.start_season,
      end_season: c.end_season,
      status: c.status,
      event
    };
  });
  const fa = get(db, 'SELECT available_free_agent, free_agent_since_season FROM driver_profiles WHERE driver_id = ?', id) ?? {};
  return {
    driver_id: id,
    contracts: timeline,
    free_agent: !!fa.available_free_agent,
    free_agent_since: fa.free_agent_since_season ?? null
  };
}
export function mediaSentimentTrend(db, driverId) {
  const id = Number(driverId);
  const rows = all(db, `
    SELECT season,
           AVG(fan_popularity) pop,
           AVG(100 - media_pressure) media_positivity,
           AVG(team_reputation) rep,
           COUNT(*) n
    FROM perception_history WHERE driver_id = ? AND season IS NOT NULL
    GROUP BY season ORDER BY season`, id);
  const trend = rows.map(r => ({
    season: r.season,
    fan_popularity: Math.round(Number(r.pop)),
    media_positivity: Math.round(Number(r.media_positivity)),
    team_reputation: Math.round(Number(r.rep)),
    samples: r.n
  }));
  const latest = get(db, 'SELECT media_verdict FROM perception_history WHERE driver_id = ? ORDER BY id DESC LIMIT 1', id);
  return {
    driver_id: id,
    trend,
    current_verdict: latest?.media_verdict ?? null
  };
}
function buildStoryFacts(db, driverId) {
  const id = Number(driverId);
  const d = get(db, 'SELECT name, nationality, date_of_birth, retired_season FROM drivers WHERE id = ?', id);
  if (!d) return null;
  const csp = get(db, 'SELECT * FROM career_stats_precomputed WHERE driver_id = ?', id) ?? {};
  const seasons = all(db, `
    SELECT s.year,
      (SELECT COUNT(*)+1 FROM (
         SELECT dth2.driver_id, SUM(sr2.points) p FROM driver_team_history dth2
         LEFT JOIN session_results sr2 ON sr2.driver_id = dth2.driver_id AND sr2.session_type IN ('race','sprint')
           AND sr2.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = s.id)
         WHERE dth2.season = s.year GROUP BY dth2.driver_id
         HAVING p > (SELECT COALESCE(SUM(sr3.points),0) FROM session_results sr3
           WHERE sr3.driver_id = ? AND sr3.session_type IN ('race','sprint')
             AND sr3.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = s.id))
      )) AS finish_rank,
      t.name team, ph.epithet, ph.season_line
    FROM seasons s
    JOIN driver_team_history dth ON dth.driver_id = ? AND dth.season = s.year
    JOIN teams t ON t.id = dth.team_id
    LEFT JOIN driver_profile_history ph ON ph.driver_id = ? AND ph.season = s.year
    WHERE s.locked = 1 ORDER BY s.year`, id, id, id);
  const achievements = all(db, "SELECT label, tier FROM achievements WHERE driver_id = ? ORDER BY CASE tier WHEN 'legendary' THEN 0 WHEN 'gold' THEN 1 WHEN 'silver' THEN 2 ELSE 3 END LIMIT 12", id);
  const cur = get(db, 'SELECT year, id FROM seasons WHERE is_current = 1');
  const curForm = cur ? get(db, `SELECT COALESCE(SUM(points),0) pts,
      SUM(CASE WHEN finishing_position=1 THEN 1 ELSE 0 END) wins,
      SUM(CASE WHEN finishing_position<=3 AND finishing_position IS NOT NULL THEN 1 ELSE 0 END) podiums
    FROM session_results WHERE driver_id=? AND session_type IN ('race','sprint')
    AND race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=?)`, id, cur.id) : {};
  const dnaSig = get(db, `SELECT (qualifying_pace+race_pace+consistency+racecraft) s FROM driver_attributes WHERE driver_id=?`, id)?.s ?? 0;
  const percSig = get(db, 'SELECT fan_popularity+media_pressure+team_reputation s FROM driver_profiles WHERE driver_id=?', id)?.s ?? 0;
  return {
    name: d.name,
    nationality: d.nationality,
    retired: d.retired_season,
    wc: Number(csp.world_championships ?? 0),
    wins: Number(csp.total_wins ?? 0),
    podiums: Number(csp.total_podiums ?? 0),
    poles: Number(csp.total_poles ?? 0),
    starts: Number(csp.total_race_starts ?? 0),
    points: Number(csp.total_points ?? 0),
    seasons: seasons.map(s => ({
      year: s.year,
      rank: s.finish_rank,
      team: s.team,
      epithet: s.epithet,
      line: s.season_line
    })),
    achievements,
    current_season: cur ? {
      year: cur.year,
      points: Number(curForm.pts ?? 0),
      wins: Number(curForm.wins ?? 0),
      podiums: Number(curForm.podiums ?? 0)
    } : null,
    _freshness: `${dnaSig}:${percSig}`
  };
}
export async function generateCareerStory(db, driverId, {
  force = false
} = {}) {
  const id = Number(driverId);
  const facts = buildStoryFacts(db, id);
  if (!facts) throw new Error('Driver not found');
  const inputHash = hashInput('story', String(id), JSON.stringify(facts));
  const existing = get(db, 'SELECT story, story_hash FROM driver_career_story WHERE driver_id = ?', id);
  if (!force && existing?.story && existing.story_hash === inputHash) {
    return {
      story: existing.story,
      cached: true
    };
  }
  const seasonLines = facts.seasons.map(s => `  ${s.year}: championship P${s.rank} with ${s.team}${s.epithet ? ` — "${s.epithet}"` : ''}${s.line ? ` (${s.line})` : ''}`).join('\n');
  const prompt = `You are a Formula 1 biographer writing the definitive career retrospective of one driver, in flowing prose (4-7 paragraphs). Plain, vivid, grounded language — the drama comes from the real arc, not hyperbole. Past tense.

ABSOLUTE FACTS — build the whole story from these and invent NO races, quotes, or numbers beyond them:
Driver: ${facts.name} (${facts.nationality})${facts.retired ? `, retired after ${facts.retired}` : ' (still racing)'}
Career: ${facts.wc} World Championship${facts.wc === 1 ? '' : 's'}, ${facts.wins} wins, ${facts.podiums} podiums, ${facts.poles} poles, ${facts.starts} starts, ${facts.points} points.
Season-by-season championship finishes:
${seasonLines || '  (no completed seasons yet)'}
Notable achievements: ${facts.achievements.map(a => a.label).join('; ') || 'none logged'}
${facts.current_season ? `Current ${facts.current_season.year} season so far: ${facts.current_season.points} points, ${facts.current_season.wins} wins, ${facts.current_season.podiums} podiums.` : ''}

RULES: Tell the career as a single connected arc — the rise, the peak seasons, the setbacks, the legacy — using ONLY the finishes and facts above. Reference specific seasons by year and their championship position/team. No bullet points, no headers. Do not mention "the facts" or this briefing.`;
  const result = await generate(db, {
    kind: 'career_story',
    refId: id,
    prompt,
    inputHash,
    force,
    maxTokens: 1400,
    temperature: 0.7
  });
  if (result.cached) return {
    story: existing?.story ?? null,
    cached: true
  };
  const story = result.text;
  db.prepare(`INSERT INTO driver_career_story (driver_id, story, story_hash, updated_at)
    VALUES (?,?,?,datetime('now'))
    ON CONFLICT(driver_id) DO UPDATE SET story = excluded.story, story_hash = excluded.story_hash, updated_at = datetime('now')`).run(id, story, inputHash);
  return {
    story,
    cached: false,
    provider: result.provider
  };
}
