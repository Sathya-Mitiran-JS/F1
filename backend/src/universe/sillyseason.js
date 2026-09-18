import { createThread, addMessage, buildThreadMcq } from './messaging.js';
import { marketValue, teamStrength, isDriverProtected } from './negotiations.js';
import { applyDiscreteEffect } from './perception.js';
import { checkContract } from './contractGuard.js';
function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
const curYear = db => Number((get(db, 'SELECT year FROM seasons WHERE is_current = 1') ?? {}).year);
function pursuitCapacity(prestige) {
  return prestige === 'Championship contender' ? 3 : prestige === 'Podium threat' ? 2 : 1;
}
function needsThreshold(prestige) {
  return {
    'Championship contender': 30,
    'Podium threat': 20,
    'Upper midfield': 12,
    'Midfield': 8,
    'Backmarker': 4
  }[prestige] ?? 12;
}
export function fitFactor(db, teamId, candidateId) {
  const ta = get(db, 'SELECT engine_reliability er, gearbox_reliability gr, electronics_reliability el, aero, strategy FROM team_attributes WHERE team_id=?', teamId) ?? {};
  const a = get(db, 'SELECT qualifying_pace qp, race_pace rp, wet_weather wet, mechanical_sympathy ms, consistency con FROM driver_attributes WHERE driver_id=?', candidateId) ?? {};
  let fit = 0;
  const rel = (Number(ta.er ?? 88) + Number(ta.gr ?? 90) + Number(ta.el ?? 92)) / 3;
  if (rel < 85 && Number(a.ms ?? 75) >= 82) fit += 6;
  if (Number(ta.aero ?? 75) < 78 && Number(a.qp ?? 75) >= 85) fit += 4;
  if (Number(a.wet ?? 75) >= 85) fit += 2;
  if (Number(a.con ?? 75) >= 85) fit += 2;
  return fit;
}
const round1 = v => Math.round(v * 10) / 10;
function teamContext(db, teamId, cur) {
  const {
    strength,
    prestige
  } = teamStrength(db, teamId);
  const budget = Number(get(db, 'SELECT budget FROM team_attributes WHERE team_id=?', teamId)?.budget ?? 70);
  const rows = all(db, `SELECT dth.team_id, COALESCE(SUM(sr.points),0) pts FROM driver_team_history dth
    LEFT JOIN session_results sr ON sr.driver_id=dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))
    WHERE dth.season=? GROUP BY dth.team_id ORDER BY pts DESC`, cur, cur);
  const rank = rows.findIndex(r => Number(r.team_id) === Number(teamId)) + 1;
  const titles = Number(get(db, `SELECT COUNT(*) n FROM season_awards WHERE award_key='constructors_champion' AND team_id=?`, teamId)?.n ?? 0);
  return {
    strength,
    prestige,
    budget,
    rank: rank || null,
    of: rows.length,
    titles
  };
}
export function computeOffer(db, teamId, candidateId, cur, {
  isRetention = false,
  gap = 0
} = {}) {
  const mv = marketValue(db, candidateId);
  const base = mv * 0.5 + 5;
  const ctx = teamContext(db, teamId, cur);
  const wealth = clamp((ctx.budget - 62) / 38, -0.3, 1);
  const desire = isRetention ? 0.72 : clamp(gap / 60, 0.08, 1);
  const flavour = (hash(teamId * 131 + candidateId) % 100 / 100 - 0.5) * 0.12;
  const loyalty = isRetention ? 0.12 : 0;
  const premium = 0.9 + wealth * 0.18 + desire * 0.45 + flavour + loyalty;
  const salary = round1(base * Math.max(0.8, premium));
  const years = ctx.prestige === 'Championship contender' ? 4 : ctx.prestige === 'Podium threat' ? 3 : 2 + (desire > 0.6 ? 1 : 0);
  const role = isRetention || desire >= 0.78 || ctx.prestige === 'Backmarker' ? 'Team Leader' : ctx.strength >= 82 ? 'Co-Lead (alongside a star)' : 'Race Driver';
  const pitch = isRetention ? `We built this team around you — stay and we finish the job together.` : ctx.prestige === 'Championship contender' ? `We're fighting for titles${ctx.rank ? ` — P${ctx.rank} in the constructors this year` : ''}. Come and win with us.` : desire >= 0.75 ? `We are ALL IN on you — the difference between the midfield and the podium.` : ctx.budget >= 85 ? `We've got the resources and the ambition, and the money reflects how serious we are.` : ctx.prestige === 'Backmarker' ? `We're rebuilding, and we want you to lead it. A blank canvas, and it's yours.` : `A genuine project on the up. We think you're the piece we're missing.`;
  return {
    team_id: teamId,
    salary,
    years,
    role,
    prestige: ctx.prestige,
    strength: ctx.strength,
    budget: ctx.budget,
    rank: ctx.rank,
    titles: ctx.titles,
    desire: Math.round(desire * 100),
    is_retention: isRetention,
    pitch,
    push: Math.round(salary * 1.22),
    demand: Math.round(salary * 1.32)
  };
}
export function buildCourtshipFacts(db, teamId, candidateId, incumbentId, cur, opts = {}) {
  const team = get(db, 'SELECT name FROM teams WHERE id=?', teamId)?.name;
  const cand = get(db, 'SELECT name FROM drivers WHERE id=?', candidateId)?.name;
  const c = get(db, `SELECT dc.end_season, dc.salary_m, t.name team FROM driver_contracts dc LEFT JOIN teams t ON t.id=dc.team_id
    WHERE dc.driver_id=? AND dc.status='active' ORDER BY dc.end_season DESC LIMIT 1`, candidateId);
  const perf = get(db, `SELECT COALESCE(SUM(points),0) pts,
      SUM(CASE WHEN finishing_position<=3 AND finishing_position IS NOT NULL THEN 1 ELSE 0 END) podiums
    FROM session_results WHERE driver_id=? AND session_type IN ('race','sprint')
    AND race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id=(SELECT id FROM seasons WHERE year=?))`, candidateId, cur) ?? {};
  const ta = get(db, 'SELECT engine_reliability er, gearbox_reliability gr, electronics_reliability el FROM team_attributes WHERE team_id=?', teamId) ?? {};
  const rel = Math.round((Number(ta.er ?? 88) + Number(ta.gr ?? 90) + Number(ta.el ?? 92)) / 3);
  const need = rel < 85 ? 'reliability has cost us races' : 'we need more raw pace at the front';
  return {
    team,
    candidate: cand,
    candidate_contract_end: c?.end_season ?? null,
    candidate_current_team: c?.team ?? null,
    candidate_salary_m: c?.salary_m ?? null,
    candidate_free_agent: !c,
    candidate_points_this_season: Number(perf.pts ?? 0),
    candidate_podiums_this_season: Number(perf.podiums ?? 0),
    team_reliability: rel,
    team_need: need,
    incumbent: incumbentId ? get(db, 'SELECT name FROM drivers WHERE id=?', incumbentId)?.name : null,
    market_value: marketValue(db, candidateId),
    target_season: cur + 1,
    offer: computeOffer(db, teamId, candidateId, cur, {
      isRetention: !!opts.isRetention,
      gap: Number(opts.gap ?? 0)
    })
  };
}
function openingMessage(f) {
  const o = f.offer || {};
  const situation = f.candidate_free_agent ? `You're a free agent` : `You're on a deal at ${f.candidate_current_team} through ${f.candidate_contract_end}`;
  const success = o.titles ? ` We know what it takes — ${o.titles} constructors' title${o.titles > 1 ? 's' : ''} in the cabinet.` : o.rank ? ` We sit P${o.rank} in the constructors right now.` : '';
  return `${f.candidate}, it's ${f.team}. ${o.pitch || ''}${success} ${f.candidate_points_this_season} points this season — you've earned a real look. ${situation}; here's our offer for ${f.target_season}: $${o.salary}M a year over ${o.years} years as ${o.role}. Interested?`;
}
function activePursuits(db, teamId) {
  return Number(get(db, `SELECT COUNT(*) n FROM message_threads WHERE team_id=? AND status='open' AND kind IN ('recruitment','buyout_approach')`, teamId)?.n ?? 0);
}
function threadExists(db, teamId, driverId) {
  return !!get(db, `SELECT 1 FROM message_threads WHERE team_id=? AND driver_id=? AND status='open' AND kind IN ('recruitment','buyout_approach')`, teamId, driverId);
}
function buyoutOpeningMessage(f, b) {
  return `${f.candidate}, ${f.team} here. We know you're under contract at ${b.current_team} until ${b.end_season} — ${b.years_remaining} year${b.years_remaining > 1 ? 's' : ''} and roughly $${b.remaining_value_m}M still to run. We're prepared to pay the $${b.buyout_cost_m}M it takes to break that deal and bring you in for ${f.target_season}. ${f.candidate_podiums_this_season} podiums this season — you're worth it. Are you willing to move?`;
}
export function openCourtship(db, {
  teamId,
  candidateId,
  incumbentId,
  cur,
  kind = 'recruitment',
  buyoutCost = null,
  gap = 0
}) {
  const facts = buildCourtshipFacts(db, teamId, candidateId, incumbentId, cur, {
    gap
  });
  let opening;
  if (kind === 'buyout_approach') {
    const b = computeBuyout(db, candidateId, teamId, cur);
    facts.buyout = b;
    buyoutCost = b?.buyout_cost_m ?? buyoutCost;
    opening = b ? buyoutOpeningMessage(facts, b) : openingMessage(facts);
  } else opening = openingMessage(facts);
  const threadId = createThread(db, {
    driverId: candidateId,
    teamId,
    kind,
    season: cur
  });
  addMessage(db, {
    threadId,
    senderType: 'team',
    senderId: teamId,
    recipientId: candidateId,
    format: 'dm',
    content: opening,
    ai: false,
    season: cur
  });
  db.prepare('UPDATE message_threads SET facts_json=?, displaced_driver_id=?, target_season=?, buyout_cost=? WHERE id=?').run(JSON.stringify(facts), incumbentId ?? null, cur + 1, buyoutCost, threadId);
  buildThreadMcq(db, threadId);
  const curTeamId = get(db, 'SELECT team_id FROM driver_team_history WHERE driver_id=? AND season=? LIMIT 1', candidateId, cur)?.team_id;
  if ((kind === 'recruitment' || kind === 'buyout_approach') && curTeamId && Number(curTeamId) !== Number(teamId)) {
    try {
      openRetention(db, candidateId, curTeamId, cur);
    } catch (e) {
      console.error('[retention]', e.message);
    }
  }
  return threadId;
}
export function openRetention(db, driverId, currentTeamId, cur) {
  if (!currentTeamId) return null;
  if (get(db, `SELECT 1 FROM message_threads WHERE driver_id=? AND team_id=? AND status='open' AND kind='retention'`, driverId, currentTeamId)) return null;
  const facts = buildCourtshipFacts(db, currentTeamId, driverId, null, cur, {
    isRetention: true
  });
  const o = facts.offer;
  const threadId = createThread(db, {
    driverId,
    teamId: currentTeamId,
    kind: 'retention',
    season: cur
  });
  addMessage(db, {
    threadId,
    senderType: 'team',
    senderId: currentTeamId,
    recipientId: driverId,
    format: 'dm',
    content: `${facts.candidate}, we've seen the interest in you — and we're not letting you walk. ${o.pitch} Here's a new deal for ${cur + 1}: $${o.salary}M a year over ${o.years} years as ${o.role}. This is where you belong.`,
    ai: false,
    season: cur
  });
  db.prepare('UPDATE message_threads SET facts_json=?, target_season=? WHERE id=?').run(JSON.stringify(facts), cur + 1, threadId);
  buildThreadMcq(db, threadId);
  return threadId;
}
export function runSillySeasonScouting(db, season, {
  tick = 'advance'
} = {}) {
  const cur = Number(season) || curYear(db);
  if (get(db, 'SELECT 1 FROM scouting_done WHERE season=? AND tick=?', cur, tick)) return {
    skipped: true,
    season: cur,
    tick
  };
  const teams = all(db, `SELECT t.id, t.name FROM teams t LEFT JOIN team_attributes ta ON ta.team_id=t.id WHERE COALESCE(ta.status,'active')!='eliminated'`);
  const pool = all(db, `SELECT DISTINCT d.id, d.name,
      (SELECT MAX(end_season) FROM driver_contracts WHERE driver_id=d.id AND status='active') end_season,
      COALESCE(dp.available_free_agent,0) fa,
      (SELECT team_id FROM driver_team_history WHERE driver_id=d.id AND season=? LIMIT 1) team_id
    FROM drivers d LEFT JOIN driver_profiles dp ON dp.driver_id=d.id
    WHERE d.retired_season IS NULL`, cur).filter(d => d.fa || d.end_season != null && d.end_season <= cur).filter(d => !isDriverProtected(db, d.id, cur).protected);
  const contractedPool = all(db, `SELECT DISTINCT d.id, d.name,
      (SELECT MAX(end_season) FROM driver_contracts WHERE driver_id=d.id AND status='active') end_season,
      (SELECT team_id FROM driver_team_history WHERE driver_id=d.id AND season=? LIMIT 1) team_id
    FROM drivers d WHERE d.retired_season IS NULL`, cur).filter(d => d.end_season != null && d.end_season > cur).filter(d => !isDriverProtected(db, d.id, cur).protected);
  const created = [];
  for (const team of teams) {
    const {
      prestige
    } = teamStrength(db, team.id);
    const capacity = pursuitCapacity(prestige);
    let active = activePursuits(db, team.id);
    if (active >= capacity) continue;
    const threshold = needsThreshold(prestige);
    const seats = all(db, `SELECT dth.driver_id FROM driver_team_history dth WHERE dth.team_id=? AND dth.season=?
      AND EXISTS (SELECT 1 FROM driver_contracts dc WHERE dc.driver_id=dth.driver_id AND dc.status='active' AND dc.end_season<=?)`, team.id, cur, cur);
    if (!seats.length) continue;
    for (const seat of seats) {
      const incMV = marketValue(db, seat.driver_id);
      const ranked = pool.filter(c => c.id !== seat.driver_id && c.team_id !== team.id).map(c => ({
        id: c.id,
        name: c.name,
        gap: Math.round(marketValue(db, c.id) - incMV + fitFactor(db, team.id, c.id))
      })).filter(c => c.gap > threshold).sort((a, b) => b.gap - a.gap || a.id - b.id);
      for (const cand of ranked) {
        if (active >= capacity) break;
        if (threadExists(db, team.id, cand.id)) continue;
        const tid = openCourtship(db, {
          teamId: team.id,
          candidateId: cand.id,
          incumbentId: seat.driver_id,
          cur,
          gap: cand.gap
        });
        created.push({
          thread_id: tid,
          team: team.name,
          candidate: cand.name,
          gap: cand.gap,
          kind: 'recruitment',
          replaces: get(db, 'SELECT name FROM drivers WHERE id=?', seat.driver_id)?.name
        });
        active++;
      }
      if (active < capacity && prestige !== 'Backmarker') {
        const budget = Number(get(db, 'SELECT budget FROM team_attributes WHERE team_id=?', team.id)?.budget ?? 70);
        const buyable = contractedPool.filter(c => c.id !== seat.driver_id && c.team_id !== team.id).map(c => ({
          id: c.id,
          name: c.name,
          mv: marketValue(db, c.id),
          buyout: computeBuyout(db, c.id, team.id, cur)
        })).filter(c => c.buyout && c.mv - incMV > threshold + 8 && c.buyout.buyout_cost_m <= budget * 3.5).sort((a, b) => b.mv - a.mv || a.id - b.id);
        for (const cand of buyable) {
          if (active >= capacity) break;
          if (threadExists(db, team.id, cand.id)) continue;
          const tid = openCourtship(db, {
            teamId: team.id,
            candidateId: cand.id,
            incumbentId: seat.driver_id,
            cur,
            kind: 'buyout_approach',
            buyoutCost: cand.buyout.buyout_cost_m,
            gap: cand.mv - incMV
          });
          created.push({
            thread_id: tid,
            team: team.name,
            candidate: cand.name,
            kind: 'buyout_approach',
            buyout_cost_m: cand.buyout.buyout_cost_m,
            replaces: get(db, 'SELECT name FROM drivers WHERE id=?', seat.driver_id)?.name
          });
          active++;
        }
      }
    }
  }
  db.prepare('INSERT OR IGNORE INTO scouting_done (season, tick) VALUES (?,?)').run(cur, tick);
  return {
    season: cur,
    tick,
    threads_created: created.length,
    threads: created
  };
}
export function computeBuyout(db, candidateId, teamId, cur) {
  const c = get(db, `SELECT dc.salary_m, dc.end_season, dc.team_id, t.name team FROM driver_contracts dc LEFT JOIN teams t ON t.id=dc.team_id
    WHERE dc.driver_id=? AND dc.status='active' ORDER BY dc.end_season DESC LIMIT 1`, candidateId);
  if (!c || Number(c.end_season) <= cur) return null;
  const yearsRemaining = Math.max(1, Number(c.end_season) - cur);
  const remainingValue = Number(c.salary_m || 5) * yearsRemaining;
  const yearsMult = 1 + (yearsRemaining - 1) * 0.35;
  const candMV = marketValue(db, candidateId);
  const valueGapMult = 1 + clamp(candMV, 0, 250) / 120;
  const buyout = Math.round(remainingValue * yearsMult * valueGapMult);
  return {
    years_remaining: yearsRemaining,
    remaining_value_m: Math.round(remainingValue),
    salary_m: c.salary_m,
    end_season: c.end_season,
    current_team: c.team,
    current_team_id: c.team_id,
    buyout_cost_m: buyout
  };
}
export function buyoutWillingness(db, driverId, cur) {
  const trep = Number(get(db, 'SELECT team_reputation FROM driver_profiles WHERE driver_id=?', driverId)?.team_reputation ?? 55);
  const conf = Number(get(db, 'SELECT confidence FROM driver_confidence WHERE driver_id=? AND season=?', driverId, cur)?.confidence ?? 50);
  return clamp(0.55 - (trep - 55) / 180 - (conf - 50) / 260, 0.05, 0.85);
}
function signDriverToTeam(db, driverId, teamId, startSeason, salaryM, years, role = 'Race Driver') {
  let yrs = clamp(Number(years) || 2, 1, 5);
  const chk = checkContract(db, {
    driverId,
    startSeason,
    endSeason: startSeason + yrs - 1,
    salaryM,
    role,
    source: 'courtship'
  });
  if (!chk.ok) return {
    ok: false,
    reason: chk.reason
  };
  db.prepare(`UPDATE driver_contracts SET status='expired' WHERE driver_id=? AND status='active'`).run(driverId);
  db.prepare(`INSERT INTO driver_contracts (driver_id, team_id, start_season, end_season, role, status, salary_m)
    VALUES (?,?,?,?,?, 'active', ?) ON CONFLICT(driver_id, start_season) DO UPDATE SET
      team_id=excluded.team_id, end_season=excluded.end_season, role=excluded.role, status='active', salary_m=excluded.salary_m`).run(driverId, teamId, startSeason, startSeason + yrs - 1, role, chk.salaryM);
  const seat = get(db, 'SELECT id FROM driver_team_history WHERE driver_id=? AND season=?', driverId, startSeason);
  if (seat) db.prepare('UPDATE driver_team_history SET team_id=? WHERE id=?').run(teamId, seat.id);else db.prepare('INSERT INTO driver_team_history (driver_id, team_id, season) VALUES (?,?,?)').run(driverId, teamId, startSeason);
  db.prepare('UPDATE driver_profiles SET available_free_agent=0, free_agent_since_season=NULL WHERE driver_id=?').run(driverId);
  return {
    ok: true,
    salary_m: chk.salaryM,
    years: yrs
  };
}
const isEngaged = (db, driverId) => !!get(db, 'SELECT 1 FROM driver_profiles WHERE driver_id=? AND player_engaged=1', driverId);
function publishMoveNews(db, {
  season,
  kind,
  driverId,
  teamId,
  headline,
  summary,
  importance = 4
}) {
  db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id) VALUES (?,?,?,?,?,?,?,?)`).run(season, 'formula1', 'transfer_rumor', headline, summary, importance, JSON.stringify([driverId]), teamId ?? null);
  try {
    const nm = get(db, 'SELECT name FROM drivers WHERE id=?', driverId)?.name;
    db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id) VALUES (?,?,?,?,?,?,?,?)`).run(season, 'tabloid', 'transfer_rumor', `PADDOCK BUZZ: ${nm} — ${kind === 'signed' ? 'done deal' : 'shown the door'}`, summary, Math.max(2, importance - 1), JSON.stringify([driverId]), teamId ?? null);
  } catch {}
}
export function notifyDisplaced(db, courtshipThreadId) {
  const t = get(db, 'SELECT id, team_id, displaced_driver_id, driver_id, target_season FROM message_threads WHERE id=?', courtshipThreadId);
  if (!t || !t.displaced_driver_id) return null;
  if (get(db, `SELECT 1 FROM message_threads WHERE kind='seat_defense' AND driver_id=? AND team_id=? AND status='open'`, t.displaced_driver_id, t.team_id)) return null;
  const team = get(db, 'SELECT name FROM teams WHERE id=?', t.team_id)?.name;
  const rival = get(db, 'SELECT name FROM drivers WHERE id=?', t.driver_id)?.name;
  const cur = curYear(db);
  const threadId = createThread(db, {
    driverId: t.displaced_driver_id,
    teamId: t.team_id,
    kind: 'seat_defense',
    season: cur
  });
  addMessage(db, {
    threadId,
    senderType: 'team',
    senderId: t.team_id,
    recipientId: t.displaced_driver_id,
    format: 'dm',
    content: `We need to be straight with you. ${team} are in talks with ${rival} about your seat for ${t.target_season}. Your form will decide how this ends.`,
    ai: false,
    season: cur
  });
  db.prepare('UPDATE message_threads SET facts_json=?, target_season=? WHERE id=?').run(JSON.stringify({
    threat_from: rival,
    team,
    target_season: t.target_season
  }), t.target_season, threadId);
  buildThreadMcq(db, threadId);
  return threadId;
}
export function finalizeCourtship(db, threadId) {
  const t = get(db, 'SELECT * FROM message_threads WHERE id=?', threadId);
  if (!t || t.kind !== 'recruitment' && t.kind !== 'buyout_approach' && t.kind !== 'retention') return {
    ok: false
  };
  const cur = curYear(db);
  const startSeason = Number(t.target_season) || cur + 1;
  const isRetention = t.kind === 'retention';
  let salary,
    years = 3,
    role = 'Race Driver';
  try {
    const f = JSON.parse(t.facts_json || '{}');
    if (f.offer) {
      salary = f.offer.salary;
      years = f.offer.years || 3;
      role = f.offer.role || 'Race Driver';
    }
  } catch {}
  if (salary == null) salary = Math.round((marketValue(db, t.driver_id) * 0.5 + 5) * 10) / 10;
  const signed = signDriverToTeam(db, t.driver_id, t.team_id, startSeason, salary, years, role);
  if (!signed.ok) return {
    ok: false,
    reason: signed.reason
  };
  const driver = get(db, 'SELECT name FROM drivers WHERE id=?', t.driver_id)?.name;
  const team = get(db, 'SELECT name FROM teams WHERE id=?', t.team_id)?.name;
  db.prepare("UPDATE message_threads SET status='resolved', resolution=? WHERE id=?").run(isRetention ? 'retained' : 'signed', threadId);
  for (const other of all(db, `SELECT id FROM message_threads WHERE driver_id=? AND id!=? AND status='open' AND kind IN ('recruitment','buyout_approach','retention')`, t.driver_id, threadId)) {
    db.prepare("UPDATE message_threads SET status='resolved', resolution='lost_out' WHERE id=?").run(other.id);
    addMessage(db, {
      threadId: other.id,
      senderType: 'system',
      format: 'dm',
      content: `${driver} has ${isRetention ? `re-signed with ${team}` : `signed with ${team}`}. This approach is closed.`,
      ai: false,
      season: cur
    });
  }
  if (t.displaced_driver_id) db.prepare("UPDATE message_threads SET status='resolved', resolution='dropped' WHERE kind='seat_defense' AND driver_id=? AND team_id=? AND status='open'").run(t.displaced_driver_id, t.team_id);
  publishMoveNews(db, {
    season: cur,
    kind: isRetention ? 'retained' : 'signed',
    driverId: t.driver_id,
    teamId: t.team_id,
    importance: isRetention ? 4 : 5,
    headline: isRetention ? `${driver} stays put — new ${team} deal through ${startSeason + years - 1}` : `${driver} to join ${team} for ${startSeason}${t.buyout_cost ? ` in a $${Math.round(t.buyout_cost)}M buy-out` : ''}`,
    summary: isRetention ? `${team} have seen off the interest to keep ${driver}, who re-signs on a reported $${signed.salary_m}M a year through ${startSeason + years - 1}.` : `It's done: ${driver} signs for ${team} from ${startSeason} on a reported $${signed.salary_m}M/yr.${t.buyout_cost ? ` ${team} paid a $${Math.round(t.buyout_cost)}M fee to break the existing deal.` : ''}`
  });
  let chain = [],
    displacedId = null;
  const seats = all(db, 'SELECT driver_id FROM driver_team_history WHERE team_id=? AND season=?', t.team_id, startSeason).map(r => Number(r.driver_id));
  if (seats.length > 2) {
    const others = seats.filter(id => id !== Number(t.driver_id));
    const vulnerable = others.filter(id => !isDriverProtected(db, id, cur).protected);
    displacedId = t.displaced_driver_id && others.includes(Number(t.displaced_driver_id)) && !isDriverProtected(db, Number(t.displaced_driver_id), cur).protected ? Number(t.displaced_driver_id) : vulnerable.length ? vulnerable.map(id => ({
      id,
      mv: marketValue(db, id)
    })).sort((a, b) => a.mv - b.mv)[0].id : others.map(id => ({
      id,
      mv: marketValue(db, id)
    })).sort((a, b) => a.mv - b.mv)[0].id;
    chain = cascadeDisplacement(db, displacedId, t.team_id, startSeason, cur, 0);
  }
  return {
    ok: true,
    driver,
    team,
    start_season: startSeason,
    displaced: displacedId,
    chain
  };
}
function cascadeDisplacement(db, driverId, oldTeamId, startSeason, cur, depth) {
  const name = get(db, 'SELECT name FROM drivers WHERE id=?', driverId)?.name;
  db.prepare('DELETE FROM driver_team_history WHERE driver_id=? AND team_id=? AND season>=?').run(driverId, oldTeamId, startSeason);
  db.prepare("UPDATE driver_contracts SET status='terminated' WHERE driver_id=? AND team_id=? AND end_season>=?").run(driverId, oldTeamId, startSeason);
  db.prepare('UPDATE driver_profiles SET available_free_agent=1, free_agent_since_season=? WHERE driver_id=?').run(startSeason, driverId);
  publishMoveNews(db, {
    season: cur,
    kind: 'lost',
    driverId,
    teamId: oldTeamId,
    importance: 4,
    headline: `${name} loses their seat — on the market for ${startSeason}`,
    summary: `With the arrival confirmed, ${name} is out and now looking for a drive for ${startSeason}.`
  });
  if (depth >= 4) return [{
    driver: name,
    outcome: 'free_agent'
  }];
  const best = bestLandingSpot(db, driverId, cur);
  if (!best) return [{
    driver: name,
    outcome: 'free_agent'
  }];
  const tid = openCourtship(db, {
    teamId: best.team_id,
    candidateId: driverId,
    incumbentId: best.incumbent_id,
    cur
  });
  const entry = {
    driver: name,
    courted_by: best.team,
    replaces: best.incumbent_name
  };
  if (!isEngaged(db, driverId)) {
    const res = finalizeCourtship(db, tid);
    entry.auto_signed = res.ok ? best.team : null;
    if (res.ok && res.chain) return [entry, ...res.chain];
  } else entry.awaiting_player = true;
  return [entry];
}
function bestLandingSpot(db, driverId, cur) {
  const mv = marketValue(db, driverId);
  const teams = all(db, `SELECT t.id, t.name FROM teams t LEFT JOIN team_attributes ta ON ta.team_id=t.id WHERE COALESCE(ta.status,'active')!='eliminated'`);
  let best = null;
  for (const team of teams) {
    const seat = get(db, `SELECT dth.driver_id FROM driver_team_history dth WHERE dth.team_id=? AND dth.season=?
      AND EXISTS(SELECT 1 FROM driver_contracts dc WHERE dc.driver_id=dth.driver_id AND dc.status='active' AND dc.end_season<=?)
      AND dth.driver_id!=? LIMIT 1`, team.id, cur, cur, driverId);
    const openVacancy = Number(get(db, 'SELECT COUNT(*) n FROM driver_team_history WHERE team_id=? AND season=?', team.id, cur + 1)?.n ?? 0) < 2;
    if (!seat && !openVacancy) continue;
    const incMV = seat ? marketValue(db, seat.driver_id) : -999;
    const gap = mv - incMV;
    if (gap > (seat ? 4 : -50)) {
      if (!best || gap > best.gap) best = {
        team_id: team.id,
        team: team.name,
        incumbent_id: seat?.driver_id ?? null,
        incumbent_name: seat ? get(db, 'SELECT name FROM drivers WHERE id=?', seat.driver_id)?.name : null,
        gap
      };
    }
  }
  return best;
}
export function handleStall(db, threadId) {
  const t = get(db, 'SELECT driver_id, id FROM message_threads WHERE id=?', threadId);
  if (!t) return {
    poached: false
  };
  const rivals = all(db, `SELECT id FROM message_threads WHERE driver_id=? AND id!=? AND status='open' AND kind IN ('recruitment','buyout_approach')`, t.driver_id, threadId);
  if (!rivals.length) return {
    poached: false
  };
  const seed = hash(threadId * 131 + rivals.length);
  const chance = clamp(0.18 + rivals.length * 0.12, 0, 0.7);
  if (seed % 1000 / 1000 >= chance) return {
    poached: false,
    rivals: rivals.length
  };
  const winner = rivals[seed % rivals.length];
  const res = finalizeCourtship(db, winner.id);
  db.prepare("UPDATE message_threads SET status='resolved', resolution='too_slow' WHERE id=?").run(threadId);
  addMessage(db, {
    threadId,
    senderType: 'system',
    format: 'dm',
    content: `You waited too long — the driver has signed elsewhere while you deliberated.`,
    ai: false,
    season: curYear(db)
  });
  return {
    poached: true,
    signed_with: res.team ?? null
  };
}
export function resolveBackgroundThreads(db) {
  const cur = curYear(db);
  const open = all(db, `SELECT mt.id, mt.driver_id FROM message_threads mt WHERE mt.status='open' AND mt.kind IN ('recruitment','buyout_approach')`);
  let resolved = 0;
  for (const th of open) {
    if (isEngaged(db, th.driver_id)) continue;
    if (get(db, "SELECT status FROM message_threads WHERE id=?", th.id)?.status !== 'open') continue;
    const res = finalizeCourtship(db, th.id);
    if (res.ok) resolved++;
  }
  return {
    resolved
  };
}
export function rebalanceGrid(db, season) {
  const cur = Number(season) || curYear(db);
  const teams = all(db, `SELECT t.id, t.name FROM teams t LEFT JOIN team_attributes ta ON ta.team_id=t.id WHERE COALESCE(ta.status,'active')!='eliminated'`);
  const surplus = [],
    vacancies = [];
  for (const team of teams) {
    const seats = all(db, 'SELECT driver_id FROM driver_team_history WHERE team_id=? AND season=?', team.id, cur).map(s => {
      const isProtected = isDriverProtected(db, s.driver_id, cur - 1).protected;
      return {
        id: Number(s.driver_id),
        mv: marketValue(db, s.driver_id) + (isProtected ? 10000 : 0),
        name: get(db, 'SELECT name FROM drivers WHERE id=?', s.driver_id)?.name
      };
    }).sort((a, b) => b.mv - a.mv);
    if (seats.length > 2) {
      for (const s of seats.slice(2)) {
        db.prepare('DELETE FROM driver_team_history WHERE driver_id=? AND team_id=? AND season>=?').run(s.id, team.id, cur);
        db.prepare("UPDATE driver_contracts SET status='terminated' WHERE driver_id=? AND team_id=? AND end_season>=?").run(s.id, team.id, cur);
        db.prepare('UPDATE driver_profiles SET available_free_agent=1, free_agent_since_season=? WHERE driver_id=?').run(cur, s.id);
        surplus.push({
          ...s,
          fromTeamId: team.id,
          fromTeam: team.name
        });
      }
    } else if (seats.length < 2) vacancies.push({
      teamId: team.id,
      teamName: team.name,
      need: 2 - seats.length
    });
  }
  surplus.sort((a, b) => b.mv - a.mv);
  const moves = [];
  for (const vac of vacancies) {
    for (let n = 0; n < vac.need; n++) {
      const d = surplus.shift();
      if (!d) break;
      const offer = computeOffer(db, vac.teamId, d.id, cur, {
        gap: 45
      });
      const facts = buildCourtshipFacts(db, vac.teamId, d.id, null, cur, {
        gap: 45
      });
      facts.target_season = cur;
      const threadId = createThread(db, {
        driverId: d.id,
        teamId: vac.teamId,
        kind: 'recruitment',
        season: cur
      });
      addMessage(db, {
        threadId,
        senderType: 'team',
        senderId: vac.teamId,
        recipientId: d.id,
        format: 'dm',
        season: cur,
        content: `${d.name}, ${vac.teamName} here — we have a seat open for ${cur} and you're available after leaving ${d.fromTeam}. Our offer: $${offer.salary}M a year over ${offer.years} years as ${offer.role}.`
      });
      addMessage(db, {
        threadId,
        senderType: 'driver',
        senderId: d.id,
        format: 'dm',
        season: cur,
        content: `${vac.teamName} moved fast and the terms are right — I'm in for ${cur}.`
      });
      const signed = signDriverToTeam(db, d.id, vac.teamId, cur, offer.salary, offer.years, offer.role);
      if (!signed.ok) {
        console.error('[rebalance] sign failed for', d.name, '→', vac.teamName, ':', signed.reason);
        surplus.push(d);
        continue;
      }
      db.prepare("UPDATE message_threads SET facts_json=?, target_season=?, status='resolved', resolution='signed' WHERE id=?").run(JSON.stringify(facts), cur, threadId);
      publishMoveNews(db, {
        season: cur,
        kind: 'signed',
        driverId: d.id,
        teamId: vac.teamId,
        importance: 5,
        headline: `${d.name} joins ${vac.teamName} — poached to fill the seat, ${cur}`,
        summary: `In a late reshuffle, ${vac.teamName} moved to sign ${d.name} from ${d.fromTeam} for ${cur} on a reported $${offer.salary}M a year. A clean fix to a lop-sided grid.`
      });
      moves.push({
        driver: d.name,
        from: d.fromTeam,
        to: vac.teamName,
        salary: offer.salary,
        thread_id: threadId
      });
    }
  }
  for (const vac of vacancies) {
    let have = Number(get(db, 'SELECT COUNT(*) n FROM driver_team_history WHERE team_id=? AND season=?', vac.teamId, cur)?.n ?? 0);
    while (have < 2) {
      const fa = get(db, `SELECT d.id, d.name FROM drivers d JOIN driver_profiles dp ON dp.driver_id=d.id
        WHERE dp.available_free_agent=1 AND d.retired_season IS NULL AND d.id NOT IN (SELECT driver_id FROM driver_team_history WHERE season=?)
        ORDER BY (SELECT total_points FROM career_stats_precomputed WHERE driver_id=d.id) DESC LIMIT 1`, cur);
      if (!fa) break;
      const offer = computeOffer(db, vac.teamId, fa.id, cur, {
        gap: 20
      });
      const signed = signDriverToTeam(db, fa.id, vac.teamId, cur, offer.salary, offer.years, offer.role);
      if (!signed.ok) {
        console.error('[rebalance] FA sign failed for', fa.name, ':', signed.reason);
        break;
      }
      moves.push({
        driver: fa.name,
        from: 'free agency',
        to: vac.teamName,
        salary: offer.salary
      });
      have = Number(get(db, 'SELECT COUNT(*) n FROM driver_team_history WHERE team_id=? AND season=?', vac.teamId, cur)?.n ?? have + 1);
    }
  }
  return {
    season: cur,
    moves,
    surplus_moved: moves.length
  };
}
export function resetScoutingTick(db, season, tick = 'advance') {
  db.prepare('DELETE FROM scouting_done WHERE season=? AND tick=?').run(Number(season), tick);
}
export function driverReachOut(db, driverId, teamId) {
  const cur = curYear(db);
  const team = get(db, 'SELECT name FROM teams WHERE id=?', teamId)?.name;
  const driver = get(db, 'SELECT name FROM drivers WHERE id=?', driverId)?.name;
  if (!team || !driver) throw new Error('Unknown team or driver');
  const c = get(db, `SELECT dc.team_id, dc.end_season, t.name team FROM driver_contracts dc LEFT JOIN teams t ON t.id=dc.team_id
    WHERE dc.driver_id=? AND dc.status='active' ORDER BY dc.end_season DESC LIMIT 1`, driverId);
  const fa = !!get(db, 'SELECT 1 FROM driver_profiles WHERE driver_id=? AND available_free_agent=1', driverId);
  const underContract = c && Number(c.end_season) > cur && Number(c.team_id) !== Number(teamId) && !fa;
  const threadId = createThread(db, {
    driverId,
    teamId,
    kind: 'recruitment',
    season: cur
  });
  addMessage(db, {
    threadId,
    senderType: 'driver',
    senderId: driverId,
    recipientId: teamId,
    format: 'dm',
    content: `Hi ${team}, it's ${driver}. I wanted to put it out there directly — I'd be interested in talking about a future here.`,
    ai: false,
    season: cur
  });
  let penalty = null;
  if (underContract) {
    applyDiscreteEffect(db, driverId, {
      trep: -8,
      press: 3,
      reason: `publicly courted ${team} while under contract at ${c.team}`,
      season: cur
    });
    penalty = {
      kind: 'team_trust',
      detail: `Trust with ${c.team} takes a hit — you're under contract there until ${c.end_season}.`
    };
  }
  const facts = buildCourtshipFacts(db, teamId, driverId, null, cur);
  addMessage(db, {
    threadId,
    senderType: 'team',
    senderId: teamId,
    recipientId: driverId,
    format: 'dm',
    content: `Appreciated, ${driver}. ${facts.candidate_points_this_season} points this season — you're on our radar. ${fa ? "You're a free agent, so let's talk terms." : underContract ? `You're under contract until ${c.end_season}, so this would mean a buy-out — but we're listening.` : `With your deal up soon, the timing could work.`}`,
    ai: false,
    season: cur
  });
  db.prepare('UPDATE message_threads SET facts_json=?, target_season=?, progressed=1 WHERE id=?').run(JSON.stringify(facts), cur + 1, threadId);
  db.prepare('UPDATE driver_profiles SET player_engaged=1 WHERE driver_id=?').run(driverId);
  buildThreadMcq(db, threadId);
  return {
    ok: true,
    thread_id: threadId,
    relationship_cost: penalty,
    message: penalty ? penalty.detail : 'A clean approach — no bridges burned.'
  };
}
