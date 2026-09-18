const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
const pick = (arr, seed) => arr[hash(seed) % arr.length];
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
const INCIDENT = ['causing a collision', 'forcing another driver off track', 'an unsafe rejoin', 'a late move under braking', 'contact at the first corner'];
const TECH = ['a front-wing flexibility test failure', 'excessive plank wear', 'a fuel-flow irregularity', 'an underweight car at post-race scrutineering', 'a DRS actuation breach'];
export function getPanelMood(db, season) {
  const yr = Number(season);
  let row = get(db, 'SELECT * FROM fia_panel_mood WHERE season = ?', yr);
  if (row) return row;
  const r = hash(yr * 7919) % 100;
  const mood = r < 40 ? 'lenient' : r < 80 ? 'strict' : 'inconsistent';
  const strictness = mood === 'strict' ? 1.25 : mood === 'lenient' ? 0.75 : 1.0;
  db.prepare('INSERT OR REPLACE INTO fia_panel_mood (season, mood, strictness) VALUES (?,?,?)').run(yr, mood, strictness);
  return {
    season: yr,
    mood,
    strictness
  };
}
function raceRows(db, weekendId) {
  return all(db, `SELECT id, driver_id, finishing_position fp, points, dnf, fastest_lap
    FROM session_results WHERE race_weekend_id = ? AND session_type = 'race'`, weekendId);
}
function logMutation(db, bulletinId, weekendId, driverId, field, before, after) {
  db.prepare(`INSERT INTO fia_result_mutations (bulletin_id, race_weekend_id, driver_id, field, before_val, after_val)
    VALUES (?,?,?,?,?,?)`).run(bulletinId, weekendId, driverId, field, before, after);
}
function recomputeAndLog(db, weekendId, bulletinId, orderedIds, prevById) {
  orderedIds.forEach((did, i) => {
    const pos = i + 1;
    const row = prevById.get(did);
    const flBonus = row.fastest_lap && pos <= 10 ? 1 : 0;
    const pts = (POINTS[i] ?? 0) + flBonus;
    if (Number(row.fp) !== pos) {
      logMutation(db, bulletinId, weekendId, did, 'finishing_position', row.fp, pos);
      db.prepare("UPDATE session_results SET finishing_position = ?, podium = ? WHERE id = ?").run(pos, pos <= 3 ? 1 : 0, row.id);
    }
    if (Number(row.points) !== pts) {
      logMutation(db, bulletinId, weekendId, did, 'points', row.points, pts);
      db.prepare('UPDATE session_results SET points = ? WHERE id = ?').run(pts, row.id);
    }
  });
}
function applyTimePenalty(db, weekendId, bulletinId, driverId, dropPlaces) {
  const rows = raceRows(db, weekendId);
  const classified = rows.filter(r => !r.dnf && r.fp != null).sort((a, b) => a.fp - b.fp);
  const prevById = new Map(rows.map(r => [r.driver_id, r]));
  const order = classified.map(r => r.driver_id);
  const idx = order.indexOf(driverId);
  if (idx < 0) return false;
  order.splice(idx, 1);
  order.splice(Math.min(order.length, idx + dropPlaces), 0, driverId);
  recomputeAndLog(db, weekendId, bulletinId, order, prevById);
  return true;
}
function applyExclusion(db, weekendId, bulletinId, driverId) {
  const rows = raceRows(db, weekendId);
  const prevById = new Map(rows.map(r => [r.driver_id, r]));
  const row = prevById.get(driverId);
  if (!row) return false;
  logMutation(db, bulletinId, weekendId, driverId, 'finishing_position', row.fp, null);
  logMutation(db, bulletinId, weekendId, driverId, 'points', row.points, 0);
  db.prepare("UPDATE session_results SET finishing_position = NULL, points = 0, classified = 0, podium = 0 WHERE id = ?").run(row.id);
  const remaining = rows.filter(r => !r.dnf && r.fp != null && r.driver_id !== driverId).sort((a, b) => a.fp - b.fp);
  recomputeAndLog(db, weekendId, bulletinId, remaining.map(r => r.driver_id), new Map(remaining.map(r => [r.driver_id, r])));
  return true;
}
export function revertWeekendMutations(db, weekendId) {
  const muts = all(db, 'SELECT * FROM fia_result_mutations WHERE race_weekend_id = ? ORDER BY id DESC', weekendId);
  for (const m of muts) {
    const row = get(db, "SELECT id FROM session_results WHERE race_weekend_id = ? AND driver_id = ? AND session_type = 'race'", weekendId, m.driver_id);
    if (!row) continue;
    if (m.field === 'finishing_position') db.prepare('UPDATE session_results SET finishing_position = ?, podium = ? WHERE id = ?').run(m.before_val, m.before_val != null && m.before_val <= 3 ? 1 : 0, row.id);else if (m.field === 'points') db.prepare('UPDATE session_results SET points = ? WHERE id = ?').run(m.before_val, row.id);else if (m.field === 'classified') db.prepare('UPDATE session_results SET classified = ? WHERE id = ?').run(m.before_val, row.id);
  }
  db.prepare('DELETE FROM fia_result_mutations WHERE race_weekend_id = ?').run(weekendId);
}
function offenceCountBefore(db, season, driverId, roundNumber) {
  return Number(get(db, `SELECT COUNT(*) n FROM fia_bulletins
    WHERE season = ? AND driver_id = ? AND round_number < ? AND kind IN ('penalty','technical','exclusion','unsafe_release','parc_ferme','yellow_flag')`, season, driverId, roundNumber)?.n ?? 0);
}
function repBias(db, driverId) {
  const rep = Number(get(db, 'SELECT team_reputation FROM driver_profiles WHERE driver_id = ?', driverId)?.team_reputation ?? 60);
  return Math.round((55 - rep) * 0.3);
}
function generateForWeekend(db, w, season, mood, insert, {
  applyMutations
}) {
  const results = all(db, `SELECT sr.driver_id, d.name, sr.finishing_position fp, sr.grid_position gp, sr.dnf, sr.dnf_reason
    FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
    WHERE sr.race_weekend_id = ? AND sr.session_type = 'race'`, w.id);
  if (!results.length) return 0;
  const teamOf = did => get(db, 'SELECT team_id FROM driver_team_history WHERE driver_id = ? AND season = ?', did, season)?.team_id ?? null;
  const locked = !!get(db, 'SELECT result_locked FROM race_weekends WHERE id = ?', w.id)?.result_locked;
  const canMutate = applyMutations && !locked;
  const strict = mood.strictness;
  const seed = hash(w.id * 101 + season);
  let count = 0;
  const escalate = (driverId, baseKind) => {
    const n = offenceCountBefore(db, season, driverId, w.round_number) + 1;
    return {
      offenceNumber: n,
      tier: n >= 4 ? 'ban' : n >= 3 ? 'points' : 'normal'
    };
  };
  const dnfs = results.filter(r => r.dnf);
  if (dnfs.length >= 2 && seed % 100 < 55 * strict) {
    const culprit = pick(dnfs, seed + 1);
    const esc = escalate(culprit.driver_id, 'penalty');
    const grid = 3 + seed % 3 * 2;
    let pointsPen = 0,
      ban = 0,
      kindLabel = `${grid}-place grid penalty`;
    if (esc.tier === 'points') {
      pointsPen = 10;
      kindLabel = `${grid}-place grid drop and a 10-point licence deduction`;
    }
    if (esc.tier === 'ban') {
      ban = 1;
      kindLabel = `a one-race ban (fourth offence of the season)`;
    }
    const info = insert.run(season, w.round_number, w.id, ban ? 'penalty' : 'penalty', ban ? 5 : 3, culprit.driver_id, teamOf(culprit.driver_id), `${culprit.name} handed ${kindLabel} for ${pick(INCIDENT, seed + 2)} at the ${w.track}`, `The stewards deemed ${culprit.name} predominantly at fault.${esc.tier !== 'normal' ? ` This is offence #${esc.offenceNumber} of the season — the sanction escalates.` : ''}`, grid, pointsPen, 0, ban, esc.offenceNumber);
    count++;
  }
  if (seed % 100 >= 55 && seed % 100 < 78) {
    const anyone = pick(results, seed + 5);
    insert.run(season, w.round_number, w.id, 'reprimand', 1, anyone.driver_id, teamOf(anyone.driver_id), `${anyone.name} given a reprimand for repeated track-limits at the ${w.track}`, `A first reprimand for exceeding track limits on four occasions. No further sanction — this time.`, 0, 0, 0, 0, null);
    count++;
  }
  const classified = results.filter(r => !r.dnf && r.fp != null).sort((a, b) => a.fp - b.fp);
  const penRoll = seed % 100 + repBias(db, classified[Math.min(classified.length - 1, 2 + seed % 4)]?.driver_id ?? 0);
  if (classified.length >= 5 && penRoll >= 82 && penRoll < 92 * (2 - strict + 0.0)) {
    const kinds = [['unsafe_release', 'an unsafe release in the pit lane'], ['parc_ferme', 'a parc fermé breach'], ['yellow_flag', 'failing to slow for yellow flags']];
    const [kind, desc] = pick(kinds, seed + 9);
    const victim = classified[2 + seed % Math.max(1, classified.length - 3)];
    if (victim) {
      const esc = escalate(victim.driver_id, kind);
      const drop = esc.tier === 'points' ? 5 : 3;
      const info = insert.run(season, w.round_number, w.id, kind, esc.tier === 'ban' ? 4 : 3, victim.driver_id, teamOf(victim.driver_id), `${victim.name} hit with a ${drop * 5}-second time penalty for ${desc} at the ${w.track}`, `Applied to the final classification, dropping ${victim.name} ${drop} place${drop > 1 ? 's' : ''}.${esc.tier !== 'normal' ? ` Offence #${esc.offenceNumber} — escalated.` : ''}`, 0, esc.tier === 'points' ? 5 : 0, 25, esc.tier === 'ban' ? 1 : 0, esc.offenceNumber);
      if (canMutate) applyTimePenalty(db, w.id, Number(info.lastInsertRowid), victim.driver_id, drop);
      count++;
    }
  }
  if (seed % 100 >= 90) {
    const victim = classified[Math.min(classified.length - 1, 1 + seed % 3)];
    if (victim) {
      const excluded = seed % 3 === 0;
      const esc = escalate(victim.driver_id, excluded ? 'exclusion' : 'technical');
      const info = insert.run(season, w.round_number, w.id, excluded ? 'exclusion' : 'technical', excluded ? 5 : 4, victim.driver_id, teamOf(victim.driver_id), excluded ? `${victim.name} DISQUALIFIED from the ${w.track} for ${pick(TECH, seed + 7)}` : `${victim.name}'s car investigated for ${pick(TECH, seed + 7)} at the ${w.track}`, excluded ? `Post-race scrutineering found the car in breach. The result is annulled.` : `The team escaped with a fine after the stewards accepted the breach was marginal.`, 0, 0, excluded ? 0 : 25 + seed % 6 * 25, 0, esc.offenceNumber);
      if (excluded && canMutate) applyExclusion(db, w.id, Number(info.lastInsertRowid), victim.driver_id);
      count++;
    }
  }
  return count;
}
export function generateFiaBulletins(db, season) {
  const s = get(db, 'SELECT id, year FROM seasons WHERE year = ?', Number(season));
  if (!s) return 0;
  const mood = getPanelMood(db, s.year);
  const weekends = all(db, `SELECT rw.id, rw.round_number, rw.result_locked, t.name track FROM race_weekends rw
    JOIN tracks t ON t.id = rw.track_id WHERE rw.season_id = ?
    AND EXISTS (SELECT 1 FROM session_results sr WHERE sr.race_weekend_id = rw.id AND sr.session_type='race')
    ORDER BY rw.round_number`, s.id);
  db.prepare(`UPDATE fia_result_mutations SET bulletin_id = NULL
    WHERE bulletin_id IN (SELECT id FROM fia_bulletins WHERE season = ?)`).run(s.year);
  db.prepare('DELETE FROM fia_bulletins WHERE season = ?').run(s.year);
  const insert = db.prepare(`INSERT INTO fia_bulletins
    (season, round_number, race_weekend_id, kind, severity, driver_id, team_id, headline, ruling, grid_penalty, points_penalty, fine_k, race_ban, offense_number)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  let count = 0;
  for (const w of weekends) count += generateForWeekend(db, w, s.year, mood, insert, {
    applyMutations: false
  });
  const bigSpender = get(db, `SELECT ta.team_id, t.name, ta.budget FROM team_attributes ta JOIN teams t ON t.id=ta.team_id
    WHERE COALESCE(ta.status,'active') != 'eliminated' ORDER BY ta.budget DESC LIMIT 1`);
  if (bigSpender && hash(s.year * 31) % 100 < 60) {
    const minor = hash(s.year) % 2 === 0;
    insert.run(s.year, null, null, 'cost_cap', minor ? 3 : 5, null, bigSpender.team_id, `${bigSpender.name} found in ${minor ? 'minor' : 'material'} breach of the cost cap`, minor ? `An Accepted Breach Agreement: a financial penalty and a 10% cut to aero testing time.` : `A material overspend. A hefty fine and a significant reduction in wind-tunnel and CFD allocation.`, 0, 0, minor ? 500 : 3000, 0, null);
    try {
      db.prepare('UPDATE team_attributes SET cost_cap_strikes = cost_cap_strikes + 1, development_points = MAX(120, development_points - ?) WHERE team_id=?').run(minor ? 10 : 35, bigSpender.team_id);
    } catch {}
    count++;
  }
  return count;
}
export function applyWeekendRulings(db, weekendId) {
  const w = get(db, `SELECT rw.id, rw.round_number, rw.result_locked, s.year, t.name track
    FROM race_weekends rw JOIN seasons s ON s.id = rw.season_id JOIN tracks t ON t.id = rw.track_id WHERE rw.id = ?`, Number(weekendId));
  if (!w) throw new Error('Weekend not found');
  const mood = getPanelMood(db, w.year);
  if (!w.result_locked) revertWeekendMutations(db, w.id);
  db.prepare(`UPDATE fia_result_mutations SET bulletin_id = NULL WHERE bulletin_id IN
    (SELECT id FROM fia_bulletins WHERE race_weekend_id = ?)`).run(w.id);
  db.prepare('DELETE FROM fia_bulletins WHERE race_weekend_id = ?').run(w.id);
  const insert = db.prepare(`INSERT INTO fia_bulletins
    (season, round_number, race_weekend_id, kind, severity, driver_id, team_id, headline, ruling, grid_penalty, points_penalty, fine_k, race_ban, offense_number)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const n = generateForWeekend(db, {
    id: w.id,
    round_number: w.round_number,
    track: w.track,
    result_locked: w.result_locked
  }, w.year, mood, insert, {
    applyMutations: true
  });
  return {
    weekend_id: w.id,
    bulletins: n,
    panel: mood,
    locked: !!w.result_locked
  };
}
export function reopenApplyRelock(db, weekendId, fn) {
  const w = get(db, 'SELECT result_locked FROM race_weekends WHERE id = ?', Number(weekendId));
  if (!w) throw new Error('Weekend not found');
  const wasLocked = !!w.result_locked;
  if (wasLocked) db.prepare('UPDATE race_weekends SET result_locked = 0 WHERE id = ?').run(Number(weekendId));
  try {
    return fn();
  } finally {
    if (wasLocked) db.prepare('UPDATE race_weekends SET result_locked = 1 WHERE id = ?').run(Number(weekendId));
  }
}
export function listFiaBulletins(db, season) {
  let yr = season;
  if (!yr) yr = Number((get(db, 'SELECT year FROM seasons WHERE is_current = 1') ?? {}).year);
  const rows = all(db, `SELECT fb.*, d.name driver, t.name team, t.color_primary team_color
    FROM fia_bulletins fb LEFT JOIN drivers d ON d.id=fb.driver_id LEFT JOIN teams t ON t.id=fb.team_id
    WHERE fb.season=? ORDER BY fb.round_number DESC NULLS LAST, fb.severity DESC`, yr);
  const mood = get(db, 'SELECT mood, strictness FROM fia_panel_mood WHERE season = ?', yr);
  const mutations = all(db, `SELECT frm.*, d.name driver FROM fia_result_mutations frm
    LEFT JOIN drivers d ON d.id = frm.driver_id
    WHERE frm.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?)) ORDER BY frm.id`, yr);
  return {
    season: yr,
    panel: mood ?? null,
    bulletins: rows,
    mutations
  };
}
