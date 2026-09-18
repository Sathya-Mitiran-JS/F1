import { firstOpenSeason } from './negotiations.js';
const PROSPECTS = [{
  name: 'Théo Marchand',
  series: 'F2',
  nat: 'French',
  age: 20,
  archetype: 'Qualifying Prodigy',
  hype: 88,
  pot: 92,
  q: 82,
  r: 74,
  o: 70,
  c: 66,
  w: 68,
  a: 72,
  note: 'Ice-cold over one lap — took six F2 poles. Sunday pace still catching up to Saturday.'
}, {
  name: 'Rafael Costa',
  series: 'F2',
  nat: 'Brazilian',
  age: 21,
  archetype: 'Wet-Weather Wizard',
  hype: 79,
  pot: 87,
  q: 72,
  r: 76,
  o: 78,
  c: 64,
  w: 90,
  a: 80,
  note: 'A magician in the rain, fearless in the wet. Scouts whisper the next Senna — no pressure.'
}, {
  name: 'Kai Nakamura',
  series: 'F2',
  nat: 'Japanese',
  age: 19,
  archetype: 'Relentless Racer',
  hype: 84,
  pot: 90,
  q: 76,
  r: 80,
  o: 84,
  c: 70,
  w: 66,
  a: 78,
  note: 'Youngest F2 race winner in a decade. Overtakes like the corner owes him money.'
}, {
  name: 'Lukas Berg',
  series: 'F2',
  nat: 'German',
  age: 22,
  archetype: 'Metronome',
  hype: 71,
  pot: 82,
  q: 74,
  r: 78,
  o: 66,
  c: 88,
  w: 70,
  a: 58,
  note: 'Never puts a wheel wrong. Boring? Teams call it "bankable."'
}, {
  name: 'Mateo Rossi',
  series: 'F2',
  nat: 'Italian',
  age: 21,
  archetype: 'Complete Package',
  hype: 81,
  pot: 88,
  q: 79,
  r: 79,
  o: 76,
  c: 78,
  w: 74,
  a: 70,
  note: 'No glaring weakness, no obvious ceiling. The safe genius pick.'
}, {
  name: 'Diego Fuentes',
  series: 'F3',
  nat: 'Mexican',
  age: 18,
  archetype: 'Raw Rocket',
  hype: 82,
  pot: 95,
  q: 78,
  r: 72,
  o: 80,
  c: 55,
  w: 64,
  a: 88,
  note: 'Terrifying natural speed at seventeen. A ceiling nobody can measure and a floor nobody dares.'
}, {
  name: 'Oliver Brandt',
  series: 'F3',
  nat: 'British',
  age: 18,
  archetype: 'Wonderkid',
  hype: 77,
  pot: 93,
  q: 74,
  r: 73,
  o: 75,
  c: 60,
  w: 66,
  a: 79,
  note: 'Dominated F3 as a rookie. Needs seasoning, but the talent is generational.'
}, {
  name: 'Nikita Sokolov',
  series: 'F3',
  nat: 'Finnish',
  age: 19,
  archetype: 'Ice-Cold Charger',
  hype: 70,
  pot: 90,
  q: 76,
  r: 70,
  o: 77,
  c: 68,
  w: 72,
  a: 74,
  note: 'Unflappable beyond his years. Two seasons from the top flight, but worth the wait.'
}, {
  name: 'Marco Venturi',
  series: 'GT3',
  nat: 'Italian',
  age: 27,
  archetype: 'Endurance Ace',
  hype: 62,
  pot: 76,
  q: 68,
  r: 84,
  o: 74,
  c: 90,
  w: 82,
  a: 60,
  note: 'A Le Mans winner craving single-seaters. Ferociously consistent, wise with a tyre — but no spring chicken.'
}, {
  name: 'Grace Whitmore',
  series: 'GT3',
  nat: 'American',
  age: 25,
  archetype: 'Tin-Top Terrier',
  hype: 66,
  pot: 79,
  q: 70,
  r: 80,
  o: 83,
  c: 76,
  w: 75,
  a: 82,
  note: 'A GT3 champion who races door-to-door for a living. Overtaking is her mother tongue.'
}, {
  name: 'Kenji Watanabe',
  series: 'GT3',
  nat: 'Japanese',
  age: 28,
  archetype: 'Metronomic Veteran',
  hype: 55,
  pot: 72,
  q: 66,
  r: 82,
  o: 70,
  c: 92,
  w: 78,
  a: 55,
  note: 'Sportscar royalty seeking one shot at F1. Reliability incarnate — if a team gambles on experience over youth.'
}];
function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
export function seedProspects(db, season) {
  const n = db.prepare('SELECT COUNT(*) c FROM prospects').get().c;
  if (n > 0) return 0;
  const cur = season ?? Number((db.prepare('SELECT year FROM seasons WHERE is_current=1').get() ?? {}).year ?? 2031);
  const ins = db.prepare(`
    INSERT INTO prospects (name, nationality, age, f2_position, hype, potential,
      qualifying_pace, race_pace, overtaking, consistency, wet_weather, aggression,
      archetype, scouting_note, series, created_season)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const posBySeries = {};
  PROSPECTS.forEach(p => {
    posBySeries[p.series] = (posBySeries[p.series] ?? 0) + 1;
    ins.run(p.name, p.nat, p.age, posBySeries[p.series], p.hype, p.pot, p.q, p.r, p.o, p.c, p.w, p.a, p.archetype, p.note, p.series, cur);
  });
  return PROSPECTS.length;
}
function weakestSeat(db, teamId, year, curYear) {
  const rows = teamId ? db.prepare('SELECT driver_id FROM driver_team_history WHERE team_id=? AND season=?').all(teamId, year) : db.prepare('SELECT driver_id FROM driver_team_history WHERE season=?').all(year);
  const get = (q, ...p) => db.prepare(q).get(...p);
  const ranked = rows.map(r => {
    const csp = get('SELECT total_points pts, total_wins w FROM career_stats_precomputed WHERE driver_id=?', r.driver_id) ?? {};
    const age = (() => {
      const d = get('SELECT date_of_birth dob FROM drivers WHERE id=?', r.driver_id);
      return d?.dob ? curYear - new Date(d.dob).getFullYear() : 30;
    })();
    const val = Number(csp.pts ?? 0) / 100 + Number(csp.w ?? 0) * 2 - Math.max(0, age - 32) * 3;
    return {
      driver_id: Number(r.driver_id),
      name: get('SELECT name FROM drivers WHERE id=?', r.driver_id)?.name,
      val,
      age
    };
  }).sort((a, b) => a.val - b.val);
  return ranked[0] ?? null;
}
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const curYear = db => Number((db.prepare('SELECT year FROM seasons WHERE is_current=1').get() ?? {}).year ?? 2031);
export function listProspects(db) {
  const all = (q, ...p) => db.prepare(q).all(...p);
  const cur = curYear(db);
  const rows = all('SELECT * FROM prospects WHERE promoted=0 ORDER BY series, hype DESC');
  return rows.map(p => {
    const bump = weakestSeat(db, null, cur, cur);
    return {
      ...p,
      ready_pct: Math.round(p.hype * 0.5 + p.potential * 0.5),
      suggested_bump: bump ? {
        name: bump.name,
        age: bump.age
      } : null
    };
  });
}
function proposeTerms(p) {
  const seriesYrs = p.series === 'GT3' ? 2 : p.hype >= 82 ? 3 : 2;
  return {
    salary_m: Math.round((2 + p.hype * 0.06) * 10) / 10,
    years: seriesYrs,
    role: 'Rookie'
  };
}
export function getProspectDeal(db, prospectId, teamId) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const p = get('SELECT * FROM prospects WHERE id=? AND promoted=0', Number(prospectId));
  if (!p) throw new Error('Prospect not available');
  const team = get('SELECT id, name, color_primary FROM teams WHERE id=?', Number(teamId));
  if (!team) throw new Error('Unknown team');
  const cur = curYear(db);
  const open = firstOpenSeason(db, Number(teamId), cur + 1, null);
  let displaced = null;
  if (open && open.displaced) {
    const dr = open.displaced;
    const csp = get('SELECT total_wins w, world_championships wc FROM career_stats_precomputed WHERE driver_id=?', dr.id) ?? {};
    const con = get(`SELECT end_season FROM driver_contracts WHERE driver_id=? AND status='active' ORDER BY end_season DESC LIMIT 1`, dr.id);
    const wins = Number(csp.w ?? 0),
      titles = Number(csp.wc ?? 0);
    displaced = {
      id: dr.id,
      name: dr.name,
      market_value: dr.mv,
      wins,
      titles,
      contract_end: con?.end_season ?? null,
      notable: titles > 0 || wins >= 5 || dr.mv >= 45
    };
  }
  return {
    prospect: {
      id: p.id,
      name: p.name,
      series: p.series,
      age: p.age,
      hype: p.hype,
      archetype: p.archetype,
      nationality: p.nationality,
      note: p.scouting_note
    },
    team: {
      id: team.id,
      name: team.name,
      color: team.color_primary
    },
    available: !!open,
    start_season: open?.season ?? null,
    open_seat: open?.openSeat ?? false,
    displaced,
    proposed: proposeTerms(p),
    reason: open ? null : 'This team has no seat opening any time soon — both drivers are locked in under contract.'
  };
}
export function evaluateProspectOffer(db, prospectId, ask) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const p = get('SELECT * FROM prospects WHERE id=? AND promoted=0', Number(prospectId));
  if (!p) throw new Error('Prospect not available');
  const wantSal = Number(ask.salary_m ?? 0);
  const wantYears = Number(ask.years ?? 2);
  const minSalary = Math.round((1.4 + p.hype * 0.045) * 10) / 10;
  const wantsMultiYear = p.hype >= 80;
  if (wantYears < 2 && wantsMultiYear) {
    return {
      accepted: false,
      message: `${p.name}'s management won't accept a one-year deal — a talent this hyped wants a real commitment. Offer at least 2 years.`
    };
  }
  if (wantSal + 0.05 < minSalary) {
    return {
      accepted: false,
      message: `${p.name}'s camp turn it down flat. "He's the most exciting rookie in years — he isn't coming for that." They want around $${minSalary}M.`
    };
  }
  return {
    accepted: true,
    terms: {
      salary_m: Math.round(wantSal * 10) / 10,
      years: wantYears,
      role: ask.role || 'Rookie'
    },
    message: wantSal >= minSalary * 1.3 ? `${p.name} bites your hand off — that's more than his camp dreamed of. Welcome to Formula 1, kid.` : `${p.name} and his management are delighted. The deal is agreed.`
  };
}
export function promoteProspect(db, prospectId, teamId, terms = null) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const p = get('SELECT * FROM prospects WHERE id=? AND promoted=0', Number(prospectId));
  if (!p) throw new Error('Prospect not available');
  const team = get('SELECT name FROM teams WHERE id=?', Number(teamId));
  if (!team) throw new Error('Unknown team');
  const cur = curYear(db);
  const deal = terms ?? proposeTerms(p);
  const open = firstOpenSeason(db, Number(teamId), cur + 1, null);
  if (!open) {
    throw new Error(`${team.name} have no seat coming free — both drivers are locked in under contract. Free up a seat before promoting a rookie here.`);
  }
  const startSeason = open.season;
  const bump = open.displaced;
  const number = (() => {
    for (let x = 2; x < 99; x++) {
      if (!get('SELECT 1 FROM drivers WHERE number=?', x)) return x;
    }
    return 77;
  })();
  const info = db.prepare(`INSERT INTO drivers (name, short_name, nationality, number, is_fictional, permanent_number)
    VALUES (?,?,?,?,1,?)`).run(p.name, p.name.split(' ').pop().slice(0, 3).toUpperCase(), p.nationality, number, number);
  const did = Number(info.lastInsertRowid);
  const mid = Math.round(50 + p.potential * 0.15);
  db.prepare(`INSERT INTO driver_attributes
    (driver_id, qualifying_pace, race_pace, tyre_management, wet_weather, aggression, consistency,
     adaptability, starts, defending, overtaking, racecraft, pressure_handling, clutch_factor, mechanical_sympathy)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(did, p.qualifying_pace, p.race_pace, mid, p.wet_weather, p.aggression, p.consistency, mid + 4, p.qualifying_pace - 2, mid, p.overtaking, mid + 2, mid - 4, mid, mid);
  const followers = Math.round((150_000 + p.hype * 30_000) / 1000) * 1000;
  db.prepare(`INSERT INTO driver_profiles
    (driver_id, biography, personality, driving_style, fan_popularity, leadership, team_reputation, media_pressure, social_followers, epithet)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(did, `${p.name} arrives from Formula 2 as one of the most hyped rookies in years — ${p.scouting_note}`, `${p.archetype}. Hungry, fearless, and desperate to prove the promotion right.`, `${p.archetype} — a feeder-series style still being sanded down for the top flight.`, Math.round(45 + p.hype * 0.2), 30, 45, 40, followers, 'The Rookie');
  const len = clampN(Number(deal.years) || 2, 1, 4);
  const salary = Math.max(1, Math.round((Number(deal.salary_m) || 2) * 10) / 10);
  const role = deal.role || 'Rookie';
  db.prepare(`INSERT INTO driver_contracts (driver_id, team_id, start_season, end_season, role, status, salary_m)
    VALUES (?,?,?,?,?, 'active', ?)`).run(did, Number(teamId), startSeason, startSeason + len - 1, role, salary);
  let droppedName = null;
  if (bump) {
    droppedName = bump.name;
    const seat = get('SELECT id FROM driver_team_history WHERE driver_id=? AND season=?', bump.id, startSeason);
    if (seat) db.prepare('DELETE FROM driver_team_history WHERE id=?').run(seat.id);
    db.prepare(`UPDATE driver_contracts SET status='expired' WHERE driver_id=? AND status='active'`).run(bump.id);
  }
  const exists = get('SELECT id FROM driver_team_history WHERE driver_id=? AND season=?', did, startSeason);
  if (!exists) db.prepare('INSERT INTO driver_team_history (driver_id, team_id, season) VALUES (?,?,?)').run(did, Number(teamId), startSeason);
  db.prepare('UPDATE prospects SET promoted=1, promoted_driver_id=? WHERE id=?').run(did, Number(prospectId));
  const insNews = db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id)
    VALUES (?,?,?,?,?,?,?,?)`);
  insNews.run(cur, 'formula1', 'transfer_rumor', `${team.name} promote F2 sensation ${p.name} for ${startSeason}`, `The wait is over: ${p.name}, ${p.age}, steps up from Formula 2 to a race seat at ${team.name} from ${startSeason}. "${p.scouting_note}" ${droppedName ? `The move ends ${droppedName}'s time at the team.` : ''}`, 5, JSON.stringify([did]), Number(teamId));
  if (droppedName) {
    insNews.run(cur, 'espn', 'transfer_rumor', `End of an era: ${droppedName} loses their seat to youth`, `${droppedName} is the man to make way as ${team.name} gamble on youth. A brutal reminder that in this sport, the next generation is always one phone call away.`, 3, JSON.stringify([bump.id]), Number(teamId));
  }
  return {
    ok: true,
    rookie: p.name,
    team: team.name,
    dropped: droppedName,
    number,
    from_season: startSeason,
    to_season: startSeason + len - 1,
    salary_m: salary,
    driver_id: did
  };
}
