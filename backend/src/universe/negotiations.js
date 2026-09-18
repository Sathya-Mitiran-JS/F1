function publishNews(db, {
  season,
  source = 'formula1',
  category = 'transfer_rumor',
  headline,
  summary,
  importance = 3,
  driverIds = [],
  teamId = null
}) {
  db.prepare(`
    INSERT INTO news (season, source, category, headline, summary, importance, drivers_json, team_id)
    VALUES (?,?,?,?,?,?,?,?)
  `).run(season, source, category, headline, summary, importance, JSON.stringify(driverIds), teamId);
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = v => Math.round(v * 10) / 10;
function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
import { checkContract } from './contractGuard.js';
function currentYear(db) {
  return Number((db.prepare('SELECT year FROM seasons WHERE is_current = 1').get() ?? db.prepare('SELECT year FROM seasons ORDER BY year DESC LIMIT 1').get())?.year);
}
export function teamStrength(db, teamId) {
  const ta = db.prepare('SELECT development_points dp, budget, morale, performance_delta pd FROM team_attributes WHERE team_id = ?').get(teamId) ?? {};
  const dp = Number(ta.dp ?? 200);
  const strength = clamp(Math.round((dp - 165) / (300 - 165) * 88 + Number(ta.budget ?? 70) * 0.12), 5, 100);
  const prestige = strength >= 82 ? 'Championship contender' : strength >= 62 ? 'Podium threat' : strength >= 42 ? 'Upper midfield' : strength >= 25 ? 'Midfield' : 'Backmarker';
  return {
    strength,
    prestige,
    morale: Number(ta.morale ?? 70)
  };
}
function career(db, driverId) {
  const c = db.prepare('SELECT world_championships wc, total_wins w, total_points pts, total_podiums pod FROM career_stats_precomputed WHERE driver_id = ?').get(driverId) ?? {};
  return {
    wc: Number(c.wc ?? 0),
    wins: Number(c.w ?? 0),
    pts: Number(c.pts ?? 0),
    pods: Number(c.pod ?? 0)
  };
}
function lastSeasonPos(db, driverId, year) {
  const standings = db.prepare(`
    SELECT sr.driver_id, SUM(sr.points) pts FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN seasons s ON s.id = rw.season_id
    WHERE s.year = ? AND sr.session_type IN ('race','sprint') GROUP BY sr.driver_id ORDER BY pts DESC`).all(year);
  const pos = standings.findIndex(r => Number(r.driver_id) === Number(driverId)) + 1;
  return pos > 0 ? pos : null;
}
export function isDriverProtected(db, driverId, evalYear) {
  let yearToCheck = evalYear;
  let standings = db.prepare(`
    SELECT sr.driver_id, SUM(sr.points) pts FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN seasons s ON s.id = rw.season_id
    WHERE s.year = ? AND sr.session_type IN ('race','sprint') GROUP BY sr.driver_id ORDER BY pts DESC`).all(yearToCheck);
  if (standings.length === 0) {
    yearToCheck = evalYear - 1;
    standings = db.prepare(`
      SELECT sr.driver_id, SUM(sr.points) pts FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN seasons s ON s.id = rw.season_id
      WHERE s.year = ? AND sr.session_type IN ('race','sprint') GROUP BY sr.driver_id ORDER BY pts DESC`).all(yearToCheck);
  }
  const pos = standings.findIndex(r => Number(r.driver_id) === Number(driverId)) + 1;
  const isTop4 = pos > 0 && pos <= 4;
  const isChampion = pos === 1;
  const wccStandings = db.prepare(`
    SELECT dth.team_id, SUM(sr.points) pts FROM session_results sr
    JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = ?
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN seasons s ON s.id = rw.season_id
    WHERE s.year = ? AND sr.session_type IN ('race','sprint') GROUP BY dth.team_id ORDER BY pts DESC LIMIT 1`).get(yearToCheck, yearToCheck);
  const wccTeamId = wccStandings ? wccStandings.team_id : null;
  const driverTeam = db.prepare('SELECT team_id FROM driver_team_history WHERE driver_id = ? AND season = ?').get(driverId, yearToCheck);
  const isWccTeam = driverTeam && driverTeam.team_id === wccTeamId;
  return {
    protected: isTop4 || isWccTeam,
    isTop4,
    isChampion,
    isWccTeam
  };
}
export function marketValue(db, driverId) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const csp = get('SELECT total_wins w, total_podiums p, world_championships wc, total_points pts, total_race_starts st FROM career_stats_precomputed WHERE driver_id = ?', driverId) ?? {};
  const prof = get('SELECT social_followers f FROM driver_profiles WHERE driver_id = ?', driverId) ?? {};
  const d = get('SELECT date_of_birth dob FROM drivers WHERE id = ?', driverId) ?? {};
  const cur = currentYear(db);
  const age = d.dob ? cur - new Date(d.dob).getFullYear() : 28;
  const youth = clamp((33 - age) / 15 + 0.75, 0.7, 1.2);
  const ppr = Number(csp.st ?? 0) ? Number(csp.pts ?? 0) / Number(csp.st) : 0;
  return round1((Number(csp.wc ?? 0) * 20 + Number(csp.w ?? 0) * 0.6 + Number(csp.p ?? 0) * 0.18 + Number(prof.f ?? 0) / 12_000_000 + ppr * 0.9 + 4) * youth);
}
function baseSalary(db, driverId, cur) {
  const c = career(db, driverId);
  const pos = lastSeasonPos(db, driverId, cur);
  return Math.max(1, round1(3 + c.wc * 12 + Math.min(c.wins, 50) * 0.55 + c.pts / 450 + (pos && pos <= 3 ? 6 : pos && pos <= 6 ? 2 : 0)));
}
function statureTier(c, mv) {
  if (c.wc >= 2 || mv >= 90) return {
    tier: 'superstar',
    leverage: 0.95
  };
  if (c.wc >= 1 || c.wins >= 15 || mv >= 55) return {
    tier: 'star',
    leverage: 0.78
  };
  if (c.wins >= 3 || mv >= 28) return {
    tier: 'established',
    leverage: 0.55
  };
  if (mv >= 14) return {
    tier: 'squad driver',
    leverage: 0.35
  };
  return {
    tier: 'prospect',
    leverage: 0.25
  };
}
export function negotiationLimits(db, driverId, rivalOffers = 0) {
  const mv = marketValue(db, Number(driverId));
  let maxRounds = 3 + Math.max(0, Number(rivalOffers) || 0);
  const cur = currentYear(db);
  const seats = db.prepare('SELECT DISTINCT driver_id FROM driver_team_history WHERE season = ?').all(cur);
  const mvs = seats.map(s => marketValue(db, Number(s.driver_id))).sort((a, b) => a - b);
  const thr = mvs.length ? mvs[Math.floor(mvs.length * 0.8)] : Infinity;
  if (mv >= thr) maxRounds += 1;
  return {
    maxRounds,
    top_market: mv >= thr
  };
}
function contractLength(c, driverId = 0, age = 27) {
  let base = c.wc >= 2 ? 4 : c.wc >= 1 ? 3 : c.wins >= 15 ? 3 : c.wins >= 5 ? 2 : 2;
  if (age >= 35) base = Math.min(base, 2);
  if (age <= 23 && c.wins < 5) base = Math.max(base, 3);
  const wobble = (Math.imul((driverId | 0) ^ 0x9e3779b9, 2654435761) >>> 28) % 3;
  return clamp(base - 1 + wobble, 1, 5);
}
function teamSeats(db, teamId, year, curYear) {
  let rows = db.prepare('SELECT driver_id FROM driver_team_history WHERE team_id = ? AND season = ?').all(teamId, year);
  if (!rows.length) rows = db.prepare('SELECT driver_id FROM driver_team_history WHERE team_id = ? AND season = ?').all(teamId, curYear);
  return rows.map(r => Number(r.driver_id));
}
export function isContractedFor(db, driverId, year) {
  return !!db.prepare(`SELECT 1 FROM driver_contracts
    WHERE driver_id = ? AND status = 'active' AND start_season <= ? AND end_season >= ?`).get(Number(driverId), year, year);
}
export function seatSituation(db, teamId, nextYear, curYear, movingDriverId = null) {
  const all = (q, ...p) => db.prepare(q).all(...p);
  const get = (q, ...p) => db.prepare(q).get(...p);
  const base = teamSeats(db, teamId, curYear, curYear);
  const staying = base.filter(id => {
    const nr = get('SELECT team_id FROM driver_team_history WHERE driver_id=? AND season=?', id, nextYear);
    return !nr || Number(nr.team_id) === Number(teamId);
  });
  const incoming = all('SELECT driver_id FROM driver_team_history WHERE team_id=? AND season=?', teamId, nextYear).map(r => Number(r.driver_id));
  let seats = [...new Set([...staying, ...incoming])].filter(id => id !== Number(movingDriverId));
  const contracted = seats.filter(id => isContractedFor(db, id, nextYear));
  const free = seats.filter(id => !isContractedFor(db, id, nextYear));
  const detail = id => ({
    id,
    name: get('SELECT name FROM drivers WHERE id=?', id)?.name,
    mv: marketValue(db, id)
  });
  if (seats.length < 2) return {
    available: true,
    openSeat: true,
    displaced: null
  };
  if (free.length > 0) {
    const vulnerable = free.filter(id => !isDriverProtected(db, id, curYear).protected);
    if (vulnerable.length > 0) {
      const weakest = vulnerable.map(detail).sort((a, b) => a.mv - b.mv)[0];
      return {
        available: true,
        openSeat: false,
        displaced: weakest
      };
    }
  }
  return {
    available: false,
    openSeat: false,
    displaced: null,
    reason: 'Both seats are under contract — no room until a deal expires.'
  };
}
export function firstOpenSeason(db, teamId, fromSeason, movingDriverId, maxAhead = 6) {
  const cur = currentYear(db);
  for (let y = fromSeason; y < fromSeason + maxAhead; y++) {
    const s = seatSituation(db, teamId, y, cur, movingDriverId);
    if (s.available) return {
      season: y,
      ...s
    };
  }
  return null;
}
export function getOffers(db, driverId) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const all = (q, ...p) => db.prepare(q).all(...p);
  const cur = currentYear(db);
  const nextYear = cur + 1;
  const d = get('SELECT id, name FROM drivers WHERE id = ?', Number(driverId));
  if (!d) return null;
  const contract = get(`SELECT dc.*, t.name team, t.id team_id FROM driver_contracts dc JOIN teams t ON t.id = dc.team_id
    WHERE dc.driver_id = ? AND dc.status = 'active' ORDER BY dc.end_season DESC LIMIT 1`, Number(driverId));
  const currentTeamId = contract?.team_id ?? teamSeats(db, null, nextYear, cur);
  const c = career(db, Number(driverId));
  const mv = marketValue(db, Number(driverId));
  const {
    tier,
    leverage
  } = statureTier(c, mv);
  const base = baseSalary(db, Number(driverId), cur);
  const dob = get('SELECT date_of_birth dob FROM drivers WHERE id=?', Number(driverId))?.dob;
  const age = dob ? cur - new Date(dob).getFullYear() : 27;
  const len = contractLength(c, Number(driverId), age);
  const dealStart = (contract ? Number(contract.end_season) : cur) + 1;
  const eligible = !contract || Number(contract.end_season) <= nextYear;
  const offers = [];
  if (contract) {
    const st = teamStrength(db, contract.team_id);
    const salary = round1(base * (1.10 + leverage * 0.24));
    offers.push({
      team_id: contract.team_id,
      team: contract.team,
      team_color: get('SELECT color_primary c FROM teams WHERE id = ?', contract.team_id)?.c,
      is_current: true,
      salary_m: salary,
      years: len + (tier === 'superstar' ? 1 : 0),
      start_season: dealStart,
      eagerness: tier === 'superstar' ? 96 : tier === 'star' ? 82 : tier === 'established' ? 64 : 48,
      role: tier === 'superstar' || tier === 'star' ? 'Team Leader' : 'Race Driver',
      strength: st.strength,
      prestige: st.prestige,
      displaces: null,
      pitch: tier === 'superstar' ? `The team want to build everything around you — top money, a long deal, and a car shaped to your feedback. They will not let you walk.` : tier === 'star' ? `You're the leader here. Continuity, a strong package, and the loyalty premium you've earned.` : `A team that knows you and rates you. Stay, and the seat — and the extra loyalty money — is yours.`
    });
  }
  const p = isDriverProtected(db, Number(driverId), cur);
  if (p.protected && offers.length > 0) {
    offers[0].pitch = 'Your performances have made you a priority for us. We want to secure your future here with a renewal.';
    offers[0].eagerness = 100;
  }
  const retentionOnly = p.protected && offers.length > 0;
  const rivalTeams = retentionOnly ? [] : all('SELECT id, name, color_primary FROM teams WHERE id != ? ', contract?.team_id ?? -1);
  const curStrength = contract ? teamStrength(db, contract.team_id).strength : 40;
  const scored = [];
  for (const t of rivalTeams) {
    const st = teamStrength(db, t.id);
    const open = firstOpenSeason(db, t.id, dealStart, Number(driverId));
    if (!open) continue;
    const seat = open;
    const disp = seat.displaced;
    const upgradeOverSeat = disp ? mv - disp.mv : mv;
    let interest = 0;
    if (tier === 'superstar') interest += 60;
    if (tier === 'star') interest += 35;
    interest += clamp(upgradeOverSeat, -30, 40);
    interest += (st.strength - curStrength) * 0.5;
    interest += st.morale * 0.1;
    if (seat.openSeat) interest += 20;
    const budget = Number(get('SELECT budget FROM team_attributes WHERE team_id = ?', t.id)?.budget ?? 70);
    scored.push({
      t,
      st,
      disp,
      interest,
      seat,
      budget
    });
  }
  scored.sort((a, b) => b.interest - a.interest);
  const picks = scored.filter(s => s.interest > 12).slice(0, 3);
  for (const {
    t,
    st,
    disp,
    seat,
    interest,
    budget
  } of picks) {
    const strongerCar = st.strength > curStrength + 6;
    const desire = clamp((interest - 12) / 110, 0, 1);
    const wealth = clamp((budget - 62) / 38, -0.25, 1);
    const flavour = (hash(t.id * 131 + Number(driverId)) % 100 / 100 - 0.5) * 0.07;
    const premium = 0.96 + leverage * 0.14 + desire * 0.42 + wealth * 0.13 + flavour;
    const salary = round1(base * Math.max(0.85, premium));
    const eagerness = clamp(Math.round(18 + desire * 74 + (strongerCar ? -6 : 4)), 8, 100);
    const role = disp && mv > disp.mv + 12 || tier === 'superstar' ? 'Team Leader' : st.strength >= 82 ? 'Co-Lead (alongside a star)' : 'Race Driver';
    const pitch = desire >= 0.75 ? `${t.name} are ALL IN on you — top dollar, total commitment. They see you as the difference between contending and winning.` : strongerCar ? `A faster car and a genuine shot at silverware. ${t.name} believe you're the final piece.` : desire >= 0.45 ? `${t.name} want you as their number one and will build around your name.` : `${t.name} are interested, though they're not about to break the bank. A fresh start, if you'll take their terms.`;
    const yrs = clamp(len + (strongerCar ? 1 : 0) - (t.id % 3 === 0 ? 1 : 0), 1, 5);
    offers.push({
      team_id: t.id,
      team: t.name,
      team_color: t.color_primary,
      is_current: false,
      salary_m: salary,
      years: yrs,
      role,
      strength: st.strength,
      prestige: st.prestige,
      start_season: seat.season,
      eagerness,
      displaces: disp ? {
        id: disp.id,
        name: disp.name
      } : null,
      open_seat: !!seat.openSeat,
      pitch
    });
  }
  offers.forEach(o => {
    o.appeal = Math.round(o.strength * 0.6 + o.salary_m * 0.5 + (o.role.startsWith('Team Leader') ? 12 : 0));
  });
  const currentOffer = offers.find(o => o.is_current);
  const rivals = offers.filter(o => !o.is_current).sort((a, b) => b.appeal - a.appeal);
  const {
    maxRounds,
    top_market
  } = negotiationLimits(db, Number(driverId), rivals.length);
  return {
    driver: {
      id: d.id,
      name: d.name,
      tier,
      market_value: mv,
      leverage: Math.round(leverage * 100)
    },
    current_contract: contract ? {
      team: contract.team,
      team_id: contract.team_id,
      end_season: contract.end_season,
      salary_m: contract.salary_m,
      role: contract.role
    } : null,
    eligible,
    retention_only: retentionOnly,
    next_season: dealStart,
    max_rounds: maxRounds,
    top_market,
    offers: [...(currentOffer ? [currentOffer] : []), ...rivals]
  };
}
export function evaluateCounter(db, driverId, offer, ask) {
  const c = career(db, Number(driverId));
  const mv = marketValue(db, Number(driverId));
  const {
    leverage
  } = statureTier(c, mv);
  const baseSal = Number(offer.salary_m);
  const wantSal = Number(ask.salary_m ?? baseSal);
  const wantYears = Number(ask.years ?? offer.years);
  const wantRole = ask.role ?? offer.role;
  const eager = clamp(Number(offer.eagerness ?? 50) / 100, 0, 1);
  const attempt = Math.max(0, Number(ask.attempt ?? 0));
  const maxRounds = Number(ask.maxRounds ?? Infinity);
  const finalRound = attempt >= maxRounds - 1;
  const retentionBoost = offer.is_current ? 0.10 : 0;
  const salaryCeiling = baseSal * (1 + 0.04 + leverage * 0.18 + eager * 0.45 + retentionBoost);
  const yearCeiling = offer.years + (leverage > 0.7 ? 2 : leverage > 0.5 ? 1 : 0) + (eager > 0.7 ? 1 : 0);
  const roleUpgradeOk = leverage > 0.7 || eager > 0.8 || offer.is_current && leverage > 0.5 || wantRole === offer.role;
  const salaryOk = wantSal <= salaryCeiling + 0.05;
  const yearsOk = wantYears <= yearCeiling;
  if (salaryOk && yearsOk && roleUpgradeOk) {
    const finalSal = eager > 0.75 ? round1(Math.min(salaryCeiling, wantSal * 1.03)) : round1(wantSal);
    return {
      accepted: true,
      terms: {
        salary_m: finalSal,
        years: wantYears,
        role: wantRole
      },
      message: eager > 0.75 ? `Done — and ${offer.team} have nudged it up to $${finalSal}M without being asked. They are NOT letting you get away.` : eager > 0.45 ? `${offer.team} think it over… and agree. You've squeezed a better deal out of them.` : `${offer.team} accept, reluctantly. Don't expect them to be thrilled about it.`
    };
  }
  if (finalRound) {
    if (offer.is_current) {
      return {
        accepted: true,
        forced: true,
        terms: {
          salary_m: round1(baseSal),
          years: offer.years,
          role: offer.role
        },
        message: `${offer.team} put their final terms on the table — $${round1(baseSal)}M over ${offer.years} year${offer.years > 1 ? 's' : ''}, and won't be moved again. Take it or leave it.`
      };
    }
    return {
      withdrawn: true,
      accepted: false,
      forced: true,
      message: `The talks have run their course. ${offer.team} won't keep haggling — they've PULLED THE OFFER and moved on to other targets.`
    };
  }
  const patience = eager * 0.7 + 0.35 - attempt * 0.28;
  if (patience < 0 && !offer.is_current) {
    return {
      withdrawn: true,
      accepted: false,
      message: `${offer.team} have had enough of the brinkmanship. "We've made our position clear." They've PULLED THE OFFER and turned to other targets.`
    };
  }
  const reach = clamp((offer.is_current ? 0.25 : 0.15) + eager * 0.55 + attempt * 0.12, 0, 0.92);
  const target = Math.min(salaryCeiling, baseSal + Math.max(0, wantSal - baseSal) * reach);
  const counterSal = round1(Math.max(baseSal, target));
  const counterYears = Math.min(wantYears, yearCeiling);
  const counterRole = roleUpgradeOk ? wantRole : offer.role;
  const moved = counterSal > baseSal + 0.05 || counterYears > offer.years || counterRole !== offer.role;
  let message;
  if (eager > 0.7 && moved) {
    message = `${offer.team} really don't want to lose you — they've come up to $${counterSal}M over ${counterYears} year${counterYears > 1 ? 's' : ''}. Push once more and you might get the lot.`;
  } else if (moved) {
    message = `${offer.team} won't go all the way to your number, but they've improved the offer to $${counterSal}M over ${counterYears} year${counterYears > 1 ? 's' : ''}. ${patience < 0.3 ? 'And they are getting twitchy.' : 'Take it or leave it.'}`;
  } else {
    message = `${offer.team} hold firm and won't be squeezed. "The offer is the offer." ${eager < 0.4 ? "They can take you or leave you — and they're leaning toward leave." : 'Push much harder and you risk the seat.'}`;
  }
  return {
    accepted: false,
    terms: {
      salary_m: counterSal,
      years: counterYears,
      role: counterRole
    },
    message
  };
}
export function executeSigning(db, driverId, terms) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const cur = currentYear(db);
  const id = Number(driverId);
  const teamId = Number(terms.team_id);
  const years = clamp(Number(terms.years) || 2, 1, 6);
  const salary = round1(Number(terms.salary_m) || baseSalary(db, id, cur));
  const role = terms.role || 'Race Driver';
  const driver = get('SELECT name FROM drivers WHERE id = ?', id)?.name;
  const team = get('SELECT name FROM teams WHERE id = ?', teamId)?.name;
  if (!driver || !team) throw new Error('Unknown driver or team');
  const active = get(`SELECT team_id, end_season, t.name team FROM driver_contracts dc JOIN teams t ON t.id = dc.team_id
    WHERE dc.driver_id = ? AND dc.status = 'active' ORDER BY end_season DESC LIMIT 1`, id);
  const fromTeamId = active?.team_id ?? null;
  const isRenewal = fromTeamId != null && Number(fromTeamId) === teamId;
  const dealStart = (active ? Number(active.end_season) : cur) + 1;
  const setContract = (drvId, tmId, sal, yrs, rl, startS) => {
    const chk = checkContract(db, {
      driverId: drvId,
      startSeason: startS,
      endSeason: startS + yrs - 1,
      salaryM: sal,
      role: rl,
      source: 'executeSigning'
    });
    if (!chk.ok) throw new Error(`Contract rejected — it ${chk.reason}. This deal cannot be signed.`);
    sal = chk.salaryM;
    db.prepare(`UPDATE driver_contracts SET status = 'expired' WHERE driver_id = ? AND status = 'active'`).run(drvId);
    db.prepare(`
      INSERT INTO driver_contracts (driver_id, team_id, start_season, end_season, role, status, salary_m)
      VALUES (?,?,?,?,?, 'active', ?)
      ON CONFLICT(driver_id, start_season) DO UPDATE SET
        team_id = excluded.team_id, end_season = excluded.end_season,
        role = excluded.role, status = 'active', salary_m = excluded.salary_m
    `).run(drvId, tmId, startS, startS + yrs - 1, rl, sal);
  };
  const setSeat = (drvId, tmId, startS) => {
    const exists = get('SELECT id FROM driver_team_history WHERE driver_id = ? AND season = ?', drvId, startS);
    if (exists) db.prepare('UPDATE driver_team_history SET team_id = ? WHERE id = ?').run(tmId, exists.id);else db.prepare('INSERT INTO driver_team_history (driver_id, team_id, season) VALUES (?,?,?)').run(drvId, tmId, startS);
  };
  let displaced = null;
  let startSeason = dealStart;
  if (isRenewal) {
    setContract(id, teamId, salary, years, role, startSeason);
    setSeat(id, teamId, startSeason);
    const st = teamStrength(db, teamId);
    publishNews(db, {
      season: cur,
      source: 'formula1',
      category: 'transfer_rumor',
      importance: 4,
      headline: `${driver} signs on: new ${team} deal through ${startSeason + years - 1}`,
      summary: `${driver} ends the speculation by committing to ${team} on a ${years}-year contract (from ${startSeason}) worth a reported $${salary}M a year as ${role}. "This is where I belong," the ${st.prestige.toLowerCase()} outfit's talisman said.`,
      driverIds: [id],
      teamId
    });
  } else {
    const open = firstOpenSeason(db, teamId, dealStart, id);
    if (!open) {
      throw new Error(`${team} have no seat coming free any time soon — both drivers are locked in under contract. You can't sign here until one of their deals expires.`);
    }
    startSeason = open.season;
    displaced = open.displaced;
    setContract(id, teamId, salary, years, role, startSeason);
    setSeat(id, teamId, startSeason);
    if (displaced && fromTeamId) {
      const dsal = baseSalary(db, displaced.id, cur);
      setContract(displaced.id, fromTeamId, dsal, 2, 'Race Driver', startSeason);
      setSeat(displaced.id, fromTeamId, startSeason);
    }
    const st = teamStrength(db, teamId);
    publishNews(db, {
      season: cur,
      source: 'formula1',
      category: 'transfer_rumor',
      importance: 5,
      headline: `BOMBSHELL: ${driver} to join ${team} for ${startSeason}`,
      summary: `The worst-kept secret in the paddock is official — ${driver} will race for ${team} from ${startSeason} on a ${years}-year deal worth around $${salary}M a year${active ? `, walking away from ${active.team}` : ''}. ${st.prestige === 'Championship contender' ? 'A move that reshapes the title picture.' : 'A statement of intent from both camps.'}${displaced ? ` ${displaced.name}, out of contract, makes way${fromTeamId ? ` and heads the other way to ${active.team}` : ''}.` : ' The vacant seat is his.'}`,
      driverIds: displaced ? [id, displaced.id] : [id],
      teamId
    });
  }
  return {
    ok: true,
    kind: isRenewal ? 'renewal' : 'transfer',
    driver,
    team,
    salary_m: salary,
    years,
    role,
    from_season: startSeason,
    to_season: startSeason + years - 1,
    displaced: displaced ? displaced.name : null
  };
}
