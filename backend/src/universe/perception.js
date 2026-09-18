import { getSeedPerception } from './seed.js';
import { driverArchetype } from './legacy.js';
import { raceMediaLine } from './prose.js';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
const WETTISH = new Set(['wet', 'heavy_rain', 'light_rain', 'mixed', 'changing', 'extreme']);
function mediaVerdict(db, driverId, weekendId, seasonId) {
  const last5 = db.prepare(`
    SELECT sr.finishing_position fp, sr.dnf, sr.dnf_reason, sr.grid_position gp,
           rw.round_number
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    WHERE sr.driver_id = ? AND sr.session_type = 'race' AND rw.season_id = ?
      AND rw.round_number <= (SELECT round_number FROM race_weekends WHERE id = ?)
    ORDER BY rw.round_number DESC LIMIT 5
  `).all(driverId, seasonId, weekendId);
  if (!last5.length) return null;
  const stats = {
    wins: last5.filter(r => r.fp === 1 && !r.dnf).length,
    podiums: last5.filter(r => !r.dnf && r.fp != null && r.fp <= 3).length,
    dnfs: last5.filter(r => r.dnf).length,
    crashes: last5.filter(r => r.dnf && /rash|ollision|ccident/i.test(r.dnf_reason ?? '')).length,
    points: last5.filter(r => !r.dnf && r.fp != null && r.fp <= 10).length,
    comebacks: last5.filter(r => !r.dnf && r.gp != null && r.fp != null && r.gp - r.fp >= 6).length,
    streak: 0
  };
  for (const r of last5) {
    if (r.fp === 1 && !r.dnf) stats.streak++;else break;
  }
  const d = db.prepare('SELECT id, name, nationality FROM drivers WHERE id = ?').get(driverId);
  if (!d) return null;
  return raceMediaLine({
    id: Number(d.id),
    name: d.name
  }, {
    archetype: driverArchetype(db, driverId),
    nationality: d.nationality,
    weekendId,
    stats
  });
}
export function updatePerceptionAfterRace(db, weekendId, {
  log = true
} = {}) {
  const w = db.prepare(`
    SELECT rw.id, rw.round_number, rw.weather, rw.season_id, s.year, rw.race_notes,
      (SELECT COUNT(*) FROM race_weekends WHERE season_id = rw.season_id) total_rounds
    FROM race_weekends rw JOIN seasons s ON s.id = rw.season_id WHERE rw.id = ?`).get(weekendId);
  if (!w) return 0;
  if (log && db.prepare('SELECT 1 FROM perception_history WHERE race_weekend_id=? LIMIT 1').get(weekendId)) return 0;
  db.prepare(`INSERT OR IGNORE INTO driver_profiles(driver_id) SELECT DISTINCT driver_id FROM session_results WHERE race_weekend_id=?`).run(weekendId);
  const results = db.prepare(`
    SELECT sr.driver_id, sr.finishing_position fp, sr.grid_position gp, sr.points,
           sr.dnf, sr.dnf_reason, d.name, dth.team_id
    FROM session_results sr
    JOIN drivers d ON d.id = sr.driver_id
    LEFT JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = ?
    WHERE sr.race_weekend_id = ? AND sr.session_type = 'race'
  `).all(w.year, weekendId);
  if (!results.length) return 0;
  const wet = WETTISH.has(w.weather);
  const byTeam = {};
  for (const r of results) if (r.team_id) (byTeam[r.team_id] ??= []).push(r);
  const gapAt = throughRound => {
    const s = db.prepare(`
      SELECT sr.driver_id, SUM(sr.points) pts FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE rw.season_id = ? AND rw.round_number <= ? AND sr.session_type IN ('race','sprint')
      GROUP BY sr.driver_id ORDER BY pts DESC LIMIT 2
    `).all(Number(w.season_id), throughRound);
    if (s.length < 2) return null;
    return {
      leader: Number(s[0].driver_id),
      gap: Number(s[0].pts) - Number(s[1].pts)
    };
  };
  const now = gapAt(Number(w.round_number));
  const prev = gapAt(Number(w.round_number) - 1);
  const roundsLeftNow = Number(w.total_rounds) - Number(w.round_number);
  const roundsLeftPrev = roundsLeftNow + 1;
  const clinchedNow = now && now.gap > roundsLeftNow * 33;
  const clinchedPrev = prev && prev.gap > roundsLeftPrev * 33;
  const clinchedBy = clinchedNow && !clinchedPrev ? now.leader : null;
  const getProfile = db.prepare('SELECT fan_popularity, media_pressure, leadership, team_reputation, social_followers FROM driver_profiles WHERE driver_id = ?');
  const saveProfile = db.prepare(`
    UPDATE driver_profiles SET fan_popularity = ?, media_pressure = ?, leadership = ?,
      team_reputation = ?, media_reputation = COALESCE(?, media_reputation), social_followers = ?
    WHERE driver_id = ?`);
  const logRow = db.prepare(`
    INSERT INTO perception_history
      (driver_id, race_weekend_id, season, round_number, fan_popularity, media_pressure,
       team_reputation, leadership, media_verdict, change_reason)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const logFollowers = db.prepare(`
    INSERT INTO follower_history (driver_id, race_weekend_id, season, round_number, followers, delta, reason)
    VALUES (?,?,?,?,?,?,?)`);
  let updated = 0;
  for (const r of results) {
    const p = getProfile.get(Number(r.driver_id));
    if (!p) continue;
    let pop = Number(p.fan_popularity),
      press = Number(p.media_pressure);
    let lead = Number(p.leadership),
      trep = Number(p.team_reputation);
    const reasons = [];
    const isCrash = r.dnf && /rash|ollision|ccident/i.test(r.dnf_reason ?? '');
    const gained = !r.dnf && r.gp != null && r.fp != null ? r.gp - r.fp : 0;
    if (!r.dnf && r.fp === 1) {
      pop += 2;
      press -= 6;
      trep += 2;
      lead += 1;
      reasons.push(wet ? 'wet-weather victory (+pop, ++rep)' : 'race victory');
      if (wet) pop += 2;
      if (r.gp != null && r.gp >= 10) {
        pop += 2;
        reasons.push(`won from P${r.gp} — instant folklore`);
      }
    } else if (!r.dnf && r.fp != null && r.fp <= 3) {
      pop += 1;
      press -= 3;
      trep += 1;
      reasons.push(`podium (P${r.fp})`);
    } else if (!r.dnf && r.fp != null && r.fp <= 10) {
      press -= 1;
      reasons.push('points finish');
    }
    if (isCrash) {
      pop -= 1;
      press += 8;
      trep -= 2;
      reasons.push(`crashed out (${r.dnf_reason})`);
    } else if (r.dnf) {
      press += 2;
      reasons.push(`mechanical DNF — sympathy, but pressure builds`);
    }
    if (gained >= 8) {
      pop += 2;
      reasons.push(`+${gained} places — comeback drive`);
    }
    if (gained <= -6) {
      press += 3;
      reasons.push(`${gained} places lost from the grid`);
    }
    const mate = (byTeam[r.team_id] ?? []).find(x => Number(x.driver_id) !== Number(r.driver_id));
    if (mate) {
      const my = r.dnf ? 99 : r.fp ?? 99,
        their = mate.dnf ? 99 : mate.fp ?? 99;
      if (my < their) press -= 1;else if (their < my) {
        press += 2;
        if (their < my - 8) reasons.push('soundly beaten by the other garage');
      }
    }
    if (clinchedBy === Number(r.driver_id)) {
      pop += 4;
      lead += 2;
      press -= 15;
      reasons.push('CLINCHED THE WORLD CHAMPIONSHIP');
    }
    press = 30 + (press - 30) * 0.97;
    pop = clamp(pop, 15, 99);
    press = clamp(press, 0, 100);
    lead = clamp(lead, 20, 99);
    trep = clamp(trep, 20, 99);
    const prevFollowers = Number(p.social_followers ?? 0);
    let fDelta = 0;
    const fReasons = [];
    if (!r.dnf && r.fp === 1) {
      fDelta += 220_000;
      fReasons.push('a race win');
      if (r.gp >= 10) {
        fDelta += 350_000;
        fReasons.push('a stunning comeback win');
      }
      if (wet) fDelta += 150_000;
    } else if (!r.dnf && r.fp <= 3) {
      fDelta += 90_000;
      fReasons.push('a podium');
    } else if (!r.dnf && r.fp <= 10) {
      fDelta += 25_000;
    }
    if (w.race_notes) {
      const lowerNotes = w.race_notes.toLowerCase();
      const snLower = (d.name.split(' ').pop() || '').toLowerCase();
      if (lowerNotes.includes(snLower)) {
        if (lowerNotes.includes('crash') || lowerNotes.includes('incident') || lowerNotes.includes('penalty') || lowerNotes.includes('disaster') || lowerNotes.includes('mistake')) {
          fDelta -= 150_000;
          fReasons.push('featured in controversial race drama');
        } else if (lowerNotes.includes('brilliant') || lowerNotes.includes('masterclass') || lowerNotes.includes('stunning') || lowerNotes.includes('dominant') || lowerNotes.includes('heroic') || lowerNotes.includes('incredible')) {
          fDelta += 500_000;
          fReasons.push('went viral for a legendary performance');
        } else {
          fDelta += 120_000;
          fReasons.push('was a major talking point on social media');
        }
      }
    }
    if (gained >= 8) {
      fDelta += 120_000;
      fReasons.push('the drive of the day');
    }
    if (isCrash) {
      fDelta -= 60_000;
      fReasons.push('a costly crash');
    }
    if (clinchedBy === Number(r.driver_id)) {
      fDelta += 1_500_000;
      fReasons.push('WINNING THE WORLD CHAMPIONSHIP');
    }
    fDelta += Math.round((pop - 55) * 3_000);
    const newFollowers = Math.max(50_000, prevFollowers + fDelta);
    const verdict = mediaVerdict(db, Number(r.driver_id), weekendId, Number(w.season_id));
    saveProfile.run(pop, press, lead, trep, verdict, newFollowers, Number(r.driver_id));
    if (log && (reasons.length || verdict)) {
      logRow.run(Number(r.driver_id), weekendId, w.year, Number(w.round_number), pop, press, trep, lead, verdict, reasons.join(' · ') || 'steady weekend');
    }
    const realDelta = newFollowers - prevFollowers;
    if (log) logFollowers.run(Number(r.driver_id), weekendId, w.year, Number(w.round_number), newFollowers, realDelta, fReasons.length ? fReasons.join(', ') : 'organic drift');
    updated++;
  }
  return updated;
}
export function applyDiscreteEffect(db, driverId, {
  pop = 0,
  press = 0,
  lead = 0,
  trep = 0,
  followers = 0,
  reason = 'event',
  season = null,
  round = null,
  weekendId = null
} = {}) {
  const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const p = db.prepare('SELECT fan_popularity, media_pressure, leadership, team_reputation, social_followers FROM driver_profiles WHERE driver_id = ?').get(Number(driverId));
  if (!p) return null;
  const npop = cl(Number(p.fan_popularity) + pop, 15, 99);
  const npress = cl(Number(p.media_pressure) + press, 0, 100);
  const nlead = cl(Number(p.leadership) + lead, 20, 99);
  const ntrep = cl(Number(p.team_reputation) + trep, 20, 99);
  const nfoll = Math.max(50_000, Number(p.social_followers ?? 0) + followers);
  db.prepare('UPDATE driver_profiles SET fan_popularity = ?, media_pressure = ?, leadership = ?, team_reputation = ?, social_followers = ? WHERE driver_id = ?').run(npop, npress, nlead, ntrep, nfoll, Number(driverId));
  db.prepare(`INSERT INTO perception_history
    (driver_id, race_weekend_id, season, round_number, fan_popularity, media_pressure, team_reputation, leadership, media_verdict, change_reason)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(Number(driverId), weekendId, season, round, npop, npress, ntrep, nlead, null, reason);
  if (followers) db.prepare(`INSERT INTO follower_history (driver_id, race_weekend_id, season, round_number, followers, delta, reason)
    VALUES (?,?,?,?,?,?,?)`).run(Number(driverId), weekendId, season, round, nfoll, followers, reason);
  return {
    fan_popularity: npop,
    media_pressure: npress,
    leadership: nlead,
    team_reputation: ntrep,
    social_followers: nfoll
  };
}
export function resetAndReplayPerception(db) {
  const seeds = getSeedPerception();
  db.exec('DELETE FROM perception_history');
  db.exec('DELETE FROM follower_history');
  for (const [name, s] of Object.entries(seeds)) {
    const seedFollowers = Math.round(Math.pow(s.fan_popularity / 100, 3) * 8_000_000) + 300_000;
    db.prepare(`
      UPDATE driver_profiles SET fan_popularity = ?, leadership = ?, team_reputation = ?, media_pressure = 30, social_followers = ?
      WHERE driver_id = (SELECT id FROM drivers WHERE name = ?)
    `).run(s.fan_popularity, s.leadership, s.team_reputation, seedFollowers, name);
  }
  const weekends = db.prepare(`
    SELECT rw.id FROM race_weekends rw
    JOIN seasons s ON s.id = rw.season_id
    WHERE EXISTS (SELECT 1 FROM session_results sr WHERE sr.race_weekend_id = rw.id AND sr.session_type = 'race')
    ORDER BY s.year, rw.round_number
  `).all();
  let n = 0;
  for (const w of weekends) n += updatePerceptionAfterRace(db, Number(w.id));
  return {
    weekends: weekends.length,
    driver_updates: n
  };
}
