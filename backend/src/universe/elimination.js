import { generate, hashInput, anyProviderConfigured } from '../ai/provider.js';
import { strHash, seededPick } from '../ai/tiering.js';
const NOTICE_THRESHOLD = 2;
const SUSTAINABLE_BUDGET = 40;
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
function currentYear(db) {
  return Number((get(db, 'SELECT year FROM seasons WHERE is_current = 1') ?? get(db, 'SELECT year FROM seasons ORDER BY year DESC LIMIT 1'))?.year);
}
function logLifecycle(db, teamId, season, type, detail) {
  db.prepare('INSERT INTO team_lifecycle_events (team_id, season, event_type, detail) VALUES (?,?,?,?)').run(Number(teamId), season, type, detail ?? null);
}
function constructorsStandings(db, year) {
  const rows = all(db, `
    SELECT t.id team_id, t.name, COALESCE(SUM(sr.points), 0) pts
    FROM teams t
    JOIN driver_team_history dth ON dth.team_id = t.id AND dth.season = ?
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
      AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?))
    GROUP BY t.id
    ORDER BY pts DESC`, year, year);
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}
function seasonProgress(db, year) {
  const s = get(db, 'SELECT id FROM seasons WHERE year=?', year);
  if (!s) return {
    done: 0,
    total: 0,
    frac: 0
  };
  const total = Number(get(db, 'SELECT COUNT(*) n FROM race_weekends WHERE season_id=?', s.id)?.n ?? 0);
  const done = Number(get(db, `SELECT COUNT(*) n FROM race_weekends rw WHERE rw.season_id=?
    AND EXISTS (SELECT 1 FROM session_results sr WHERE sr.race_weekend_id=rw.id AND sr.session_type='race')`, s.id)?.n ?? 0);
  return {
    done,
    total,
    frac: total ? done / total : 0
  };
}
export function getEliminationRecommendations(db, season) {
  const year = Number(season) || currentYear(db);
  const prog = seasonProgress(db, year);
  const includeCurrent = prog.frac >= 0.10;
  const trailing = all(db, 'SELECT year FROM seasons WHERE locked=1 AND year < ? ORDER BY year DESC LIMIT 3', year).map(r => r.year);
  const standingsByYear = {};
  for (const y of [year, ...trailing]) standingsByYear[y] = constructorsStandings(db, y);
  const curStandings = standingsByYear[year];
  const teamsList = curStandings.length ? curStandings : trailing.length ? standingsByYear[trailing[0]] : [];
  const total = teamsList.length;
  if (!total) return {
    season: year,
    grid_size: 0,
    recommendations: []
  };
  const devs = all(db, 'SELECT team_id, development_points dp, budget, status, notice_started_season FROM team_attributes').filter(t => t.status !== 'eliminated');
  const devById = new Map(devs.map(d => [d.team_id, d]));
  const devVals = devs.map(d => Number(d.dp)).sort((a, b) => a - b);
  const devMedian = devVals.length ? devVals[Math.floor(devVals.length / 2)] : 200;
  const WEIGHTS = [3, 2, 1];
  const recs = [];
  for (const t of teamsList) {
    const ta = devById.get(t.team_id) ?? {};
    const budget = Number(ta.budget ?? 70);
    const dp = Number(ta.dp ?? 200);
    const flags = [],
      evidence = [];
    let risk = 0;
    let trailNum = 0,
      trailW = 0;
    const bottomNotes = [];
    trailing.forEach((y, i) => {
      const st = standingsByYear[y];
      const row = st.find(x => x.team_id === t.team_id);
      if (!row) return;
      const n = st.length;
      const posRisk = n > 1 ? (row.rank - 1) / (n - 1) : 0;
      trailNum += posRisk * WEIGHTS[i];
      trailW += WEIGHTS[i];
      evidence.push({
        season: y,
        rank: row.rank,
        of: n,
        points: row.pts
      });
      if (row.rank > n - 3) bottomNotes.push(`P${row.rank} of ${n} in ${y}`);
    });
    const trailRisk = trailW ? trailNum / trailW : 0;
    risk += Math.round(trailRisk * 55);
    if (bottomNotes.length >= 2) {
      risk += 20;
      flags.push(`bottom-3 constructors finish in ${bottomNotes.join(' and ')}`);
    } else if (bottomNotes.length === 1) flags.push(`a recent bottom-3 finish (${bottomNotes[0]})`);
    let curRank = null,
      curPts = null;
    if (includeCurrent) {
      const row = curStandings.find(x => x.team_id === t.team_id);
      if (row) {
        curRank = row.rank;
        curPts = row.pts;
        const n = curStandings.length;
        const posRisk = n > 1 ? (row.rank - 1) / (n - 1) : 0;
        risk += Math.round(posRisk * 25 * prog.frac);
        if (row.rank > n - 2) flags.push(`currently P${row.rank} of ${n}, ${Math.round(prog.frac * 100)}% of ${year} run`);
      }
    }
    if (budget < SUSTAINABLE_BUDGET) {
      risk += 20;
      flags.push(`budget below the sustainable threshold (${budget}/100)`);
    }
    if (dp < devMedian * 0.8) {
      risk += 12;
      flags.push('development trajectory well below the grid');
    }
    if (ta.status === 'on_notice') {
      risk += 20;
      flags.push(`already on notice since ${ta.notice_started_season ?? '?'}`);
    }
    if (trailW > 0 && trailRisk < 0.4 && ta.status !== 'on_notice') risk = Math.min(risk, 15);
    recs.push({
      team_id: t.team_id,
      team: t.name,
      status: ta.status ?? 'active',
      constructors_rank: curRank,
      points: curPts,
      budget,
      development_points: Math.round(dp),
      risk_score: risk,
      season_progress_pct: Math.round(prog.frac * 100),
      current_season_counted: includeCurrent,
      trailing_evidence: evidence,
      eligible_for_elimination: ta.status === 'on_notice' && ta.notice_started_season != null && year >= Number(ta.notice_started_season) + (NOTICE_THRESHOLD - 1),
      reason: flags.length ? `${t.name} — ${flags.join('; ')}.` : `${t.name} — strong recent record, no sustained decline. Safe.`
    });
  }
  recs.sort((a, b) => b.risk_score - a.risk_score);
  return {
    season: year,
    grid_size: total,
    notice_threshold: NOTICE_THRESHOLD,
    season_progress_pct: Math.round(prog.frac * 100),
    current_season_counted: includeCurrent,
    basis: includeCurrent ? `trailing ${trailing.length} season(s) + ${Math.round(prog.frac * 100)}% of ${year}` : `trailing ${trailing.length} completed season(s) only (${year} too early to count)`,
    recommendations: recs
  };
}
export function placeOnNotice(db, teamId, season) {
  const year = Number(season) || currentYear(db);
  const ta = get(db, 'SELECT status FROM team_attributes WHERE team_id = ?', Number(teamId));
  if (!ta) throw new Error('Team has no attributes row');
  if (ta.status === 'eliminated') throw new Error('Team is already eliminated');
  if (ta.status === 'on_notice') return {
    ok: true,
    already: true,
    status: 'on_notice'
  };
  const name = get(db, 'SELECT name FROM teams WHERE id = ?', Number(teamId))?.name;
  db.prepare("UPDATE team_attributes SET status = 'on_notice', notice_started_season = ? WHERE team_id = ?").run(year, Number(teamId));
  logLifecycle(db, teamId, year, 'on_notice', `Placed on notice in ${year}`);
  db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, team_id)
    VALUES (?,?,?,?,?,?,?)`).run(year, 'formula1', 'controversy', `${name} placed on notice over their long-term future`, `The commercial rights holder has formally warned ${name} that their place on the grid is under review. Results and financial footing over the coming seasons will decide whether they survive.`, 4, Number(teamId));
  return {
    ok: true,
    status: 'on_notice',
    notice_started_season: year
  };
}
export function clearNotice(db, teamId, season) {
  const year = Number(season) || currentYear(db);
  const ta = get(db, 'SELECT status FROM team_attributes WHERE team_id = ?', Number(teamId));
  if (!ta || ta.status !== 'on_notice') return {
    ok: true,
    already: true
  };
  const name = get(db, 'SELECT name FROM teams WHERE id = ?', Number(teamId))?.name;
  db.prepare("UPDATE team_attributes SET status = 'active', notice_started_season = NULL WHERE team_id = ?").run(Number(teamId));
  logLifecycle(db, teamId, year, 'notice_cleared', `Notice lifted in ${year}`);
  db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, team_id)
    VALUES (?,?,?,?,?,?,?)`).run(year, 'formula1', 'championship', `${name} come off probation — grid place secured`, `After a turnaround in form and finances, ${name} have been taken off notice. Their long-term future on the grid is safe, for now.`, 3, Number(teamId));
  return {
    ok: true,
    status: 'active'
  };
}
export function eliminateTeam(db, teamId, season, {
  force = false
} = {}) {
  const year = Number(season) || currentYear(db);
  const tid = Number(teamId);
  const ta = get(db, 'SELECT * FROM team_attributes WHERE team_id = ?', tid);
  const team = get(db, 'SELECT id, name FROM teams WHERE id = ?', tid);
  if (!ta || !team) throw new Error('Unknown team');
  if (ta.status === 'eliminated') return {
    ok: true,
    already: true,
    team: team.name
  };
  if (!force) {
    const eligible = ta.status === 'on_notice' && ta.notice_started_season != null && year >= Number(ta.notice_started_season) + (NOTICE_THRESHOLD - 1);
    if (!eligible) {
      throw new Error(ta.status !== 'on_notice' ? `${team.name} must be placed on notice before they can be eliminated.` : `${team.name} have not been on notice long enough (need ${NOTICE_THRESHOLD} seasons; on notice since ${ta.notice_started_season}).`);
    }
  }
  const racedThisYear = get(db, `SELECT 1 FROM session_results sr
    JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = ?
    WHERE dth.team_id = ? AND sr.session_type = 'race'
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?)) LIMIT 1`, year, tid, year);
  const effectiveFrom = racedThisYear ? year + 1 : year;
  const seatRows = all(db, 'SELECT DISTINCT driver_id FROM driver_team_history WHERE team_id = ? AND season >= ?', tid, effectiveFrom);
  const released = seatRows.map(r => Number(r.driver_id));
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE team_attributes SET status = 'eliminated', eliminated_season = ? WHERE team_id = ?").run(year, tid);
    db.prepare(`UPDATE driver_contracts SET status = 'terminated'
      WHERE team_id = ? AND status = 'active' AND end_season >= ?`).run(tid, effectiveFrom);
    db.prepare('DELETE FROM driver_team_history WHERE team_id = ? AND season >= ?').run(tid, effectiveFrom);
    const faIns = db.prepare('UPDATE driver_profiles SET available_free_agent = 1, free_agent_since_season = ? WHERE driver_id = ?');
    for (const did of released) {
      const stillSeated = get(db, 'SELECT 1 FROM driver_team_history WHERE driver_id = ? AND season = ?', did, effectiveFrom);
      if (!stillSeated) faIns.run(effectiveFrom, did);
    }
    logLifecycle(db, tid, year, 'eliminated', `Eliminated effective ${effectiveFrom}; ${released.length} drivers released to free agency.`);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  const gridNow = get(db, `SELECT COUNT(DISTINCT team_id) n FROM driver_team_history WHERE season = ?`, effectiveFrom)?.n ?? 0;
  const seed = strHash(team.name) + year;
  const openers = [`The grid is losing a name: ${team.name} will fold from ${effectiveFrom}.`, `It's the end of the road for ${team.name}, who exit Formula 1 from ${effectiveFrom}.`, `${team.name} have been struck off the entry list, their Formula 1 story ending in ${year}.`];
  const fallbackSummary = `${seededPick(openers, seed)} A run of poor results and an unsustainable budget have caught up with the team. Their ${released.length} drivers are now free agents, and the grid shrinks to ${gridNow} teams from ${effectiveFrom}. The team's record — every race, podium and title they won — remains in the history books.`;
  const newsInfo = db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id)
    VALUES (?,?,?,?,?,?,?,?)`).run(year, 'formula1', 'controversy', `${team.name} to leave Formula 1 — grid down to ${gridNow} teams`, fallbackSummary, 5, JSON.stringify(released), tid);
  const newsId = Number(newsInfo.lastInsertRowid);
  if (anyProviderConfigured()) {
    enrichEliminationNews(db, {
      teamId: tid,
      teamName: team.name,
      year,
      effectiveFrom,
      released,
      gridNow,
      newsId
    }).catch(e => console.error('[elimination] enrich failed:', e.message));
  }
  return {
    ok: true,
    team: team.name,
    effective_from: effectiveFrom,
    drivers_released: released,
    grid_now: gridNow
  };
}
async function enrichEliminationNews(db, {
  teamId,
  teamName,
  year,
  effectiveFrom,
  released,
  gridNow,
  newsId
}) {
  const releasedNames = released.map(id => get(db, 'SELECT name FROM drivers WHERE id = ?', id)?.name).filter(Boolean);
  const ta = get(db, 'SELECT budget, development_points FROM team_attributes WHERE team_id = ?', teamId) ?? {};
  const standings = constructorsStandings(db, year).find(r => r.team_id === teamId);
  const titles = get(db, `SELECT COUNT(*) n FROM season_awards WHERE award_key = 'constructors_champion' AND team_id = ?`, teamId)?.n ?? 0;
  const prompt = `You are an F1 reporter writing a 180-220 word news story announcing that a team is leaving the grid. Write in plain, everyday language, past/'present-of-record' tense, no hype clichés.

