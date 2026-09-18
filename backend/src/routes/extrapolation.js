import { rebuildVerifiedCareers } from '../history.js';
import { Router } from 'express';
import { scanHighlights } from './entry.js';
import { generateAndSaveNarrative } from './narrative.js';
import { anyProviderConfigured } from '../ai/provider.js';
import { loadUniverseContext, attrQualiAdj, attrRaceAdj, attrStartAdj, attrSigmaMult, reliabilityFor, pickDnfReason, rollWeather, rollSafetyCars, tyreStrategyNotes, updateConfidenceAfterRace, maybeUpgradeEvent, TYRE_SETS, fitnessAdj } from '../universe/simLayers.js';
import { generateNewsForWeekend } from '../universe/news.js';
import { updatePerceptionAfterRace } from '../universe/perception.js';
import { generateLapData } from '../universe/laps.js';
const F1_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];
const DNF_REASONS = ['Power unit', 'Hydraulics', 'Collision', 'Accident', 'Gearbox', 'Suspension', 'Brakes', 'Engine failure', 'Electrical'];
function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = Math.imul(s + 0x6d2b79f5, s + 0x6d2b79f5);
    s ^= s << 17;
    s ^= s >> 13;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
function gauss(rand, mean = 0, sd = 1) {
  const u = Math.max(rand(), 1e-10),
    v = rand();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function circuitType(trackName = '', country = '') {
  const t = (trackName + ' ' + country).toLowerCase();
  if (/monaco|baku|azerbaijan|singapore|las vegas|miami|jeddah|saudi/.test(t)) return 'street';
  if (/monza|italy(?!.*hali)|spa|belgi|silverstone|britain|interlagos|brazil/.test(t)) return 'power';
  if (/hungar|budapest|zandvoort|nether|lusail|qatar|suzuka|japan/.test(t)) return 'tech';
  return 'mixed';
}
const CIRCUIT_SIGMA = {
  power: 1.3,
  street: 2.2,
  tech: 1.5,
  mixed: 1.7
};
const NOISE_CAP = 2.5;
const CIRCUIT_DNF = {
  power: 0.9,
  street: 1.5,
  tech: 1.0,
  mixed: 1.0
};
const WET_CHANCE = 0.12;
function wetSkill(driverId) {
  let h = Math.imul(driverId + 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  return ((h >>> 8) % 1000 / 1000 - 0.5) * 3.0;
}
function makeSeed(year, round) {
  const base = ((year & 0xFFFF) * 1000 + round) * 137;
  const nonce = (Date.now() ^ Math.random() * 0xFFFFFFFF) >>> 0;
  return (base ^ nonce) >>> 0;
}
function updateForm(form, raceResults) {
  for (const r of raceResults) {
    const prev = form[r.driver_id] ?? 0;
    const delta = r.dnf ? -0.4 : r._expected != null && r.finishing_position != null ? (r._expected - r.finishing_position) * 0.25 : 0;
    form[r.driver_id] = Math.max(-1.8, Math.min(1.8, prev * 0.6 - delta));
  }
}
function buildAllTrackHistories(db, trackIds, currentYear) {
  if (!trackIds.length) return {};
  const placeholders = trackIds.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT sr.driver_id, rw.track_id, sr.finishing_position, s.year
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    WHERE rw.track_id IN (${placeholders})
      AND sr.session_type = 'race'
      AND sr.classified = 1
      AND sr.finishing_position IS NOT NULL
      AND s.year < ?
    ORDER BY s.year DESC
  `).all(...trackIds, currentYear);
  const byTrack = {};
  for (const r of rows) {
    const tid = Number(r.track_id),
      did = Number(r.driver_id);
    if (!byTrack[tid]) byTrack[tid] = {};
    if (!byTrack[tid][did]) byTrack[tid][did] = [];
    byTrack[tid][did].push({
      pos: r.finishing_position,
      year: r.year
    });
  }
  const result = {};
  for (const [tid, driverMap] of Object.entries(byTrack)) {
    result[Number(tid)] = {};
    for (const [did, entries] of Object.entries(driverMap)) {
      const weight = e => Math.max(1, 4 - (currentYear - e.year));
      const wSum = entries.reduce((s, e) => s + e.pos * weight(e), 0);
      const wTot = entries.reduce((s, e) => s + weight(e), 0);
      result[Number(tid)][Number(did)] = wSum / wTot;
    }
  }
  return result;
}
function buildTeamMomentum(db, seasonId, year) {
  const rows = db.prepare(`
    SELECT t.name AS team, rw.round_number,
           AVG(sr.finishing_position) FILTER (WHERE sr.classified = 1) AS avg_pos
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = ?
    JOIN teams t ON t.id = dth.team_id
    WHERE rw.season_id = ? AND sr.session_type = 'race' AND rw.is_extrapolated = 0
    GROUP BY t.name, rw.round_number
    ORDER BY rw.round_number
  `).all(year, seasonId);
  const byTeam = {};
  for (const r of rows) {
    if (r.avg_pos == null) continue;
    if (!byTeam[r.team]) byTeam[r.team] = [];
    byTeam[r.team].push({
      round: r.round_number,
      avgPos: r.avg_pos
    });
  }
  const momentum = {};
  for (const [team, rounds] of Object.entries(byTeam)) {
    if (rounds.length < 2) {
      momentum[team] = 0;
      continue;
    }
    const half = Math.ceil(rounds.length / 2);
    const earlyAvg = rounds.slice(0, half).reduce((s, r) => s + r.avgPos, 0) / half;
    const lateAvg = rounds.slice(-half).reduce((s, r) => s + r.avgPos, 0) / half;
    momentum[team] = earlyAvg - lateAvg;
  }
  return momentum;
}
function buildProfiles(db, seasonId, year, teamMomentum, uni = null) {
  const teamDelta = team => {
    const d = Number(uni?.teamAttrs?.[team]?.performance_delta ?? 0);
    return Math.max(-1.2, Math.min(1.2, d));
  };
  const roundWeight = (round, totalRealRounds) => {
    const fromEnd = totalRealRounds - round;
    if (fromEnd <= 2) return 3.0;
    if (fromEnd <= 5) return 1.7;
    return 1.0;
  };
  const rawResults = db.prepare(`
    SELECT rw.round_number, sr.driver_id, sr.finishing_position, sr.dnf
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    WHERE rw.season_id = ? AND sr.session_type = 'race' AND rw.is_extrapolated = 0
    ORDER BY rw.round_number ASC
  `).all(seasonId);
  const maxRealRound = rawResults.length ? Math.max(...rawResults.map(r => r.round_number)) : 0;
  const driverMeta = db.prepare(`
    SELECT d.id, d.name, d.is_fictional,
           t.name AS team, t.id AS team_id,
           COALESCE(csp.world_championships, csh.world_championships, 0) AS wc,
           COALESCE(csh.wins    / NULLIF(csh.race_starts, 0), 0)  AS hist_win_rate,
           COALESCE(csh.podiums / NULLIF(csh.race_starts, 0), 0)  AS hist_pod_rate
    FROM drivers d
    JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?
    JOIN teams t ON t.id = dth.team_id
    LEFT JOIN career_stats_historical  csh ON csh.driver_id = d.id
    LEFT JOIN career_stats_precomputed csp ON csp.driver_id = d.id
  `).all(year);
  const prevAvgRows = db.prepare(`
    SELECT sr.driver_id,
           AVG(sr.finishing_position) FILTER (WHERE sr.classified = 1) AS avg_pos
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s        ON s.id  = rw.season_id
    WHERE s.year = ? AND sr.session_type = 'race'
    GROUP BY sr.driver_id
  `).all(year - 1);
  const prevAvg = {};
  for (const r of prevAvgRows) {
    if (r.avg_pos != null) prevAvg[Number(r.driver_id)] = Number(r.avg_pos);
  }
  const gridRaceCountRows = db.prepare(`
    SELECT sr.driver_id, COUNT(*) AS total_races
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    WHERE rw.is_extrapolated = 0 AND sr.session_type = 'race'
    GROUP BY sr.driver_id
  `).all();
  const gridRaceCount = {};
  for (const r of gridRaceCountRows) gridRaceCount[Number(r.driver_id)] = r.total_races;
  const byDriver = {};
  for (const d of driverMeta) {
    byDriver[Number(d.id)] = {
      ...d,
      id: Number(d.id),
      races: [],
      dnfCount: 0
    };
  }
  for (const r of rawResults) {
    const did = Number(r.driver_id);
    if (!byDriver[did]) continue;
    if (r.dnf) byDriver[did].dnfCount++;
    byDriver[did].races.push({
      round: r.round_number,
      pos: r.finishing_position,
      dnf: !!r.dnf,
      w: roundWeight(r.round_number, maxRealRound)
    });
  }
  const profiles = [];
  for (const [idStr, d] of Object.entries(byDriver)) {
    const id = Number(idStr);
    const races = d.races;
    if (races.length === 0) {
      let baseExpectedPos;
      const histPedigree = Math.max(2.5, Math.min(16, 14 - d.wc * 1.2 - d.hist_win_rate * 6.0 - d.hist_pod_rate * 2.0));
      if (prevAvg[id] != null) {
        if (!d.is_fictional && (d.wc >= 1 || d.hist_win_rate >= 0.15)) {
          const pedigreeWeight = Math.min(0.45, 0.20 + d.wc * 0.05 + d.hist_win_rate * 0.1);
          baseExpectedPos = Math.max(2.0, Math.min(20, (1 - pedigreeWeight) * prevAvg[id] + pedigreeWeight * histPedigree));
        } else {
          const totalRaces = gridRaceCount[id] ?? 0;
          const MIDFIELD = 12.0;
          const FULL_TRUST_AT = 60;
          const regressionStr = Math.max(0, 1 - totalRaces / FULL_TRUST_AT) * 0.4;
          baseExpectedPos = Math.max(2.0, Math.min(20, prevAvg[id] + regressionStr * (MIDFIELD - prevAvg[id])));
        }
      } else {
        baseExpectedPos = histPedigree;
      }
      profiles.push({
        id,
        name: d.name,
        team: d.team,
        team_id: d.team_id,
        baseExpectedPos: Math.max(1.5, baseExpectedPos + teamDelta(d.team)),
        trajectory: 0,
        dnfRate: 0.10
      });
      continue;
    }
    const finishedRaces = races.filter(r => !r.dnf && r.pos != null);
    let wpsum = 0,
      wtot = 0;
    finishedRaces.forEach(r => {
      wpsum += r.pos * r.w;
      wtot += r.w;
    });
    const weightedAvgPos = wtot > 0 ? wpsum / wtot : 14;
    const sorted = [...races].sort((a, b) => a.round - b.round);
    const scoreOf = r => r.dnf ? 0 : r.pos != null ? 1.0 - (r.pos - 1) / 21 * 0.95 : 0;
    const early = sorted.slice(0, 3);
    const late = sorted.slice(-3);
    const earlyAvg = early.reduce((s, r) => s + scoreOf(r), 0) / (early.length || 1);
    const lateAvg = late.reduce((s, r) => s + scoreOf(r), 0) / (late.length || 1);
    const trajectory = lateAvg - earlyAvg;
    const dnfRate = Math.max(0.06, Math.min(0.28, d.dnfCount / races.length));
    const momentum = teamMomentum[d.team] ?? 0;
    const momentumBonus = -momentum * 0.4;
    const baseExpectedPos = Math.max(1.5, Math.min(20, weightedAvgPos + momentumBonus + teamDelta(d.team)));
    profiles.push({
      id,
      name: d.name,
      team: d.team,
      team_id: d.team_id,
      baseExpectedPos,
      trajectory,
      dnfRate
    });
  }
  return profiles;
}
function simulateRace(profiles, round, totalRounds, firstSimRound, rand, isSprint, circType, trackBonuses, directorOpts = {}, raceCtx = {}) {
  const n = profiles.length;
  const {
    wet = false,
    wetFactor: wf = null,
    form = {},
    uni = null,
    lateSeason = false,
    safetyCars = 0
  } = raceCtx;
  const wetFactor = wf != null ? wf : wet ? 1.0 : 0;
  const {
    force_winner_id = null,
    force_pole_id = null,
    force_dnf_ids = [],
    dark_horse_id = null,
    chaos = false,
    reliability_curse_team = null,
    boost_team = null,
    legendary_race = false,
    championship_finale = false,
    upset_mode = false,
    reliability_disaster = false
  } = directorOpts;
  const FIELD_COMPRESS = 0.44;
  const fieldMean = profiles.reduce((s, p) => s + p.baseExpectedPos, 0) / (profiles.length || 1);
  const compress = base => fieldMean + (base - fieldMean) * (1 - FIELD_COMPRESS);
  const compressedBase = profiles.map(p => compress(p.baseExpectedPos)).sort((a, b) => a - b);
  const median = compressedBase[Math.floor(compressedBase.length / 2)] ?? 12;
  const adjustedProfiles = profiles.map(p => {
    let base = compress(p.baseExpectedPos);
    if (dark_horse_id && p.id === Number(dark_horse_id)) base -= 5;
    if (boost_team && p.team === boost_team) base -= 2;
    if (upset_mode) base += base < median ? 2.4 : -1.6;
    return {
      ...p,
      baseExpectedPos: Math.max(1.2, base)
    };
  });
  const prog = Math.max(0, Math.min(1, (round - firstSimRound) / Math.max(totalRounds - firstSimRound, 1)));
  const teamDay = {};
  for (const p of adjustedProfiles) {
    if (!(p.team in teamDay)) teamDay[p.team] = gauss(rand, 0, 0.7);
  }
  const sigma = (CIRCUIT_SIGMA[circType] ?? CIRCUIT_SIGMA.mixed) * (chaos ? 1.8 : 1.0) * (1 + 0.5 * wetFactor) * (legendary_race ? 1.9 : 1.0) * (1 + 0.08 * safetyCars);
  const dnfMult = (CIRCUIT_DNF[circType] ?? CIRCUIT_DNF.mixed) * (chaos ? 1.4 : 1.0) * (1 + 0.4 * wetFactor) * (legendary_race ? 1.2 : 1.0) * (reliability_disaster ? 2.2 : 1.0);
  const pts = isSprint ? SPRINT_POINTS : F1_POINTS;
  const degFactor = TYRE_SETS[circType]?.deg ?? 0.9;
  const forceDnfSet = new Set(force_dnf_ids.map(Number).filter(Boolean));
  const forceWinnerId = force_winner_id ? Number(force_winner_id) : null;
  const forcePoleId = !isSprint && force_pole_id ? Number(force_pole_id) : null;
  const wetAdjFor = id => uni?.attrs?.[id] ? (75 - Number(uni.attrs[id].wet_weather)) * 0.10 : wetSkill(id);
  let gridMap;
  if (raceCtx.fixedGrid && Object.keys(raceCtx.fixedGrid).length) {
    gridMap = {};
    let nextSlot = Object.keys(raceCtx.fixedGrid).length + 1;
    for (const p of adjustedProfiles) {
      gridMap[p.id] = raceCtx.fixedGrid[p.id] ?? nextSlot++;
    }
  } else {
    const qualSigma = Math.max(sigma * 1.6, 3.6) * (1 + 0.2 * wetFactor);
    const qualOrder = adjustedProfiles.map(p => ({
      id: p.id,
      roll: p.id === forcePoleId ? -9999 : p.baseExpectedPos + (form[p.id] ?? 0) * 0.5 + teamDay[p.team] * 0.5 + wetFactor * wetAdjFor(p.id) * 0.7 + (uni ? attrQualiAdj(uni, p.id) : 0) + gauss(rand, 0, qualSigma * (uni ? attrSigmaMult(uni, p.id) : 1))
    })).sort((a, b) => a.roll - b.roll);
    gridMap = Object.fromEntries(qualOrder.map((d, i) => [d.id, i + 1]));
  }
  const contested = adjustedProfiles.map(p => {
    const trajShift = -p.trajectory * prog * 8;
    const histCircuitAvg = trackBonuses[p.id];
    const circuitBonus = histCircuitAvg != null ? (histCircuitAvg - p.baseExpectedPos) * 0.25 : 0;
    let attrAdj = 0;
    if (uni) {
      attrAdj = attrRaceAdj(uni, p.id, {
        degFactor,
        lateSeason: lateSeason || championship_finale
      });
      if (championship_finale && uni.contenders.has(p.id)) attrAdj *= 2;
    }
    const pacePos = Math.max(1.0, Math.min(n, p.baseExpectedPos + trajShift + circuitBonus + (form[p.id] ?? 0) + teamDay[p.team] + attrAdj + wetFactor * wetAdjFor(p.id) + (uni ? fitnessAdj(uni, p.id, round) : 0)));
    const gridWeight = legendary_race ? 0.12 : 0.25;
    const expectedPos = isSprint ? pacePos : Math.max(1.0, Math.min(n, (1 - gridWeight) * pacePos + gridWeight * gridMap[p.id] + (uni ? attrStartAdj(uni, p.id) : 0)));
    const driverSigma = sigma * (uni ? attrSigmaMult(uni, p.id) : 1);
    const rawNoise = gauss(rand, 0, driverSigma);
    const noise = Math.max(-NOISE_CAP * driverSigma, Math.min(NOISE_CAP * driverSigma, rawNoise));
    const isWinner = !isSprint && forceWinnerId === p.id;
    const isForcedDnf = !isSprint && forceDnfSet.has(p.id);
    const rel = uni ? reliabilityFor(uni, p.id, p.team) : {
      dnfMult: 1,
      weakest: null
    };
    let effectiveDnfRate = p.dnfRate * rel.dnfMult + (uni ? Math.max(0, Number(uni.attrs[p.id]?.aggression ?? 75) - 75) * 0.0008 : 0);
    if (reliability_curse_team && p.team === reliability_curse_team) {
      effectiveDnfRate = Math.min(0.9, effectiveDnfRate * 3.0);
    }
    const dnfChance = effectiveDnfRate * dnfMult * (isSprint ? 0.35 : 1.0);
    const dnfRoll = rand();
    const dnf = isForcedDnf ? true : isWinner ? false : dnfRoll < dnfChance;
    const roll = isWinner ? -9999 : expectedPos + noise;
    return {
      ...p,
      roll,
      dnf,
      dnfRoll,
      expectedPos,
      isForcedDnf,
      isWinner,
      _relWeakest: rel.weakest
    };
  });
  const baseCap = isSprint ? 1 : circType === 'street' ? 4 : 3;
  const maxDnfs = baseCap + (!isSprint && (wetFactor > 0 || chaos) ? 1 : 0) + (!isSprint && reliability_disaster ? 2 : 0);
  const forcedDnfs = contested.filter(d => d.isForcedDnf);
  const naturalDnfs = contested.filter(d => d.dnf && !d.isForcedDnf);
  const naturalCap = Math.max(0, maxDnfs - forcedDnfs.length);
  if (naturalDnfs.length > naturalCap) {
    naturalDnfs.sort((a, b) => a.dnfRoll - b.dnfRoll);
    naturalDnfs.slice(naturalCap).forEach(d => {
      d.dnf = false;
    });
  }
  const finishers = contested.filter(d => !d.dnf).sort((a, b) => a.roll - b.roll);
  const dnfs = contested.filter(d => d.dnf);
  finishers.forEach((d, i) => {
    d.finishing_position = i + 1;
    d.points = pts[i] ?? 0;
  });
  dnfs.forEach(d => {
    d.finishing_position = null;
    d.points = 0;
  });
  if (!isSprint && finishers.length > 0) {
    const flIdx = Math.floor(rand() * Math.min(5, finishers.length));
    const fl = finishers[flIdx];
    fl.fastest_lap = true;
  }
  return [...finishers, ...dnfs].map(d => ({
    driver_id: d.id,
    qualifying_position: isSprint ? null : gridMap[d.id],
    grid_position: isSprint ? null : gridMap[d.id],
    finishing_position: d.finishing_position ?? null,
    classified: d.dnf ? 0 : 1,
    points: d.points ?? 0,
    dnf: d.dnf ? 1 : 0,
    dnf_reason: d.dnf ? uni ? pickDnfReason(rand, d._relWeakest, Number(uni.attrs[d.id]?.aggression ?? 75)) : dnfReason(rand) : null,
    fastest_lap: d.fastest_lap ? 1 : 0,
    podium: d.finishing_position != null && d.finishing_position <= 3 ? 1 : 0,
    _expected: d.expectedPos
  }));
}
function dnfReason(rand) {
  return DNF_REASONS[Math.floor(rand() * DNF_REASONS.length)];
}
function getSeasonByYear(db, year) {
  return db.prepare('SELECT id, year FROM seasons WHERE year = ?').get(Number(year));
}
const insertResult = db => db.prepare(`
  INSERT INTO session_results
    (race_weekend_id, driver_id, session_type, qualifying_position, grid_position,
     finishing_position, classified, points, dnf, dnf_reason, fastest_lap, podium)
  VALUES (:wid, :did, :st, :qp, :gp, :fp, :cls, :pts, :dnf, :dnfr, :fl, :pod)
  ON CONFLICT(race_weekend_id, driver_id, session_type) DO UPDATE SET
    qualifying_position = excluded.qualifying_position,
    grid_position       = excluded.grid_position,
    finishing_position  = excluded.finishing_position,
    classified          = excluded.classified,
    points              = excluded.points,
    dnf                 = excluded.dnf,
    dnf_reason          = excluded.dnf_reason,
    fastest_lap         = excluded.fastest_lap,
    podium              = excluded.podium
`);
function wipeExtrapolatedRace(db, raceWeekendId) {
  db.prepare('DELETE FROM session_results WHERE race_weekend_id = ?').run(raceWeekendId);
  db.prepare('UPDATE race_weekends SET is_extrapolated = 0 WHERE id = ?').run(raceWeekendId);
}
function persistRaceResults(db, rwId, raceResults, sprintResults) {
  const ins = insertResult(db);
  const markExtrap = db.prepare("UPDATE race_weekends SET is_extrapolated = 1,result_origin='simulation' WHERE id = ?");
  const finishMap = new Map();
  for (const r of raceResults) {
    finishMap.set(r.driver_id, r.dnf ? 999 : r.finishing_position);
    ins.run({
      wid: rwId,
      did: r.driver_id,
      st: 'race',
      qp: r.qualifying_position,
      gp: r.grid_position,
      fp: r.finishing_position,
      cls: r.classified,
      pts: r.points,
      dnf: r.dnf,
      dnfr: r.dnf_reason,
      fl: r.fastest_lap,
      pod: r.podium
    });
    if (r.qualifying_position != null) {
      ins.run({
        wid: rwId,
        did: r.driver_id,
        st: 'qualifying',
        qp: r.qualifying_position,
        gp: r.qualifying_position,
        fp: r.qualifying_position,
        cls: 1,
        pts: 0,
        dnf: 0,
        dnfr: null,
        fl: 0,
        pod: 0
      });
    }
  }
  if (sprintResults) {
    for (const r of sprintResults) {
      ins.run({
        wid: rwId,
        did: r.driver_id,
        st: 'sprint',
        qp: null,
        gp: null,
        fp: r.finishing_position,
        cls: r.classified,
        pts: r.points,
        dnf: r.dnf,
        dnfr: r.dnf_reason,
        fl: 0,
        pod: r.podium
      });
    }
  }
  const preds = db.prepare('SELECT id, driver_a_id, driver_b_id, predicted_id FROM user_predictions WHERE resolved = 0 AND kind = ?').all('h2h');
  const updatePred = db.prepare('UPDATE user_predictions SET race_weekend_id = ?, actual_id = ?, correct = ?, resolved = 1 WHERE id = ?');
  for (const p of preds) {
    const aPos = finishMap.get(p.driver_a_id) ?? 999;
    const bPos = finishMap.get(p.driver_b_id) ?? 999;
    if (aPos === 999 && bPos === 999) {
      updatePred.run(rwId, null, 0, p.id);
    } else {
      const actual_id = aPos < bPos ? p.driver_a_id : p.driver_b_id;
      const correct = actual_id === p.predicted_id ? 1 : 0;
      updatePred.run(rwId, actual_id, correct, p.id);
    }
  }
  markExtrap.run(rwId);
  try {
    generateLapData(db, rwId);
  } catch (e) {
    console.error('[laps]', e.message);
  }
}
export function extrapolationRouter(db) {
  const router = Router();
  router.get('/status', (_req, res) => {
    const season = db.prepare('SELECT id FROM seasons WHERE is_current = 1').get() ?? db.prepare('SELECT id FROM seasons ORDER BY year DESC LIMIT 1').get();
    if (!season) return res.json({
      extrapolated: false,
      extrapolated_count: 0,
      pending_count: 0
    });
    const sid = Number(season.id);
    const extrap = Number(db.prepare(`SELECT COUNT(*) AS n FROM race_weekends WHERE season_id = ? AND is_extrapolated = 1`).get(sid).n);
    const pending = Number(db.prepare(`
      SELECT COUNT(*) AS n FROM race_weekends rw
      WHERE rw.season_id = ? AND rw.is_extrapolated = 0
        AND NOT EXISTS (SELECT 1 FROM session_results sr
                        WHERE sr.race_weekend_id = rw.id AND sr.session_type = 'race')
    `).get(sid).n);
    res.json({
      extrapolated: extrap > 0,
      extrapolated_count: extrap,
      pending_count: pending
    });
  });
  router.get('/:year/drivers', (req, res) => {
    const year = Number(req.params.year);
    const season = getSeasonByYear(db, year);
    if (!season) return res.json([]);
    const drivers = db.prepare(`
      SELECT d.id, d.name, t.name AS team
      FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id
      JOIN teams t ON t.id = dth.team_id
      WHERE dth.season = ?
      ORDER BY d.name
    `).all(year);
    res.json(drivers);
  });
  router.post('/:year/race/:raceWeekendId', (req, res) => {
    const year = Number(req.params.year);
    const rwId = Number(req.params.raceWeekendId);
    const season = getSeasonByYear(db, year);
    if (!season) return res.status(404).json({
      error: `Season ${year} not found`
    });
    const rw = db.prepare(`
      SELECT rw.id, rw.round_number, rw.race_name, rw.is_sprint_weekend,
             rw.track_id, t.name AS track_name, t.country, rw.is_extrapolated, rw.result_locked
      FROM race_weekends rw
      LEFT JOIN tracks t ON t.id = rw.track_id
      WHERE rw.id = ? AND rw.season_id = ?
    `).get(rwId, season.id);
    if (!rw) return res.status(404).json({
      error: 'Race weekend not found in this season'
    });
    if (rw.result_locked) {
      return res.status(400).json({
        error: 'This result is locked. Unlock it first to re-simulate.'
      });
    }
    const hasReal = db.prepare(`
      SELECT 1 FROM session_results sr
      WHERE sr.race_weekend_id = ? AND sr.session_type = 'race'
        AND NOT EXISTS (
          SELECT 1 FROM race_weekends rw2
          WHERE rw2.id = sr.race_weekend_id AND rw2.is_extrapolated = 1
        )
    `).get(rwId);
    if (!rw.is_extrapolated && hasReal) {
      return res.status(400).json({
        error: 'Race already has real entered results'
      });
    }
    const rawOpts = req.body?.options ?? {};
    const directorOpts = parseDirectorOpts(rawOpts);
    const uni = loadUniverseContext(db, year);
    const teamMomentum = buildTeamMomentum(db, season.id, year);
    const profiles = buildProfiles(db, season.id, year, teamMomentum, uni);
    if (!profiles.length) return res.status(400).json({
      error: 'No driver profiles built'
    });
    applyUnderdogVictory(directorOpts, profiles);
    const allRounds = db.prepare(`SELECT round_number FROM race_weekends WHERE season_id = ? ORDER BY round_number`).all(season.id).map(r => r.round_number);
    const simRounds = db.prepare(`SELECT round_number FROM race_weekends WHERE season_id = ? AND is_extrapolated = 1 ORDER BY round_number`).all(season.id).map(r => r.round_number);
    const totalRounds = Math.max(...allRounds, rw.round_number);
    const firstSimRound = simRounds.length ? Math.min(...simRounds, rw.round_number) : rw.round_number;
    const trackHistories = buildAllTrackHistories(db, rw.track_id ? [rw.track_id] : [], year);
    const trackBonuses = rw.track_id ? trackHistories[rw.track_id] ?? {} : {};
    const circType = circuitType(rw.track_name, rw.country);
    const seed = makeSeed(year, rw.round_number);
    const rand = seededRand(seed);
    const weather = rollWeather(rand, {
      forceWet: directorOpts.wet_race,
      weatherChaos: directorOpts.weather_chaos
    });
    const safetyCars = rollSafetyCars(rand, circType, weather.wetFactor, directorOpts.chaos || directorOpts.legendary_race);
    const lateSeason = rw.round_number > totalRounds * 0.7;
    const raceCtx = {
      wet: weather.race !== 'dry',
      wetFactor: weather.wetFactor,
      form: {},
      uni,
      lateSeason,
      safetyCars
    };
    const raceResults = simulateRace(profiles, rw.round_number, totalRounds, firstSimRound, rand, false, circType, trackBonuses, directorOpts, raceCtx);
    const sprintResults = rw.is_sprint_weekend ? simulateRace(profiles, rw.round_number, totalRounds, firstSimRound, seededRand(seed + 5000), true, circType, trackBonuses, directorOpts, raceCtx) : null;
    const strategyNotes = tyreStrategyNotes(rand, raceResults, profiles, uni, circType, weather.race);
    const simDetails = JSON.stringify({
      quali_weather: weather.quali,
      compounds: TYRE_SETS[circType]?.compounds ?? null,
      strategy_notes: strategyNotes,
      circuit_type: circType
    });
    db.exec('BEGIN');
    try {
      wipeExtrapolatedRace(db, rwId);
      persistRaceResults(db, rwId, raceResults, sprintResults);
      db.prepare('UPDATE race_weekends SET weather = ?, safety_cars = ?, sim_details = ? WHERE id = ?').run(weather.race, safetyCars, simDetails, rwId);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    rebuildPrecomputed(db);
    try {
      updateConfidenceAfterRace(db, year, raceResults, year);
    } catch (e) {
      console.error('[confidence]', e.message);
    }
    try {
      scanHighlights(db, rwId, 'race', raceResults, year, null);
    } catch (e) {
      console.error('[highlights]', e.message);
    }
    try {
      updatePerceptionAfterRace(db, rwId);
    } catch (e) {
      console.error('[perception]', e.message);
    }
    try {
      generateNewsForWeekend(db, rwId);
    } catch (e) {
      console.error('[news]', e.message);
    }
    if (anyProviderConfigured()) {
      generateAndSaveNarrative(db, rwId).catch(e => console.error('[narrative]', e.message));
    }
    const winner = raceResults.find(r => r.finishing_position === 1);
    const winnerName = winner ? db.prepare('SELECT name FROM drivers WHERE id = ?').get(winner.driver_id)?.name : null;
    res.json({
      ok: true,
      round: rw.round_number,
      name: rw.race_name,
      winner: winnerName,
      circuit_type: circType,
      weather: weather.race,
      safety_cars: safetyCars,
      had_circuit_history: Object.keys(trackBonuses).length > 0
    });
  });
  router.post('/:year/race/:raceWeekendId/lock', (req, res) => {
    const rwId = Number(req.params.raceWeekendId);
    const lock = req.body?.lock !== false;
    const rw = db.prepare('SELECT id, is_extrapolated, result_locked FROM race_weekends WHERE id = ?').get(rwId);
    if (!rw) return res.status(404).json({
      error: 'Race weekend not found'
    });
    if (lock) {
      const hasResults = db.prepare(`SELECT 1 FROM session_results WHERE race_weekend_id = ? AND session_type = 'race' LIMIT 1`).get(rwId);
      if (!hasResults) return res.status(400).json({
        error: 'No results to lock'
      });
      db.prepare('UPDATE race_weekends SET result_locked = 1 WHERE id = ?').run(rwId);
    } else {
      db.prepare('UPDATE race_weekends SET result_locked = 0 WHERE id = ?').run(rwId);
    }
    res.json({
      ok: true,
      locked: !!lock
    });
  });
  router.delete('/:year', (req, res) => {
    const year = Number(req.params.year);
    if (!year || year < 2000 || year > 2100) {
      return res.status(400).json({
        error: 'Invalid year'
      });
    }
    const season = getSeasonByYear(db, year);
    if (!season) return res.status(404).json({
      error: `Season ${year} not found`
    });
    const seasonId = Number(season.id);
    const extrapWeekends = db.prepare(`SELECT id FROM race_weekends WHERE season_id = ? AND is_extrapolated = 1`).all(seasonId).map(r => Number(r.id));
    if (extrapWeekends.length === 0) {
      return res.json({
        ok: true,
        wiped: 0
      });
    }
    db.exec('BEGIN');
    try {
      for (const wid of extrapWeekends) {
        db.prepare('DELETE FROM session_results WHERE race_weekend_id = ?').run(wid);
        db.prepare('DELETE FROM race_highlights WHERE race_weekend_id = ?').run(wid);
        db.prepare('UPDATE race_weekends SET narrative = NULL WHERE id = ?').run(wid);
      }
      db.prepare(`UPDATE race_weekends SET is_extrapolated = 0 WHERE season_id = ? AND is_extrapolated = 1`).run(seasonId);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    rebuildPrecomputed(db);
    res.json({
      ok: true,
      wiped: extrapWeekends.length
    });
  });
  router.post('/:year', async (req, res) => {
    const year = Number(req.params.year);
    if (!year || year < 2000 || year > 2100) {
      return res.status(400).json({
        error: 'Invalid year'
      });
    }
    const season = getSeasonByYear(db, year);
    if (!season) return res.status(404).json({
      error: `Season ${year} not found`
    });
    const seasonId = Number(season.id);
    const extrapWeekends = db.prepare(`SELECT id FROM race_weekends WHERE season_id = ? AND is_extrapolated = 1`).all(seasonId).map(r => Number(r.id));
    if (extrapWeekends.length > 0) {
      db.exec('BEGIN');
      try {
        for (const wid of extrapWeekends) {
          db.prepare('DELETE FROM session_results WHERE race_weekend_id = ?').run(wid);
        }
        db.prepare(`UPDATE race_weekends SET is_extrapolated = 0 WHERE season_id = ? AND is_extrapolated = 1`).run(seasonId);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    }
    const pending = db.prepare(`
      SELECT rw.id, rw.round_number, rw.race_name, rw.is_sprint_weekend,
             rw.track_id, t.name AS track_name, t.country
      FROM race_weekends rw
      LEFT JOIN tracks t ON t.id = rw.track_id
      WHERE rw.season_id = ?
        AND NOT EXISTS (SELECT 1 FROM session_results sr
                        WHERE sr.race_weekend_id = rw.id AND sr.session_type = 'race')
      ORDER BY rw.round_number
    `).all(seasonId);
    if (pending.length === 0) {
      return res.json({
        message: 'All rounds already have results.',
        generated: 0
      });
    }
    const rawOpts = req.body?.options ?? {};
    const directorOpts = parseDirectorOpts(rawOpts);
    const uni = loadUniverseContext(db, year);
    const teamMomentum = buildTeamMomentum(db, seasonId, year);
    const profiles = buildProfiles(db, seasonId, year, teamMomentum, uni);
    if (!profiles.length) return res.status(400).json({
      error: 'No driver profiles built.'
    });
    applyUnderdogVictory(directorOpts, profiles);
    const trackIds = [...new Set(pending.map(r => r.track_id).filter(Boolean))];
    const trackHistories = buildAllTrackHistories(db, trackIds, year);
    const allRoundNums = db.prepare(`SELECT round_number FROM race_weekends WHERE season_id = ? ORDER BY round_number`).all(seasonId).map(r => r.round_number);
    const totalRounds = Math.max(...allRoundNums);
    const firstSimRound = Math.min(...pending.map(r => r.round_number));
    const generated = [];
    const generatedData = [];
    const form = {};
    db.exec('BEGIN');
    try {
      for (const rw of pending) {
        const rwId = Number(rw.id);
        const circType = circuitType(rw.track_name, rw.country);
        const trackBonus = rw.track_id ? trackHistories[rw.track_id] ?? {} : {};
        const seed = makeSeed(year, rw.round_number);
        const rand = seededRand(seed);
        const weather = rollWeather(rand, {
          forceWet: directorOpts.wet_race,
          weatherChaos: directorOpts.weather_chaos
        });
        const safetyCars = rollSafetyCars(rand, circType, weather.wetFactor, directorOpts.chaos || directorOpts.legendary_race);
        const lateSeason = rw.round_number > totalRounds * 0.7;
        const raceCtx = {
          wet: weather.race !== 'dry',
          wetFactor: weather.wetFactor,
          form,
          uni,
          lateSeason,
          safetyCars
        };
        const raceResults = simulateRace(profiles, rw.round_number, totalRounds, firstSimRound, rand, false, circType, trackBonus, directorOpts, raceCtx);
        const sprintResults = rw.is_sprint_weekend ? simulateRace(profiles, rw.round_number, totalRounds, firstSimRound, seededRand(seed + 5000), true, circType, trackBonus, directorOpts, raceCtx) : null;
        updateForm(form, raceResults);
        persistRaceResults(db, rwId, raceResults, sprintResults);
        const strategyNotes = tyreStrategyNotes(rand, raceResults, profiles, uni, circType, weather.race);
        db.prepare('UPDATE race_weekends SET weather = ?, safety_cars = ?, sim_details = ? WHERE id = ?').run(weather.race, safetyCars, JSON.stringify({
          quali_weather: weather.quali,
          compounds: TYRE_SETS[circType]?.compounds ?? null,
          strategy_notes: strategyNotes,
          circuit_type: circType
        }), rwId);
        generated.push({
          round: rw.round_number,
          name: rw.race_name,
          weather: weather.race,
          safety_cars: safetyCars
        });
        generatedData.push({
          rw,
          raceResults,
          rand
        });
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    rebuildPrecomputed(db);
    for (const {
      rw,
      raceResults,
      rand
    } of generatedData) {
      try {
        updateConfidenceAfterRace(db, year, raceResults, year);
      } catch (e) {
        console.error('[confidence]', e.message);
      }
      try {
        maybeUpgradeEvent(db, rand, year, rw.round_number);
      } catch (e) {
        console.error('[events]', e.message);
      }
    }
    for (const {
      rw,
      raceResults
    } of generatedData) {
      try {
        scanHighlights(db, Number(rw.id), 'race', raceResults, year, null);
      } catch (e) {
        console.error('[highlights]', e.message);
      }
      try {
        updatePerceptionAfterRace(db, Number(rw.id));
      } catch (e) {
        console.error('[perception]', e.message);
      }
      try {
        generateNewsForWeekend(db, Number(rw.id));
      } catch (e) {
        console.error('[news]', e.message);
      }
    }
    if (anyProviderConfigured()) {
      (async () => {
        for (const {
          rw
        } of generatedData) {
          try {
            await generateAndSaveNarrative(db, Number(rw.id));
          } catch (e) {
            console.error('[narrative]', e.message);
          }
        }
      })();
    }
    res.json({
      ok: true,
      generated: generated.length,
      rounds: generated,
      wet_races: generated.filter(g => g.weather !== 'dry').length,
      team_momentum: teamMomentum,
      profiles_used: profiles.length
    });
  });
  return router;
}
function parseDirectorOpts(rawOpts = {}) {
  return {
    force_winner_id: rawOpts.force_winner_id ? Number(rawOpts.force_winner_id) : null,
    force_pole_id: rawOpts.force_pole_id ? Number(rawOpts.force_pole_id) : null,
    dark_horse_id: rawOpts.dark_horse_id ? Number(rawOpts.dark_horse_id) : null,
    force_dnf_ids: (rawOpts.force_dnf_ids || []).map(Number).filter(Boolean),
    chaos: !!rawOpts.chaos,
    wet_race: !!rawOpts.wet_race,
    reliability_curse_team: rawOpts.reliability_curse_team || null,
    boost_team: rawOpts.boost_team || null,
    weather_chaos: !!rawOpts.weather_chaos,
    legendary_race: !!rawOpts.legendary_race,
    championship_finale: !!rawOpts.championship_finale,
    upset_mode: !!rawOpts.upset_mode,
    reliability_disaster: !!rawOpts.reliability_disaster,
    underdog_victory: !!rawOpts.underdog_victory
  };
}
function applyUnderdogVictory(directorOpts, profiles) {
  if (!directorOpts.underdog_victory || directorOpts.force_winner_id) return;
  const sorted = [...profiles].sort((a, b) => a.baseExpectedPos - b.baseExpectedPos);
  const bottomHalf = sorted.slice(Math.floor(sorted.length / 2));
  if (bottomHalf.length) {
    const pick = bottomHalf[Math.floor(Math.random() * bottomHalf.length)];
    directorOpts.force_winner_id = pick.id;
  }
}
export { buildProfiles, buildTeamMomentum, buildAllTrackHistories, circuitType, simulateRace, persistRaceResults, makeSeed, seededRand, gauss, CIRCUIT_SIGMA, CIRCUIT_DNF, parseDirectorOpts, applyUnderdogVictory };
export function rebuildPrecomputed(db) {
  if (rebuildVerifiedCareers(db)) return;
  const drivers = db.prepare('SELECT id FROM drivers').all();
  const getH = db.prepare('SELECT * FROM career_stats_historical WHERE driver_id = ?');
  const gridTitles = {};
  const champRows = db.prepare(`
    WITH season_pts AS (
      SELECT rw.season_id, sr.driver_id,
             SUM(sr.points) AS pts,
             COUNT(*) FILTER (WHERE sr.finishing_position = 1
                                AND sr.session_type = 'race') AS wins
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE s.locked = 1 AND sr.session_type IN ('race','sprint')
      GROUP BY rw.season_id, sr.driver_id
    ),
    ranked AS (
      SELECT driver_id,
             ROW_NUMBER() OVER (PARTITION BY season_id
                                ORDER BY pts DESC, wins DESC, driver_id) AS rn
      FROM season_pts
    )
    SELECT driver_id, COUNT(*) AS titles FROM ranked WHERE rn = 1 GROUP BY driver_id
  `).all();
  for (const r of champRows) gridTitles[Number(r.driver_id)] = Number(r.titles);
  const getA = db.prepare(`
    SELECT
      COUNT(*) FILTER (WHERE classified = 1 AND session_type = 'race')                      AS starts,
      COUNT(*) FILTER (WHERE finishing_position = 1 AND session_type = 'race')              AS wins,
      COUNT(*) FILTER (WHERE finishing_position <= 3 AND finishing_position IS NOT NULL
                         AND session_type = 'race')                                          AS pods,
      COUNT(*) FILTER (WHERE qualifying_position = 1 AND session_type = 'race')             AS poles,
      COUNT(*) FILTER (WHERE fastest_lap = 1 AND session_type = 'race')                     AS fl,
      COALESCE(SUM(points) FILTER (WHERE session_type IN ('race','sprint')), 0)             AS pts,
      COUNT(*) FILTER (WHERE dnf = 1)                                                        AS dnfs,
      COUNT(*) FILTER (WHERE driver_of_day = 1)                                             AS dotd,
      MIN(finishing_position) FILTER (WHERE finishing_position IS NOT NULL
                                        AND session_type = 'race')                          AS best,
      MAX(finishing_position) FILTER (WHERE finishing_position IS NOT NULL
                                        AND session_type = 'race')                          AS worst,
      AVG(finishing_position) FILTER (WHERE finishing_position IS NOT NULL
                                        AND session_type = 'race')                          AS avg
    FROM session_results WHERE driver_id = ?
  `);
  const ins = db.prepare(`
    INSERT INTO career_stats_precomputed
      (driver_id, total_race_starts, total_wins, total_podiums, total_poles,
       total_fastest_laps, total_points, total_dnfs, world_championships,
       best_finish, worst_finish, average_finish, driver_of_day_count, last_updated)
    VALUES (:did,:starts,:wins,:pods,:poles,:fl,:pts,:dnfs,:wc,:best,:worst,:avg,:dotd,:ts)
  `);
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM career_stats_precomputed');
    const now = new Date().toISOString();
    for (const d of drivers) {
      const did = Number(d.id);
      const h = getH.get(did) ?? {};
      const a = getA.get(did);
      const hb = h.best_finish ?? 99,
        ab = a.best ?? 99;
      ins.run({
        did,
        starts: (h.race_starts ?? 0) + (a.starts ?? 0),
        wins: (h.wins ?? 0) + (a.wins ?? 0),
        pods: (h.podiums ?? 0) + (a.pods ?? 0),
        poles: (h.poles ?? 0) + (a.poles ?? 0),
        fl: (h.fastest_laps ?? 0) + (a.fl ?? 0),
        pts: (h.career_points ?? 0) + (a.pts ?? 0),
        dnfs: (h.dnfs ?? 0) + (a.dnfs ?? 0),
        wc: (h.world_championships ?? 0) + (gridTitles[did] ?? 0),
        best: Math.min(hb, ab) < 99 ? Math.min(hb, ab) : null,
        worst: a.worst ?? null,
        avg: a.avg ?? null,
        dotd: a.dotd ?? 0,
        ts: now
      });
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
