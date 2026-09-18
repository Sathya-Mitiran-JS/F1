const CANDIDATES = [{
  name: 'Lamborghini',
  nat: 'Italian',
  budget: 340,
  strength: 46,
  color: '#DDB321',
  story: 'The raging bull of Sant’Agata wants the ultimate stage. Flush with supercar money and desperate to beat Ferrari at their own game, Lamborghini have the war chest — the question is whether they have the patience.'
}, {
  name: 'Toyota',
  nat: 'Japanese',
  budget: 420,
  strength: 52,
  color: '#EB0A1E',
  story: 'They conquered Le Mans and rallying; the one crown that eludes Toyota is Formula 1, and old wounds from their last, winless spell still sting. A giant returning with something to prove — and a bottomless budget.'
}, {
  name: 'Hyundai',
  nat: 'South Korean',
  budget: 300,
  strength: 42,
  color: '#0B2C5F',
  story: 'Rally-world dominators eyeing the pinnacle. Hyundai bring aggressive engineering culture and Korea’s first serious tilt at a home Grand Prix hero.'
}, {
  name: 'Ford',
  nat: 'American',
  budget: 360,
  strength: 48,
  color: '#00274E',
  story: 'The Blue Oval, back as a full works team rather than a badge on someone else’s engine. American muscle, American money, and a burning desire to headline their home races.'
}, {
  name: 'Bugatti',
  nat: 'French',
  budget: 280,
  strength: 44,
  color: '#0A2472',
  story: 'The most exclusive name in motoring gambles its mystique on the sport’s biggest gamble. Low volume, sky-high prestige — Bugatti want the halo only F1 can give.'
}];
export const ROOKIE_NAMES = {
  Italian: ['Alessandro Bianchi', 'Matteo Greco'],
  Japanese: ['Haruto Ando', 'Riku Mori'],
  'South Korean': ['Jae-won Park', 'Min-jun Seo'],
  American: ['Cole Harrison', 'Tyler Brooks'],
  French: ['Hugo Moreau', 'Louis Bernard'],
  International: ['Adam Novak', 'Leo Fischer']
};
function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
const round1 = v => Math.round(v * 10) / 10;
const curYear = db => Number((db.prepare('SELECT year FROM seasons WHERE is_current=1').get() ?? {}).year ?? 2031);
export function seedExpansionCandidates(db) {
  if (db.prepare('SELECT COUNT(*) c FROM expansion_candidates').get().c > 0) return 0;
  const ins = db.prepare(`INSERT INTO expansion_candidates (name, nationality, backstory, entry_budget, base_strength, color_primary)
    VALUES (?,?,?,?,?,?)`);
  for (const c of CANDIDATES) {
    if (db.prepare('SELECT 1 FROM teams WHERE name=?').get(c.name)) continue;
    ins.run(c.name, c.nat, c.story, c.budget, c.strength, c.color);
  }
  return CANDIDATES.length;
}
export function listExpansionCandidates(db) {
  const all = (q, ...p) => db.prepare(q).all(...p);
  const cur = curYear(db);
  return all('SELECT * FROM expansion_candidates WHERE admitted=0 ORDER BY entry_budget DESC').map(c => ({
    ...c,
    suggested_fee: Math.round(c.entry_budget * 0.55),
    earliest_season: cur + 2
  }));
}
export function evaluateExpansionOffer(db, candidateId, feeDemand) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const c = get('SELECT * FROM expansion_candidates WHERE id=? AND admitted=0', Number(candidateId));
  if (!c) throw new Error('Candidate not available');
  const fee = Number(feeDemand);
  const maxFee = c.entry_budget * 0.9;
  const walkAway = c.entry_budget * 1.15;
  if (fee <= maxFee) {
    return {
      accepted: true,
      fee: Math.round(fee),
      message: `${c.name}’s board approve. A $${Math.round(fee)}M anti-dilution fee is a price worth paying for a place on the grid. Deal done.`
    };
  }
  if (fee <= walkAway) {
    const counter = Math.round(maxFee);
    return {
      accepted: false,
      counter,
      message: `${c.name} baulk at $${Math.round(fee)}M. "That is beyond what any new entrant should pay." They’ll go to $${counter}M — no further.`
    };
  }
  return {
    accepted: false,
    withdrawn: true,
    message: `${c.name} walk away in disgust. "F1 has priced itself out of a historic partnership." The door closes — for now.`
  };
}
export function makeRookie(db, name, nat, teamId, startSeason, strength, seed) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const number = (() => {
    for (let x = 2; x < 99; x++) {
      if (!get('SELECT 1 FROM drivers WHERE number=?', x)) return x;
    }
    return 77;
  })();
  const info = db.prepare(`INSERT INTO drivers (name, short_name, nationality, number, is_fictional, permanent_number)
    VALUES (?,?,?,?,1,?)`).run(name, name.split(' ').pop().slice(0, 3).toUpperCase(), nat, number, number);
  const did = Number(info.lastInsertRowid);
  const b = 48 + hash(seed) % 14;
  db.prepare(`INSERT INTO driver_attributes
    (driver_id, qualifying_pace, race_pace, tyre_management, wet_weather, aggression, consistency,
     adaptability, starts, defending, overtaking, racecraft, pressure_handling, clutch_factor, mechanical_sympathy)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(did, b + 4, b + 3, b, b, b + 6, b - 2, b + 5, b, b, b + 4, b, b - 3, b, b);
  const followers = 120_000 + hash(seed + 1) % 200 * 1000;
  db.prepare(`INSERT INTO driver_profiles
    (driver_id, biography, personality, driving_style, fan_popularity, leadership, team_reputation, media_pressure, social_followers, epithet)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(did, `${name} lands a dream Formula 1 debut with a brand-new works team — a leap of faith by a manufacturer betting on youth.`, 'A wide-eyed rookie determined to seize a once-in-a-lifetime shot.', 'Still finding his feet at the top level, but quick and fearless.', 44, 25, 45, 42, followers, 'The Debutant');
  db.prepare(`INSERT INTO driver_contracts (driver_id, team_id, start_season, end_season, role, status, salary_m)
    VALUES (?,?,?,?, 'Rookie', 'active', ?)`).run(did, teamId, startSeason, startSeason + 2, round1(2 + hash(seed + 2) % 30 / 10));
  db.prepare('INSERT INTO driver_team_history (driver_id, team_id, season) VALUES (?,?,?)').run(did, teamId, startSeason);
  return {
    id: did,
    name,
    number
  };
}
export function admitTeam(db, candidateId, fee) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const c = get('SELECT * FROM expansion_candidates WHERE id=? AND admitted=0', Number(candidateId));
  if (!c) throw new Error('Candidate not available');
  const cur = curYear(db);
  const startSeason = cur + 2;
  const info = db.prepare(`INSERT INTO teams (name, short_name, is_fictional, color_primary, color_secondary, country, founded_year, about)
    VALUES (?,?,1,?,?,?,?,?)`).run(c.name, c.name.slice(0, 3).toUpperCase(), c.color_primary, '#FFFFFF', c.nationality, startSeason, c.backstory);
  const teamId = Number(info.lastInsertRowid);
  const commitBoost = Math.round(fee / Math.max(1, c.entry_budget) * 8);
  const dev = 150 + Math.round(c.base_strength * 1.2) + commitBoost;
  db.prepare(`INSERT INTO team_attributes
    (team_id, budget, engineering, aero, strategy, pit_crew, engine_reliability, gearbox_reliability, electronics_reliability, development_points, performance_delta, morale)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(teamId, Math.round(c.entry_budget / 5), c.base_strength, c.base_strength - 3, c.base_strength - 2, c.base_strength, 70, 70, 70, dev, round1(0.6 - c.base_strength / 100), 70);
  try {
    db.prepare('UPDATE teams SET story=? WHERE id=?').run(c.backstory, teamId);
  } catch {}
  const names = ROOKIE_NAMES[c.nationality] ?? ROOKIE_NAMES.International;
  const r1 = makeRookie(db, names[0], c.nationality, teamId, startSeason, c.base_strength, hash(teamId * 7 + 1));
  const r2 = makeRookie(db, names[1], c.nationality, teamId, startSeason, c.base_strength, hash(teamId * 7 + 2));
  db.prepare('UPDATE expansion_candidates SET admitted=1, admitted_team_id=?, admitted_season=? WHERE id=?').run(teamId, startSeason, Number(candidateId));
  db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id)
    VALUES (?,?,?,?,?,?,?,?)`).run(cur, 'formula1', 'transfer_rumor', `${c.name} to enter Formula 1 from ${startSeason} — the grid grows to 13 teams`, `It’s official: ${c.name} have been admitted to the Formula 1 World Championship from ${startSeason} after committing a reported $${Math.round(fee)}M anti-dilution fee. ${c.backstory.split('.')[0]}. They line up ${r1.name} and ${r2.name} in an all-new junior driver pairing. The grid swells to 26 cars.`, 5, JSON.stringify([r1.id, r2.id]), teamId);
  return {
    ok: true,
    team: c.name,
    team_id: teamId,
    fee: Math.round(fee),
    from_season: startSeason,
    drivers: [r1.name, r2.name]
  };
}