ABSOLUTE FACTS — use ONLY these; invent no results, quotes, numbers, or incidents beyond them:
- Team folding: ${teamName}
- Announced in season: ${year}; takes effect from season ${effectiveFrom}
- Final constructors' position in ${year}: P${standings?.rank ?? '?'} with ${standings?.pts ?? 0} points
- Budget rating: ${Number(ta.budget ?? 0)}/100 (below the sustainable threshold)
- Drivers released to free agency: ${releasedNames.join(', ') || 'none listed'}
- Grid shrinks to ${gridNow} teams from ${effectiveFrom}
- The team's historical record stays intact in the record books${titles ? ` (including ${titles} constructors' title${titles > 1 ? 's' : ''})` : ''}

RULES: State only the facts above. You may add sober contextual framing (financial pressure, the human cost for staff and drivers) but NO invented events. Do not use bullet points or headers — flowing prose only. Do not mention "the facts" or this briefing.`;
  const result = await generate(db, {
    kind: 'team_elimination',
    refId: teamId,
    prompt,
    inputHash: hashInput('elim', String(teamId), String(effectiveFrom), releasedNames.join(',')),
    maxTokens: 900,
    temperature: 0.6
  });
  if (!result.cached && result.text) {
    db.prepare('UPDATE news SET summary = ? WHERE id = ?').run(result.text, newsId);
  }
}
export function listReentryCandidates(db) {
  const cur = currentYear(db);
  return all(db, `SELECT t.id team_id, t.name, t.color_primary, ta.eliminated_season, ta.development_points, ta.budget
    FROM team_attributes ta JOIN teams t ON t.id = ta.team_id
    WHERE ta.status = 'eliminated' AND ta.can_reenter = 1`).map(t => ({
    ...t,
    earliest_season: cur + 1,
    suggested_fee: Math.round(60 + Number(t.development_points ?? 150) * 0.15)
  }));
}
export function reenterTeam(db, teamId, fee, season, {
  makeRookie
}) {
  const tid = Number(teamId);
  const ta = get(db, 'SELECT * FROM team_attributes WHERE team_id = ?', tid);
  const team = get(db, 'SELECT id, name, color_primary, country FROM teams WHERE id = ?', tid);
  if (!ta || ta.status !== 'eliminated') throw new Error('Team is not an eliminated re-entry candidate');
  if (ta.can_reenter !== 1) throw new Error('This team is not permitted to re-enter');
  const startSeason = Number(season) || currentYear(db) + 1;
  db.exec('BEGIN');
  try {
    const dev = Math.max(150, Number(ta.development_points ?? 150) * 0.9 + Math.round(fee / 5));
    db.prepare(`UPDATE team_attributes SET status = 'active', eliminated_season = NULL,
      notice_started_season = NULL, development_points = ?, morale = 60,
      budget = ?, performance_delta = 0.4 WHERE team_id = ?`).run(Math.round(dev), Math.min(100, Math.round(Number(ta.budget ?? 45) + fee / 20)), tid);
    const nat = team.country || 'International';
    const r1 = makeRookie(db, tid, nat, startSeason, 1);
    const r2 = makeRookie(db, tid, nat, startSeason, 2);
    logLifecycle(db, tid, startSeason, 'reentered', `Re-admitted from ${startSeason} for a $${Math.round(fee)}M fee.`);
    db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id)
      VALUES (?,?,?,?,?,?,?,?)`).run(currentYear(db), 'formula1', 'transfer_rumor', `${team.name} return to Formula 1 from ${startSeason}`, `A comeback: ${team.name}, who left the grid in ${ta.eliminated_season}, have been re-admitted from ${startSeason} after committing a $${Math.round(fee)}M fee. They line up ${r1.name} and ${r2.name}. The grid grows again.`, 5, JSON.stringify([r1.id, r2.id]), tid);
    db.exec('COMMIT');
    return {
      ok: true,
      team: team.name,
      from_season: startSeason,
      drivers: [r1.name, r2.name]
    };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
export { NOTICE_THRESHOLD };
