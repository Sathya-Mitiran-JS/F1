import { generate, hashInput, anyProviderConfigured } from '../ai/provider.js';
import { isMainStoryline, templateBlurb, strHash, seededPick, hash } from '../ai/tiering.js';
import { marketValue, teamStrength } from './negotiations.js';
import { applyDiscreteEffect } from './perception.js';
import { checkContract } from './contractGuard.js';
import { notifyDisplaced, finalizeCourtship, handleStall } from './sillyseason.js';
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
const curYear = db => Number((get(db, 'SELECT year FROM seasons WHERE is_current = 1') ?? {}).year);
export function createThread(db, {
  driverId,
  teamId,
  kind,
  season,
  weekend = null
}) {
  const info = db.prepare(`INSERT INTO message_threads (driver_id, team_id, kind, status, created_season, created_weekend)
    VALUES (?,?,?, 'open', ?, ?)`).run(Number(driverId), Number(teamId), kind, season ?? curYear(db), weekend);
  return Number(info.lastInsertRowid);
}
export function addMessage(db, {
  threadId,
  senderType,
  senderId = null,
  recipientId = null,
  format = 'dm',
  content,
  ai = false,
  season = null,
  weekend = null
}) {
  const info = db.prepare(`INSERT INTO messages
    (thread_id, sender_type, sender_id, recipient_id, format, content, generated_by_ai, created_season, created_weekend)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(Number(threadId), senderType, senderId, recipientId, format, content, ai ? 1 : 0, season ?? curYear(db), weekend);
  return Number(info.lastInsertRowid);
}
export function getThread(db, threadId) {
  const t = get(db, `SELECT mt.*, d.name driver_name, tm.name team_name, tm.color_primary team_color
    FROM message_threads mt LEFT JOIN drivers d ON d.id = mt.driver_id LEFT JOIN teams tm ON tm.id = mt.team_id
    WHERE mt.id = ?`, Number(threadId));
  if (!t) return null;
  t.messages = all(db, 'SELECT * FROM messages WHERE thread_id = ? ORDER BY id', Number(threadId));
  return t;
}
export function listThreads(db, {
  driverId = null,
  teamId = null,
  status = null
} = {}) {
  const where = [],
    args = [];
  if (driverId != null) {
    where.push('mt.driver_id = ?');
    args.push(Number(driverId));
  }
  if (teamId != null) {
    where.push('mt.team_id = ?');
    args.push(Number(teamId));
  }
  if (status) {
    where.push('mt.status = ?');
    args.push(status);
  }
  return all(db, `SELECT mt.*, d.name driver_name, tm.name team_name,
    (SELECT COUNT(*) FROM messages m WHERE m.thread_id = mt.id AND m.read = 0) unread,
    (SELECT content FROM messages m WHERE m.thread_id = mt.id ORDER BY id DESC LIMIT 1) last_message
    FROM message_threads mt LEFT JOIN drivers d ON d.id = mt.driver_id LEFT JOIN teams tm ON tm.id = mt.team_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY mt.id DESC`, ...args);
}
export function markThreadRead(db, threadId) {
  db.prepare('UPDATE messages SET read = 1 WHERE thread_id = ?').run(Number(threadId));
  return {
    ok: true
  };
}
function resolveThread(db, threadId, resolution) {
  db.prepare("UPDATE message_threads SET status = 'resolved', resolution = ? WHERE id = ?").run(resolution, Number(threadId));
}
function driverContext(db, driverId) {
  const d = get(db, 'SELECT name FROM drivers WHERE id = ?', driverId) ?? {};
  const prof = get(db, 'SELECT personality, fan_popularity, media_pressure FROM driver_profiles WHERE driver_id = ?', driverId) ?? {};
  const csp = get(db, 'SELECT world_championships wc, total_wins w FROM career_stats_precomputed WHERE driver_id = ?', driverId) ?? {};
  const mv = marketValue(db, driverId);
  return {
    name: d.name,
    personality: prof.personality,
    mv,
    wc: Number(csp.wc ?? 0),
    wins: Number(csp.w ?? 0),
    leverage: mv >= 80 ? 'high' : mv >= 35 ? 'moderate' : 'low'
  };
}
const RESPONSE_POOLS = {
  keen: ['This is exciting — {team} have always been a team I admired. Let’s keep talking.', 'I like where this is going. The project at {team} could be a great fit.', 'Really pleased to hear from {team}. I’m open to making this work.'],
  cautious: ['Thanks for reaching out. I’ll need to see the full picture before I commit to anything.', 'Interesting — but the numbers and the role have to be right. Let’s see the detail.', 'I appreciate the interest from {team}. My focus is on the on-track package first.'],
  cold: ['I’m flattered, but I’m happy where I am right now.', 'Not the right move for me at this stage. Thanks anyway, {team}.', 'My priorities are elsewhere — this isn’t one I’m chasing.']
};
export async function startRecruitment(db, teamId, driverId, {
  offerTerms = null
} = {}) {
  const season = curYear(db);
  const threadId = createThread(db, {
    driverId,
    teamId,
    kind: 'recruitment',
    season
  });
  const team = get(db, 'SELECT name FROM teams WHERE id = ?', teamId)?.name;
  const dctx = driverContext(db, driverId);
  const {
    main
  } = isMainStoryline(db, {
    driverId,
    teamId,
    kind: 'recruitment'
  });
  const courting = `Hi ${dctx.name}, it’s the team principal at ${team}. We’ve been watching your form closely and think you could be a big part of what we’re building. Would love to open a conversation.`;
  addMessage(db, {
    threadId,
    senderType: 'team',
    senderId: teamId,
    recipientId: driverId,
    format: 'dm',
    content: courting,
    ai: false,
    season
  });
  if (offerTerms) {
    const letter = `FORMAL CONTRACT OFFER\n\nTeam: ${team}\nDriver: ${dctx.name}\nRole: ${offerTerms.role}\nSalary: $${offerTerms.salary_m}M per season\nTerm: ${offerTerms.years} year(s), from ${offerTerms.start_season ?? season + 1}\n\nWe believe this reflects your value to the project. We await your response.`;
    addMessage(db, {
      threadId,
      senderType: 'team',
      senderId: teamId,
      recipientId: driverId,
      format: 'letter',
      content: letter,
      ai: false,
      season
    });
  }
  const mcq = buildThreadMcq(db, threadId);
  return {
    thread_id: threadId,
    tier: main ? 'main' : 'minor',
    leverage_tier: mcq.leverage_tier,
    options: mcq.options
  };
}
export async function generateDriverReply(db, threadId, {
  main = null,
  situation = 'recruitment'
} = {}) {
  const t = getThread(db, threadId);
  if (!t) throw new Error('Thread not found');
  const dctx = driverContext(db, t.driver_id);
  const decision = main == null ? isMainStoryline(db, {
    driverId: t.driver_id,
    teamId: t.team_id,
    kind: t.kind
  }).main : main;
  const season = curYear(db);
  const letter = all(db, "SELECT content FROM messages WHERE thread_id = ? AND format = 'letter' ORDER BY id DESC LIMIT 1", threadId)[0]?.content;
  let content,
    ai = false;
  if (decision && anyProviderConfigured()) {
    const prompt = `You are ${dctx.name}, a Formula 1 driver replying to ${t.team_name} in a private message. Write 2-4 sentences in first person, in character.

ABSOLUTE FACTS — use ONLY these, invent no results or numbers:
- Your standing: ${dctx.wc} title(s), ${dctx.wins} wins, market value ~$${dctx.mv}M, negotiating leverage: ${dctx.leverage}.
- Your personality: ${dctx.personality || 'measured and professional'}.
- The situation: ${situation}.
${letter ? `- The offer on the table:\n${letter}` : ''}

Reply as the driver would — reflect your leverage (a high-leverage star can push for more; a low-leverage driver is more grateful). No hashtags, no email signature, just the message body.`;
    try {
      const r = await generate(db, {
        kind: 'dm_reply',
        refId: threadId,
        prompt,
        inputHash: hashInput('dmreply', String(threadId), String(all(db, 'SELECT COUNT(*) n FROM messages WHERE thread_id=?', threadId)[0]?.n ?? 0)),
        maxTokens: 300,
        temperature: 0.8
      });
      if (!r.cached && r.text) {
        content = r.text;
        ai = true;
      }
    } catch {}
  }
  if (!content) {
    const tone = dctx.leverage === 'high' ? 'cautious' : dctx.leverage === 'low' ? 'keen' : 'cautious';
    content = templateBlurb(RESPONSE_POOLS, tone, {
      team: t.team_name
    }, strHash(t.team_name) + threadId);
  }
  addMessage(db, {
    threadId,
    senderType: 'driver',
    senderId: t.driver_id,
    recipientId: t.team_id,
    format: 'dm',
    content,
    ai,
    season
  });
  return {
    thread_id: threadId,
    ai
  };
}
export function leverageTierFor(db, driverId) {
  const mv = marketValue(db, Number(driverId));
  const cur = curYear(db);
  const seats = all(db, 'SELECT DISTINCT driver_id FROM driver_team_history WHERE season=?', cur);
  const mvs = seats.map(s => marketValue(db, Number(s.driver_id))).sort((a, b) => a - b);
  const p80 = mvs.length ? mvs[Math.floor(mvs.length * 0.8)] : Infinity;
  const p40 = mvs.length ? mvs[Math.floor(mvs.length * 0.4)] : 0;
  return mv >= p80 ? 'high' : mv >= p40 ? 'mid' : 'low';
}
function proposedTerms(db, driverId, facts) {
  const o = facts?.offer;
  if (o && o.salary != null) return {
    salary: o.salary,
    push: o.push ?? Math.round(o.salary * 1.22),
    demand: o.demand ?? Math.round(o.salary * 1.32),
    years: o.years,
    role: o.role,
    target: facts?.target_season
  };
  const mv = facts?.market_value ?? marketValue(db, Number(driverId));
  const salary = Math.round((mv * 0.5 + 5) * 10) / 10;
  return {
    salary,
    push: Math.round(salary * 1.25),
    demand: Math.round(salary * 1.35),
    target: facts?.target_season
  };
}
function recruitmentOptions(tier, t) {
  const acc = {
    id: 'accept',
    label: `✅ Accept — $${t.salary}M/yr${t.target ? ` from ${t.target}` : ''}`,
    terminal: 'signed',
    flavor: `Done — I'm in. $${t.salary}M a year${t.target ? `, ${t.target}` : ''}. Let's go win.`
  };
  const rej = {
    id: 'reject',
    label: '🚪 Walk away',
    terminal: 'rejected',
    flavor: `Thanks, but no — I'm staying put.`
  };
  if (tier === 'high') return [acc, {
    id: 'counter_hard',
    label: `💪 Push — demand $${t.push}M/yr`,
    flavor: `Not enough. If you want me it's $${t.push}M a year — you know you need me.`
  }, {
    id: 'demand_role',
    label: `👑 Demand $${t.demand}M + No.1 status`,
    flavor: `Make it worth my while — $${t.demand}M and undisputed No.1. Those are my terms.`
  }, {
    id: 'stall',
    label: `⏳ Stall — let rivals drive the price up`,
    flavor: `I'm in no rush. Let's see what else lands on the table.`
  }, rej];
  if (tier === 'mid') return [acc, {
    id: 'counter_soft',
    label: `🤝 Ask for a bump to $${t.push}M/yr`,
    flavor: `Close — get me to $${t.push}M and we have a deal.`
  }, rej];
  return [{
    ...acc,
    label: `✅ Accept — $${t.salary}M/yr`
  }, {
    ...rej,
    label: '🚪 Walk away (limited options)'
  }];
}
function buyoutOptions(t, facts) {
  const b = facts?.buyout;
  return [{
    id: 'accept',
    label: `✅ Agree to move — worth the $${b?.buyout_cost_m ?? '?'}M buy-out`,
    terminal: 'signed',
    flavor: `If you're paying the $${b?.buyout_cost_m}M to break my deal, I'm ready to move.`
  }, {
    id: 'counter_hard',
    label: `💪 I'll move — but I want $${t.push}M/yr`,
    flavor: `Break my contract and I want $${t.push}M a year to do it.`
  }, {
    id: 'reject',
    label: `🛡️ Stay loyal — not for sale`,
    terminal: 'rejected',
    flavor: `I'm happy where I am. No fee breaks that — not now.`
  }];
}
function seatDefenseOptions() {
  return [{
    id: 'perform',
    label: `🏁 Answer on track — prove them wrong`,
    flavor: `I'll answer where it counts — on Sunday. Watch me.`
  }, {
    id: 'appeal',
    label: `🤝 Appeal to the team directly`,
    flavor: `I've given everything to this team. I'm asking you to back me.`
  }, {
    id: 'accept',
    label: `🫡 Accept the writing on the wall`,
    terminal: 'dropped',
    flavor: `I understand. I'll go with dignity, and thank you for the years.`
  }];
}
const DROP_OPTIONS = [{
  id: 'plead',
  label: '🙏 Plead your case',
  flavor: null
}, {
  id: 'threaten',
  label: '💣 Threaten to leak the story',
  flavor: null
}, {
  id: 'accept',
  label: '🤝 Accept gracefully',
  flavor: null
}];
export function buildThreadMcq(db, threadId) {
  const t = getThread(db, threadId);
  if (!t) throw new Error('Thread not found');
  const facts = t.facts_json ? JSON.parse(t.facts_json) : {};
  let tier = 'all',
    options;
  if (t.kind === 'drop_notice') options = DROP_OPTIONS;else if (t.kind === 'seat_defense') options = seatDefenseOptions();else if (t.kind === 'buyout_approach') {
    tier = leverageTierFor(db, t.driver_id);
    options = buyoutOptions(proposedTerms(db, t.driver_id, facts), facts);
  } else {
    tier = leverageTierFor(db, t.driver_id);
    options = recruitmentOptions(tier, proposedTerms(db, t.driver_id, facts));
  }
  const mcq = options.map(o => ({
    id: o.id,
    label: o.label,
    terminal: o.terminal ?? null
  }));
  const flavor = Object.fromEntries(options.map(o => [o.id, o.flavor]));
  db.prepare('UPDATE message_threads SET mcq_json=?, branch_flavor_json=?, leverage_tier=? WHERE id=?').run(JSON.stringify(mcq), JSON.stringify(flavor), tier, Number(threadId));
  return {
    thread_id: Number(threadId),
    leverage_tier: tier,
    options: mcq
  };
}
export function pickMcqOption(db, threadId, optionId) {
  const t = getThread(db, threadId);
  if (!t) throw new Error('Thread not found');
  if (t.driver_id) db.prepare('UPDATE driver_profiles SET player_engaged=1 WHERE driver_id=?').run(t.driver_id);
  if (t.kind === 'drop_notice') return respondToDrop(db, threadId, optionId);
  const flavor = t.branch_flavor_json ? JSON.parse(t.branch_flavor_json) : {};
  const mcq = t.mcq_json ? JSON.parse(t.mcq_json) : [];
  const opt = mcq.find(o => o.id === optionId);
  if (!opt) throw new Error('Invalid option');
  const year = t.created_season ?? curYear(db);
  addMessage(db, {
    threadId,
    senderType: 'driver',
    senderId: t.driver_id,
    format: 'dm',
    content: flavor[optionId] || '…',
    ai: false,
    season: year
  });
  if (t.kind === 'seat_defense') {
    if (opt.terminal === 'dropped') {
      db.prepare("UPDATE message_threads SET status='resolved', resolution='dropped' WHERE id=?").run(threadId);
      return {
        resolved: true,
        resolution: 'dropped',
        message: flavor[optionId]
      };
    }
    addMessage(db, {
      threadId,
      senderType: 'team',
      senderId: t.team_id,
      format: 'dm',
      content: opt.id === 'perform' ? `Then show us — the next few races decide it.` : `We hear you. Keep delivering and the seat stays yours.`,
      ai: false,
      season: year
    });
    buildThreadMcq(db, threadId);
    return {
      resolved: false,
      message: flavor[optionId]
    };
  }
  if (opt.id !== 'reject' && !t.progressed && t.displaced_driver_id) {
    db.prepare('UPDATE message_threads SET progressed=1 WHERE id=?').run(threadId);
    try {
      notifyDisplaced(db, threadId);
    } catch (e) {
      console.error('[notifyDisplaced]', e.message);
    }
  }
  if (opt.id === 'stall') {
    const r = handleStall(db, threadId);
    if (r.poached) return {
      resolved: true,
      resolution: 'too_slow',
      message: `You waited too long — they signed elsewhere while you deliberated.`,
      poached: true
    };
    addMessage(db, {
      threadId,
      senderType: 'team',
      senderId: t.team_id,
      format: 'dm',
      content: `${t.team_name}: we can hold for a little while — but we won't wait forever, and we're not the only ones interested.`,
      ai: false,
      season: year
    });
    buildThreadMcq(db, threadId);
    return {
      resolved: false,
      message: flavor[optionId],
      rivals: r.rivals
    };
  }
  if (opt.terminal === 'signed') {
    const r = finalizeCourtship(db, threadId);
    return {
      resolved: true,
      resolution: 'signed',
      message: flavor[optionId],
      signed: r
    };
  }
  if (opt.terminal === 'rejected') {
    db.prepare("UPDATE message_threads SET status='resolved', resolution='rejected' WHERE id=?").run(threadId);
    return {
      resolved: true,
      resolution: 'rejected',
      message: flavor[optionId]
    };
  }
  {
    const facts = t.facts_json ? JSON.parse(t.facts_json) : {};
    const o = facts.offer || {};
    const r1 = v => Math.round(v * 10) / 10;
    const desire = Number(o.desire ?? 50) / 100;
    const baseSalary = Number(o._base_salary ?? o.salary);
    const ceiling = baseSalary * (1 + 0.05 + desire * 0.45);
    const ask = optionId === 'demand_role' ? Number(o.demand ?? o.salary) : Number(o.push ?? o.salary);
    const reach = Math.min(0.9, 0.4 + desire * 0.4);
    const target = Math.min(ceiling, Number(o.salary) + Math.max(0, ask - Number(o.salary)) * reach);
    const newSalary = r1(Math.max(Number(o.salary), target));
    const moved = newSalary > Number(o.salary) + 0.05;
    o._base_salary = baseSalary;
    o.salary = newSalary;
    o.push = Math.round(newSalary * 1.22);
    o.demand = Math.round(newSalary * 1.32);
    if (optionId === 'demand_role') o.role = 'Team Leader';
    facts.offer = o;
    db.prepare('UPDATE message_threads SET facts_json = ? WHERE id = ?').run(JSON.stringify(facts), threadId);
    addMessage(db, {
      threadId,
      senderType: 'team',
      senderId: t.team_id,
      format: 'dm',
      season: year,
      ai: false,
      content: moved ? `${t.team_name}: alright — we've come up to $${newSalary}M a year${optionId === 'demand_role' ? ', and you are our clear No.1' : ''}. That is a serious package.` : `${t.team_name}: that is as far as we can go — $${newSalary}M is our ceiling. The offer stands.`
    });
    buildThreadMcq(db, threadId);
    return {
      resolved: false,
      message: flavor[optionId],
      new_salary: newSalary,
      moved
    };
  }
}
export function dropDriver(db, teamId, driverId, season) {
  const year = Number(season) || curYear(db);
  const team = get(db, 'SELECT id, name FROM teams WHERE id = ?', teamId);
  const driver = get(db, 'SELECT id, name FROM drivers WHERE id = ?', driverId);
  if (!team || !driver) throw new Error('Unknown team or driver');
  const recentPts = Number(get(db, `SELECT COALESCE(SUM(sr.points),0) p FROM session_results sr
    WHERE sr.driver_id = ? AND sr.session_type IN ('race','sprint')
    AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?) ORDER BY round_number DESC LIMIT 5)`, driverId, year)?.p ?? 0);
  const chem = Number(get(db, 'SELECT team_reputation FROM driver_profiles WHERE driver_id = ?', driverId)?.team_reputation ?? 50);
  const effectiveFrom = year + 1;
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE driver_contracts SET status = 'terminated' WHERE driver_id = ? AND team_id = ? AND status = 'active' AND end_season >= ?").run(driverId, teamId, effectiveFrom);
    db.prepare('DELETE FROM driver_team_history WHERE driver_id = ? AND team_id = ? AND season >= ?').run(driverId, teamId, effectiveFrom);
    db.prepare('UPDATE driver_profiles SET available_free_agent = 1, free_agent_since_season = ? WHERE driver_id = ?').run(effectiveFrom, driverId);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  const threadId = createThread(db, {
    driverId,
    teamId,
    kind: 'drop_notice',
    season: year
  });
  const seed = strHash(driver.name + team.name) + year;
  const prFraming = seededPick([`a difficult decision as the team moves in a new direction`, `part of a wider restructure aimed at the team’s long-term future`, `an opportunity for a fresh challenge for both parties`], seed);
  const letter = `Dear ${driver.name},\n\nAfter careful consideration, ${team.name} have decided not to retain your services beyond ${year}. This is ${prFraming}. We thank you for your commitment and wish you well for the future.\n\n${team.name} Management`;
  addMessage(db, {
    threadId,
    senderType: 'team',
    senderId: teamId,
    recipientId: driverId,
    format: 'letter',
    content: letter,
    ai: false,
    season: year
  });
  const {
    main
  } = isMainStoryline(db, {
    driverId,
    teamId,
    kind: 'drop_notice'
  });
  const teamNews = db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id)
    VALUES (?,?,?,?,?,?,?,?)`).run(year, 'formula1', 'transfer_rumor', `${team.name} and ${driver.name} to part ways at the end of ${year}`, `${team.name} have confirmed that ${driver.name} will leave the team after ${year}, describing it as ${prFraming}. The team thanked the driver for their contribution.`, main ? 5 : 3, JSON.stringify([driverId]), teamId);
  db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id)
    VALUES (?,?,?,?,?,?,?,?)`).run(year, 'tabloid', 'controversy', `AXED: ${driver.name} shown the door by ${team.name}`, `Whatever the official line, the paddock reads it plainly: ${driver.name} — ${recentPts} points across the last five races — has been dropped. ${chem < 45 ? 'Relations inside the garage had reportedly soured.' : 'The call still caught many by surprise.'}`, main ? 4 : 2, JSON.stringify([driverId]), teamId);
  if (main && anyProviderConfigured()) {
    enrichDropNews(db, {
      teamId,
      teamName: team.name,
      driverName: driver.name,
      year,
      recentPts,
      chem,
      newsId: Number(teamNews.lastInsertRowid)
    }).catch(e => console.error('[drop] enrich failed:', e.message));
  }
  buildThreadMcq(db, threadId);
  return {
    ok: true,
    thread_id: threadId,
    driver: driver.name,
    team: team.name,
    effective_from: effectiveFrom,
    recent_points: recentPts,
    main
  };
}
async function enrichDropNews(db, {
  teamId,
  teamName,
  driverName,
  year,
  recentPts,
  chem,
  newsId
}) {
  const prompt = `You are an F1 reporter writing a 150-200 word story about a team dropping a driver. Blend the FACTUAL REASONING with how the team wants to FRAME it publicly (their PR spin) — present both, so readers sense the gap between the polite line and the hard numbers.

ABSOLUTE FACTS — use ONLY these:
- Team: ${teamName} drops driver ${driverName}, effective end of ${year}.
- Factual core: ${recentPts} championship points across the last five races; internal relationship rating ${chem}/100.
- The team will publicly frame it positively (a "new direction", thanks for the contribution).

RULES: State only these facts. No invented quotes beyond a plausible bland team statement. Flowing prose, no headers.`;
  const r = await generate(db, {
    kind: 'driver_drop',
    refId: teamId * 100000 + newsId % 100000,
    prompt,
    inputHash: hashInput('drop', String(teamId), driverName, String(year)),
    maxTokens: 700,
    temperature: 0.6
  });
  if (!r.cached && r.text) db.prepare('UPDATE news SET summary = ? WHERE id = ?').run(r.text, newsId);
}
export function respondToDrop(db, threadId, branch) {
  const t = getThread(db, threadId);
  if (!t || t.kind !== 'drop_notice') throw new Error('Not a drop-notice thread');
  const year = t.created_season ?? curYear(db);
  const driver = get(db, 'SELECT name FROM drivers WHERE id = ?', t.driver_id)?.name;
  const seed = strHash(String(threadId) + branch);
  let outcome = branch,
    reversed = false,
    message;
  if (branch === 'plead') {
    const recentPts = Number(get(db, `SELECT COALESCE(SUM(sr.points),0) p FROM session_results sr
      WHERE sr.driver_id = ? AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?) ORDER BY round_number DESC LIMIT 5)`, t.driver_id, year)?.p ?? 0);
    const chem = Number(get(db, 'SELECT team_reputation FROM driver_profiles WHERE driver_id = ?', t.driver_id)?.team_reputation ?? 50);
    const chance = Math.min(0.5, recentPts / 120 + Math.max(0, chem - 55) / 200);
    reversed = hash(seed) % 1000 / 1000 < chance;
    addMessage(db, {
      threadId,
      senderType: 'driver',
      senderId: t.driver_id,
      format: 'dm',
      content: `I don’t accept this. Look at my last races — ${recentPts} points — and everything I’ve given this team. I’m asking you to reconsider.`,
      ai: false,
      season: year
    });
    if (reversed) {
      const effectiveFrom = year + 1;
      db.prepare('UPDATE driver_profiles SET available_free_agent = 0, free_agent_since_season = NULL WHERE driver_id = ?').run(t.driver_id);
      db.prepare(`INSERT OR IGNORE INTO driver_team_history (driver_id, team_id, season) VALUES (?,?,?)`).run(t.driver_id, t.team_id, effectiveFrom);
      const chk = checkContract(db, {
        driverId: t.driver_id,
        startSeason: effectiveFrom,
        endSeason: effectiveFrom + 1,
        salaryM: marketValue(db, t.driver_id) * 0.5,
        source: 'dropReinstate'
      });
      if (chk.ok) db.prepare(`INSERT INTO driver_contracts (driver_id, team_id, start_season, end_season, role, status, salary_m)
        VALUES (?,?,?,?, 'Race Driver', 'active', ?) ON CONFLICT(driver_id, start_season) DO UPDATE SET status='active', team_id=excluded.team_id, end_season=excluded.end_season`).run(t.driver_id, t.team_id, effectiveFrom, effectiveFrom + 1, chk.salaryM);
      addMessage(db, {
        threadId,
        senderType: 'team',
        senderId: t.team_id,
        format: 'dm',
        content: `…You’ve made your point. We’ll give you one more year to prove it. Don’t waste it.`,
        ai: false,
        season: year
      });
      message = `${driver} pleaded their case — and it worked. ${t.team_name} have reinstated them for ${effectiveFrom}.`;
      resolveThread(db, threadId, 'signed');
    } else {
      addMessage(db, {
        threadId,
        senderType: 'team',
        senderId: t.team_id,
        format: 'dm',
        content: `We understand your frustration, but the decision is final.`,
        ai: false,
        season: year
      });
      message = `${driver} pleaded, but ${t.team_name} held firm. The exit stands.`;
      resolveThread(db, threadId, 'dropped');
    }
  } else if (branch === 'threaten') {
    addMessage(db, {
      threadId,
      senderType: 'driver',
      senderId: t.driver_id,
      format: 'dm',
      content: `If that’s how you want to play it, the real story is going to come out. People will know exactly how this team treats its drivers.`,
      ai: false,
      season: year
    });
    db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id)
      VALUES (?,?,?,?,?,?,?,?)`).run(year, 'tabloid', 'controversy', `“They hung me out to dry”: ${driver} breaks silence on ${t.team_name} axing`, `In an explosive briefing, sources close to ${driver} paint a very different picture to ${t.team_name}’s tidy statement — alleging broken promises and a toxic garage. The team declined to comment.`, 4, JSON.stringify([t.driver_id]), t.team_id);
    applyDiscreteEffect(db, t.driver_id, {
      pop: 3,
      press: 4,
      reason: 'went public over acrimonious exit',
      season: year
    });
    message = `${driver} went public. A messier version of events is now doing the rounds.`;
    resolveThread(db, threadId, 'withdrawn');
  } else {
    addMessage(db, {
      threadId,
      senderType: 'driver',
      senderId: t.driver_id,
      format: 'dm',
      content: `Understood. Thank you for the years and the opportunities. I hold no grudges — onto the next chapter.`,
      ai: false,
      season: year
    });
    applyDiscreteEffect(db, t.driver_id, {
      pop: 2,
      trep: 3,
      press: -2,
      reason: 'dignified exit — earned respect',
      season: year
    });
    message = `${driver} took the news with class. A clean break, and a small bump in how they’re regarded.`;
    resolveThread(db, threadId, 'dropped');
  }
  return {
    ok: true,
    branch,
    reversed,
    outcome,
    message
  };
}
