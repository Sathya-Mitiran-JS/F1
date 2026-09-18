export function loadUniverseContext(db, year) {
  const attrs = {};
  for (const r of db.prepare('SELECT * FROM driver_attributes').all()) {
    attrs[Number(r.driver_id)] = r;
  }
  const teamAttrs = {};
  for (const r of db.prepare(`
    SELECT ta.*, t.name AS team_name FROM team_attributes ta JOIN teams t ON t.id = ta.team_id
  `).all()) {
    teamAttrs[r.team_name] = r;
  }
  const confidence = {};
  for (const r of db.prepare('SELECT driver_id, confidence FROM driver_confidence WHERE season = ?').all(year)) {
    confidence[Number(r.driver_id)] = Number(r.confidence);
  }
  const fitness = {};
  try {
    for (const r of db.prepare('SELECT driver_id, fitness, injured_until_round FROM driver_profiles WHERE fitness < 100').all()) {
      fitness[Number(r.driver_id)] = {
        fitness: Number(r.fitness),
        until: r.injured_until_round != null ? Number(r.injured_until_round) : null
      };
    }
  } catch {}
  const contenders = new Set();
  const standings = db.prepare(`
    SELECT sr.driver_id, SUM(sr.points) AS pts
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    WHERE s.year = ? AND sr.session_type IN ('race','sprint')
    GROUP BY sr.driver_id ORDER BY pts DESC LIMIT 6
  `).all(year);
  if (standings.length) {
    const lead = Number(standings[0].pts);
    for (const s of standings) {
      if (lead - Number(s.pts) <= 60) contenders.add(Number(s.driver_id));
    }
  }
  return {
    attrs,
    teamAttrs,
    confidence,
    contenders,
    fitness
  };
}
export function fitnessAdj(uni, driverId, round) {
  const f = uni.fitness?.[driverId];
  if (!f) return 0;
  if (f.until != null && round != null && round > f.until) return 0;
  return (100 - f.fitness) * 0.03;
}
const A = (attrs, id, key, fallback = 75) => Number(attrs[id]?.[key] ?? fallback);
export function attrQualiAdj(uni, driverId, {
  wet = false
} = {}) {
  const q = A(uni.attrs, driverId, 'qualifying_pace');
  const r = A(uni.attrs, driverId, 'race_pace');
  let adj = (r - q) * 0.05;
  if (wet) adj += (75 - A(uni.attrs, driverId, 'wet_weather')) * 0.08;
  return adj;
}
export function attrRaceAdj(uni, driverId, {
  wet = false,
  degFactor = 0.9,
  lateSeason = false
} = {}) {
  const a = uni.attrs[driverId];
  if (!a) return 0;
  let adj = 0;
  adj += (75 - Number(a.racecraft)) * 0.012;
  adj += (75 - Number(a.race_pace)) * 0.008;
  adj += (75 - Number(a.tyre_management)) * 0.015 * degFactor;
  adj += (75 - Number(a.overtaking)) * 0.006;
  adj -= (Number(a.aggression) - 75) * 0.004;
  if (wet) adj += (75 - Number(a.wet_weather)) * 0.10;
  if (lateSeason && uni.contenders.has(driverId)) {
    adj += (75 - Number(a.clutch_factor)) * 0.010;
    adj += (75 - Number(a.pressure_handling)) * 0.008;
  }
  const conf = uni.confidence[driverId];
  if (conf != null) adj -= (conf - 50) / 50 * 0.5;
  return Math.max(-1.6, Math.min(1.6, adj));
}
export function attrStartAdj(uni, driverId) {
  return -(A(uni.attrs, driverId, 'starts') - 75) * 0.006;
}
export function attrSigmaMult(uni, driverId) {
  return 1 + (75 - A(uni.attrs, driverId, 'consistency')) / 200;
}
export function reliabilityFor(uni, driverId, teamName) {
  const t = uni.teamAttrs[teamName];
  const mech = A(uni.attrs, driverId, 'mechanical_sympathy');
  if (!t) return {
    dnfMult: 1 + (75 - mech) * 0.004,
    weakest: null
  };
  const comps = {
    engine: Number(t.engine_reliability),
    gearbox: Number(t.gearbox_reliability),
    electronics: Number(t.electronics_reliability)
  };
  const avg = (comps.engine + comps.gearbox + comps.electronics) / 3;
  const dnfMult = Math.max(0.6, 1 + (88 - avg) * 0.025 + (75 - mech) * 0.004);
  const weakest = Object.entries(comps).sort((a, b) => a[1] - b[1])[0][0];
  return {
    dnfMult,
    weakest
  };
}
export function pickDnfReason(rand, weakest, aggression = 75) {
  const driverError = rand() < 0.25 + Math.max(0, aggression - 75) * 0.01;
  if (driverError) return rand() < 0.5 ? 'Crash' : 'Collision';
  const MECH = {
    engine: ['Power unit', 'Engine failure', 'Overheating'],
    gearbox: ['Gearbox', 'Transmission', 'Hydraulics'],
    electronics: ['Electrical', 'Electronics', 'Sensor failure']
  };
  const pool = weakest && rand() < 0.55 ? MECH[weakest] : ['Power unit', 'Hydraulics', 'Gearbox', 'Suspension', 'Brakes', 'Electrical', 'Water leak'];
  return pool[Math.floor(rand() * pool.length)];
}
export function rollWeather(rand, {
  forceWet = false,
  weatherChaos = false
} = {}) {
  let race;
  const roll = rand();
  if (forceWet) race = 'wet';else if (weatherChaos) race = roll < 0.5 ? 'wet' : 'mixed';else if (roll < 0.10) race = 'wet';else if (roll < 0.18) race = 'mixed';else race = 'dry';
  const quali = race === 'dry' ? rand() < 0.06 ? 'wet' : 'dry' : rand() < 0.55 ? 'wet' : 'dry';
  const wetFactor = race === 'wet' ? 1.0 : race === 'mixed' ? 0.65 : 0;
  return {
    quali,
    race,
    wetFactor
  };
}
export function rollSafetyCars(rand, circType, wetFactor, chaos = false) {
  const base = {
    street: 0.55,
    mixed: 0.32,
    power: 0.28,
    tech: 0.30
  }[circType] ?? 0.32;
  const p = Math.min(0.9, base + wetFactor * 0.22 + (chaos ? 0.2 : 0));
  let count = 0;
  if (rand() < p) count++;
  if (count && rand() < p * 0.45) count++;
  return count;
}
export const TYRE_SETS = {
  street: {
    compounds: 'C4/C5/C6 (softest range)',
    deg: 0.65
  },
  power: {
    compounds: 'C2/C3/C4',
    deg: 0.85
  },
  tech: {
    compounds: 'C3/C4/C5',
    deg: 1.05
  },
  mixed: {
    compounds: 'C2/C3/C4',
    deg: 0.90
  }
};
export function tyreStrategyNotes(rand, raceResults, profiles, uni, circType, weather) {
  const notes = [];
  const byId = Object.fromEntries(profiles.map(p => [p.id, p]));
  const movers = raceResults.filter(r => !r.dnf && r.finishing_position != null && r.grid_position != null).map(r => ({
    ...r,
    gained: r.grid_position - r.finishing_position
  })).sort((a, b) => b.gained - a.gained);
  if (weather === 'mixed') {
    notes.push('a wet-dry race decided by crossover timing on to slicks');
  }
  const bigGain = movers[0];
  if (bigGain && bigGain.gained >= 4) {
    const p = byId[bigGain.driver_id];
    const strat = Number(uni.teamAttrs[p?.team]?.strategy ?? 75);
    notes.push(`${p?.name ?? 'the biggest mover'} gained ${bigGain.gained} places${strat >= 84 ? ' on an aggressive undercut (two-stop)' : ' through tyre offset in the final stint'}`);
  }
  const tyreSaver = movers.find(r => {
    const tm = Number(uni.attrs[r.driver_id]?.tyre_management ?? 0);
    return tm >= 86 && r.gained >= 2 && r.finishing_position <= 10;
  });
  if (tyreSaver && rand() < 0.7) {
    const p = byId[tyreSaver.driver_id];
    notes.push(`${p?.name} made a one-stop work on the ${TYRE_SETS[circType]?.compounds ?? 'medium'} compounds`);
  }
  const bigLoser = movers[movers.length - 1];
  if (bigLoser && bigLoser.gained <= -5) {
    const p = byId[bigLoser.driver_id];
    notes.push(`${p?.name} lost ${-bigLoser.gained} places after the pit calls fell the wrong way`);
  }
  return notes.slice(0, 3);
}
export function updateConfidenceAfterRace(db, year, raceResults, seasonYear) {
  const upsert = db.prepare(`
    INSERT INTO driver_confidence (driver_id, season, confidence, updated_at)
    VALUES (?,?,?,datetime('now'))
    ON CONFLICT(driver_id, season) DO UPDATE SET confidence = excluded.confidence, updated_at = datetime('now')
  `);
  const getConf = db.prepare('SELECT confidence FROM driver_confidence WHERE driver_id = ? AND season = ?');
  const teamOf = db.prepare('SELECT team_id FROM driver_team_history WHERE driver_id = ? AND season = ?');
  const teamFinish = {};
  for (const r of raceResults) {
    const t = teamOf.get(Number(r.driver_id), seasonYear);
    if (!t) continue;
    (teamFinish[Number(t.team_id)] ??= []).push(r);
  }
  for (const r of raceResults) {
    const did = Number(r.driver_id);
    let conf = Number(getConf.get(did, year)?.confidence ?? 50);
    if (!r.dnf && r.finishing_position === 1) conf += 6;else if (!r.dnf && r.finishing_position <= 3) conf += 3;else if (!r.dnf && r.finishing_position <= 10) conf += 1;
    if (r.dnf) conf -= /crash|collision|accident/i.test(r.dnf_reason ?? '') ? 6 : 3;
    const t = teamOf.get(did, seasonYear);
    if (t) {
      const mate = (teamFinish[Number(t.team_id)] ?? []).find(x => Number(x.driver_id) !== did);
      if (mate) {
        const my = r.dnf ? 99 : r.finishing_position ?? 99;
        const their = mate.dnf ? 99 : mate.finishing_position ?? 99;
        if (my < their) conf += 1.5;else if (their < my) conf -= 1.5;
      }
    }
    conf = 50 + (conf - 50) * 0.96;
    upsert.run(did, year, Math.max(15, Math.min(95, Math.round(conf * 10) / 10)));
  }
}
export function maybeUpgradeEvent(db, rand, year, roundNumber) {
  if (rand() > 0.10) return null;
  const teams = db.prepare(`
    SELECT ta.team_id, ta.budget, ta.engineering, ta.performance_delta, t.name
    FROM team_attributes ta JOIN teams t ON t.id = ta.team_id
  `).all();
  if (!teams.length) return null;
  const weighted = teams.flatMap(t => Array(Math.max(1, Math.round((Number(t.budget) + Number(t.engineering)) / 40))).fill(t));
  const team = weighted[Math.floor(rand() * weighted.length)];
  const gain = 0.10 + rand() * 0.15;
  db.prepare('UPDATE team_attributes SET performance_delta = MAX(-1.5, performance_delta - ?) WHERE team_id = ?').run(gain, Number(team.team_id));
  const headline = `${team.name} bring a significant upgrade package`;
  const detail = `A new floor and revised bodywork arrive from round ${roundNumber} — worth roughly ${(gain * 10).toFixed(1)} tenths of expected pace.`;
  db.prepare(`
    INSERT INTO universe_events (season, round_number, event_type, headline, detail, team_id)
    VALUES (?,?,?,?,?,?)
  `).run(year, roundNumber, 'upgrade', headline, detail, Number(team.team_id));
  try {
    db.prepare(`INSERT INTO news (season, round_number, source, category, headline, summary, importance, team_id)
      VALUES (?,?,?,?,?,?,?,?)`).run(year, roundNumber, 'motorsport', 'technical', `${team.name} roll out a major upgrade for round ${roundNumber}`, `${detail} The paddock will be watching closely to see if it moves ${team.name} up the order.`, 3, Number(team.team_id));
  } catch {}
  return team.name;
}
export function applyTeamDevelopment(db, completedYearRaw) {
  const completedYear = Number(completedYearRaw);
  const nextYear = completedYear + 1;
  const season = db.prepare('SELECT id FROM seasons WHERE year = ?').get(completedYear);
  if (!season) return [];
  const standings = db.prepare(`
    SELECT t.id AS team_id, t.name, COALESCE(SUM(sr.points),0) AS pts
    FROM teams t
    JOIN driver_team_history dth ON dth.team_id = t.id AND dth.season = ?
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
      AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
    GROUP BY t.id ORDER BY pts DESC
  `).all(completedYear, Number(season.id));
  const report = [];
  standings.forEach((s, idx) => {
    const ta = db.prepare('SELECT * FROM team_attributes WHERE team_id = ?').get(Number(s.team_id));
    if (!ta) return;
    const position = idx + 1;
    const devPoints = Number(ta.budget) * 0.35 + Number(ta.engineering) * 0.40 + (standings.length - position) * 1.8 + (position <= 3 ? 6 : 0) + Math.random() * 8;
    const mean = 60;
    const drift = -(devPoints - mean) / 55;
    const newDelta = Math.max(-1.2, Math.min(1.2, Number(ta.performance_delta) * 0.5 + drift));
    const newMorale = Math.max(30, Math.min(95, Math.round(Number(ta.morale) * 0.6 + (standings.length - position) * 4 + 20)));
    db.prepare(`
      UPDATE team_attributes SET development_points = development_points + ?,
        performance_delta = ?, morale = ? WHERE team_id = ?
    `).run(Math.round(devPoints), newDelta, newMorale, Number(s.team_id));
    report.push({
      team: s.name,
      position,
      dev_points: Math.round(devPoints),
      performance_delta: Number(newDelta.toFixed(2)),
      morale: newMorale
    });
    db.prepare(`
      INSERT INTO universe_events (season, event_type, headline, detail, team_id)
      VALUES (?,?,?,?,?)
    `).run(completedYear, 'upgrade', `${s.name} winter development: ${devPoints > 65 ? 'strong gains' : devPoints > 55 ? 'steady progress' : 'a difficult winter'}`, `Finished P${position} in ${completedYear}. Development output ${Math.round(devPoints)} pts → ${newDelta < -0.3 ? `expected to start ${nextYear} faster` : newDelta > 0.3 ? `at risk of slipping back in ${nextYear}` : `holding station for ${nextYear}`}.`, Number(s.team_id));
  });
  return report;
}
