import { extraRecords } from './history-records-extra.js';
import { HISTORY, simulationRows, simulatedChampions } from './history.js';
const byRace = new Map(HISTORY.races.map(r => [r.id, r]));
const baseRows = HISTORY.results.map(r => ({
  ...r,
  ...{
    year: byRace.get(r.race_id).year,
    round: byRace.get(r.race_id).round,
    date: byRace.get(r.race_id).date,
    pole_date: byRace.get(r.race_id).pole_date,
    race_name: byRace.get(r.race_id).name,
    circuit_id: byRace.get(r.race_id).circuit_id
  },
  simulation: false
}));
const starts = r => r.started ?? Number(!['DNS', 'DNQ', 'DNPQ', 'DNP', 'EX'].includes(r.status));
const podium = r => r.position > 0 && r.position <= 3;
const sum = (a, key) => a.reduce((n, r) => n + (Number(r[key]) || 0), 0);
const round = n => Math.round(n * 100) / 100;
function age(birth, date) {
  if (!birth || !date) return null;
  const b = new Date(birth + 'T00:00:00Z'),
    d = new Date(date + 'T00:00:00Z');
  let years = d.getUTCFullYear() - b.getUTCFullYear();
  let anniversary = new Date(Date.UTC(b.getUTCFullYear() + years, b.getUTCMonth(), b.getUTCDate()));
  if (anniversary > d) {
    years--;
    anniversary = new Date(Date.UTC(b.getUTCFullYear() + years, b.getUTCMonth(), b.getUTCDate()));
  }
  return {
    days: Math.round((d - b) / 86400000),
    label: `${years}y ${Math.round((d - anniversary) / 86400000)}d`
  };
}
export function rankRows(rows, ascending = false) {
  const sorted = rows.filter(r => Number.isFinite(r.value)).sort((a, b) => (ascending ? a.value - b.value : b.value - a.value) || a.name.localeCompare(b.name) || String(a.detail ?? '').localeCompare(String(b.detail ?? '')));
  let last,
    rank = 0;
  return sorted.map((r, i) => {
    if (r.value !== last) rank = i + 1;
    last = r.value;
    return {
      ...r,
      rank,
      value: Number.isInteger(r.value) ? r.value : round(r.value)
    };
  }).filter(r => r.rank <= 10);
}
export function recordBook(db, scope = 'real') {
  const includeSim = scope === 'combined',
    sim = includeSim ? simulationRows(db) : [],
    rows = [...baseRows, ...sim],
    raceRows = rows.filter(r => r.type === 'race');
  const people = new Map(HISTORY.drivers.map(d => [d.id, {
    id: d.id,
    name: d.name,
    birth: d.date_of_birth,
    base: d,
    rows: [],
    sim: []
  }]));
  for (const r of rows) {
    if (!people.has(r.driver_id)) people.set(r.driver_id, {
      id: r.driver_id,
      name: r.name,
      birth: r.birth,
      base: {},
      rows: [],
      sim: []
    });
    const p = people.get(r.driver_id);
    p.rows.push(r);
    if (r.simulation) p.sim.push(r);
  }
  const cards = [];
  const add = (id, title, category, unit, note, items, ascending = false) => cards.push({
    id,
    title,
    category,
    unit,
    note,
    rows: rankRows(items, ascending)
  });
  const src = (real, simulated) => simulated ? 'combined' : 'real';
  const champs = includeSim ? simulatedChampions(db) : [];
  const localIds = new Map(db.prepare('SELECT id,history_driver_id,name FROM drivers').all().map(d => [d.history_driver_id ?? `sim-driver-${d.id}`, d.id]));
  const metrics = [['wins', 'Grand Prix wins', 'Wins', 'total_race_wins', r => r.type === 'race' && r.position === 1], ['podiums', 'Grand Prix podiums', 'Podiums', 'total_podiums', r => r.type === 'race' && podium(r)], ['poles', 'Pole positions', 'Poles', 'total_pole_positions', r => r.type === 'race' && r.pole === 1], ['fastest_laps', 'Fastest laps', 'Laps', 'total_fastest_laps', r => r.type === 'race' && r.fastest === 1], ['starts', 'Grand Prix starts', 'Starts', 'total_race_starts', r => r.type === 'race' && starts(r)], ['sprint_wins', 'Sprint wins', 'Wins', 'total_sprint_race_wins', r => r.type === 'sprint' && r.position === 1], ['grand_slams', 'Grand slams', 'Slams', 'total_grand_slams', r => r.type === 'race' && r.grand_slam === 1], ['dotd', 'Driver of the Day', 'Awards', 'total_driver_of_the_day', r => r.type === 'race' && r.dotd === 1]];
  for (const [id, title, unit, key, predicate] of metrics) {
    add(id, title, 'Career', unit, id === 'poles' ? 'Official pole credit; sprint rules vary by year.' : id === 'dotd' ? 'Award introduced in 2016; only recorded votes included.' : id === 'grand_slams' ? 'Pole, victory, fastest lap and every race lap led.' : 'Grand Prix and sprint statistics are kept separate.', [...people.values()].map(p => {
      const real = p.base[key] ?? 0,
        played = p.sim.filter(r => r.played && predicate(r)).length,
        simulated = p.sim.filter(r => !r.played && predicate(r)).length;
      return {
        name: p.name,
        driver_id: localIds.get(p.id),
        value: real + played + simulated,
        real,
        played,
        simulated,
        source: src(real, played + simulated)
      };
    }).filter(r => r.value > 0));
  }
  add('points', 'Career points', 'Career', 'Points', 'Points awarded under each era’s rules, including sprints; not normalized across eras.', [...people.values()].map(p => {
    const real = p.base.total_points ?? 0,
      played = sum(p.sim.filter(r => r.played), 'points'),
      simulated = sum(p.sim.filter(r => !r.played), 'points');
    return {
      name: p.name,
      value: real + played + simulated,
      real,
      played,
      simulated,
      source: src(real, played + simulated)
    };
  }).filter(r => r.value > 0));
  add('titles', 'World championships', 'Career', 'Titles', 'Only completed championships. The real 2026 title has not been awarded.', [...people.values()].map(p => {
    const real = p.base.total_championship_wins ?? 0,
      game = champs.filter(c => c.winner.id === localIds.get(p.id)).length;
    return {
      name: p.name,
      value: real + game,
      real,
      game,
      source: src(real, game)
    };
  }).filter(r => r.value > 0));
  for (const [id, title, fn] of [['top10', 'Top-10 classifications', r => r.type === 'race' && r.position > 0 && r.position <= 10], ['top5', 'Top-five classifications', r => r.type === 'race' && r.position > 0 && r.position <= 5], ['front_row', 'Front-row grid positions', r => r.type === 'race' && r.grid > 0 && r.grid <= 2], ['sprint_podiums', 'Sprint podiums', r => r.type === 'sprint' && podium(r)], ['hat_tricks', 'Race hat tricks', r => r.type === 'race' && r.pole === 1 && r.position === 1 && r.fastest === 1]]) {
    add(id, title, 'Career', 'Count', id === 'hat_tricks' ? 'Pole, win and fastest lap; grand slams are included.' : id === 'front_row' ? 'Numeric starting-grid positions 1 or 2; DNS excluded.' : 'Final classifications count; a classified retirement can still qualify.', [...people.values()].map(p => {
      const real = p.rows.filter(r => !r.simulation && fn(r) && (id !== 'front_row' || starts(r))).length,
        played = p.sim.filter(r => r.played && fn(r) && (id !== 'front_row' || starts(r))).length,
        simulated = p.sim.filter(r => !r.played && fn(r) && (id !== 'front_row' || starts(r))).length;
      return {
        name: p.name,
        value: real + played + simulated,
        real,
        played,
        simulated,
        source: src(real, played + simulated)
      };
    }).filter(r => r.value > 0));
  }
  for (const [id, title, predicate, field] of [['win_rate', 'Career win rate', r => r.position === 1, 'total_race_wins'], ['podium_rate', 'Career podium rate', podium, 'total_podiums'], ['pole_rate', 'Career pole rate', r => r.pole === 1, 'total_pole_positions']]) {
    add(id, title, 'Career', '%', 'Minimum 20 Grand Prix starts. Rates use official historical career totals.', [...people.values()].map(p => {
      const n = (p.base.total_race_starts ?? 0) + p.sim.filter(r => r.type === 'race' && starts(r)).length,
        count = (p.base[field] ?? 0) + p.sim.filter(r => r.type === 'race' && predicate(r)).length;
      return {
        name: p.name,
        value: n >= 20 ? count * 100 / n : NaN,
        detail: `${count} from ${n} starts`,
        source: p.sim.length ? 'combined' : 'real'
      };
    }).filter(r => r.value > 0));
  }
  add('circuits', 'Different circuits won', 'Career', 'Circuits', 'Circuit identities are merged across years and layout changes.', [...people.values()].map(p => ({
    name: p.name,
    value: new Set(p.rows.filter(r => r.type === 'race' && r.position === 1).map(r => r.circuit_id)).size,
    source: p.sim.some(r => r.position === 1) ? 'combined' : 'real'
  })).filter(r => r.value > 0));
  const seasonMap = new Map(HISTORY.driverSeasons.map(s => [`${s.driver_id}/${s.year}`, {
    ...s,
    simulation: false
  }]));
  for (const r of sim) {
    const key = `${r.driver_id}/${r.year}`,
      s = seasonMap.get(key) ?? {
        driver_id: r.driver_id,
        year: r.year,
        total_race_starts: 0,
        total_race_wins: 0,
        total_podiums: 0,
        total_pole_positions: 0,
        total_fastest_laps: 0,
        total_points: 0
      };
    s.simulation = true;
    s.total_points += r.points;
    if (r.type === 'race') {
      s.total_race_starts += starts(r);
      s.total_race_wins += Number(r.position === 1);
      s.total_podiums += Number(podium(r));
      s.total_pole_positions += Number(r.pole === 1);
      s.total_fastest_laps += Number(r.fastest === 1);
    }
    seasonMap.set(key, s);
  }
  const seasons = [...seasonMap.values()];
  const locked = new Set(db.prepare('SELECT year FROM seasons WHERE locked=1').all().map(s => s.year));
  for (const [id, title, field, unit] of [['season_wins', 'Most wins in a season', 'total_race_wins', 'Wins'], ['season_podiums', 'Most podiums in a season', 'total_podiums', 'Podiums'], ['season_poles', 'Most poles in a season', 'total_pole_positions', 'Poles'], ['season_fastest', 'Most fastest laps in a season', 'total_fastest_laps', 'Laps'], ['season_points', 'Most points in a season', 'total_points', 'Points']]) {
    add(id, title, 'Seasons', unit, 'One row per driver-season; equal values share a rank. In-progress seasons are marked.', seasons.map(s => ({
      name: people.get(s.driver_id)?.name ?? s.driver_id,
      value: s[field],
      detail: `${s.year}${s.year >= 2026 && (!includeSim || !locked.has(s.year)) ? ' · in progress' : ''}`,
      year: s.year,
      source: s.simulation ? 'combined' : 'real'
    })).filter(r => r.value > 0));
  }
  add('season_win_rate', 'Season win rate', 'Seasons', '%', 'Completed seasons only; wins divided by championship Grands Prix, including rounds the driver missed.', seasons.filter(s => s.year < 2026 || includeSim && locked.has(s.year)).map(s => {
    const n = new Set(raceRows.filter(r => r.year === s.year).map(r => r.race_id)).size;
    return {
      name: people.get(s.driver_id)?.name ?? s.driver_id,
      value: s.total_race_wins * 100 / n,
      detail: `${s.year} · ${s.total_race_wins} / ${n} races`,
      source: s.simulation ? 'combined' : 'real'
    };
  }).filter(r => r.value > 0));
  for (const [id, title, fn, ascending] of [['youngest_win', 'Youngest race winners', r => r.position === 1, true], ['oldest_win', 'Oldest race winners', r => r.position === 1, false], ['youngest_pole', 'Youngest pole sitters', r => r.pole === 1, true], ['oldest_pole', 'Oldest pole sitters', r => r.pole === 1, false], ['youngest_podium', 'Youngest podium finishers', podium, true], ['oldest_podium', 'Oldest podium finishers', podium, false]]) {
    const a = [];
    for (const p of people.values()) {
      const events = p.rows.filter(r => r.type === 'race' && fn(r)).map(r => ({
        r,
        age: age(p.birth, id.includes('pole') ? r.pole_date ?? r.date : r.date)
      })).filter(e => e.age).sort((a, b) => ascending ? a.age.days - b.age.days : b.age.days - a.age.days);
      if (events.length) {
        const {
          r,
          age: a0
        } = events[0];
        a.push({
          name: p.name,
          value: a0.days,
          display: a0.label,
          detail: `${r.race_name} · ${r.year}`,
          source: r.played ? 'played' : r.simulation ? 'simulation' : 'real'
        });
      }
    }
    add(id, title, 'Milestones', 'Age', 'One result per driver. Pole age uses qualifying date when recorded, otherwise race-day age; other ages use race day.', a, ascending);
  }
  for (const [id, title, condition, value, note] of [['deepest_win', 'Wins from furthest back', r => r.position === 1, r => r.grid, 'Numeric starting grid only; pit-lane starts have no numbered slot.'], ['places_gained', 'Most places gained', r => r.position > 0, r => r.grid - r.position, 'Start-to-final-classification gain; pit-lane starts excluded.'], ['podium_comeback', 'Largest podium comebacks', podium, r => r.grid - r.position, 'Numeric starting grid to final podium position.']]) {
    add(id, title, 'Races', id === 'deepest_win' ? 'Grid' : 'Places', note, raceRows.filter(r => r.grid > 0 && condition(r)).map(r => ({
      name: people.get(r.driver_id)?.name ?? r.name,
      value: value(r),
      detail: `${r.year} ${r.race_name} · P${r.grid} → P${r.position}`,
      source: r.played ? 'played' : r.simulation ? 'simulation' : 'real'
    })).filter(r => r.value > 0));
  }
  for (const [id, title, fn] of [['win_streak', 'Wins across successive entries', r => r.position === 1], ['podium_streak', 'Podiums across successive entries', podium], ['points_streak', 'Points across successive entries', r => r.points > 0], ['pole_streak', 'Poles across successive entries', r => r.pole === 1]]) {
    const a = [];
    for (const p of people.values()) {
      const rr = p.rows.filter(r => r.type === 'race').sort((a, b) => a.year - b.year || a.round - b.round);
      let current = [],
        best = [];
      for (const r of rr) {
        if (fn(r)) {
          current.push(r);
          if (current.length > best.length) best = [...current];
        } else current = [];
      }
      if (best.length) a.push({
        name: p.name,
        value: best.length,
        detail: `${best[0].year} ${best[0].race_name} → ${best.at(-1).year} ${best.at(-1).race_name}`,
        source: best.some(r => r.simulation) ? 'combined' : 'real'
      });
    }
    add(id, title, 'Streaks', 'Races', 'Successive Grand Prix entries for each driver; a missed event is not an entry. One personal-best run per driver.', a);
  }
  const eventOrder = [...new Map(raceRows.map(r => [r.race_id, {
    id: r.race_id,
    year: r.year,
    round: r.round
  }])).values()].sort((a, b) => a.year - b.year || a.round - b.round);
  const eventIndex = new Map(eventOrder.map((r, i) => [r.id, i]));
  const eventStreaks = [];
  for (const p of people.values()) {
    let run = [],
      best = [],
      previous = -2;
    for (const r of p.rows.filter(r => r.type === 'race').sort((a, b) => a.year - b.year || a.round - b.round)) {
      const index = eventIndex.get(r.race_id);
      if (index !== previous + 1) run = [];
      if (r.points > 0) {
        run.push(r);
        if (run.length > best.length) best = [...run];
      } else run = [];
      previous = index;
    }
    if (best.length) eventStreaks.push({
      name: p.name,
      value: best.length,
      detail: `${best[0].year} ${best[0].race_name} → ${best.at(-1).year} ${best.at(-1).race_name}`,
      source: best.some(r => r.simulation) ? 'combined' : 'real'
    });
  }
  add('points_streak_rounds', 'Consecutive points-scoring rounds', 'Streaks', 'Races', 'Every championship round counts. A missed round breaks the streak; Hamilton’s Sakhir 2020 absence ends his 48-race run.', eventStreaks);
  const teamMap = new Map(HISTORY.constructors.map(t => [t.id, {
    name: t.name,
    base: t,
    sim: []
  }]));
  for (const r of sim) {
    if (!teamMap.has(r.constructor_id)) teamMap.set(r.constructor_id, {
      name: r.team,
      base: {},
      sim: []
    });
    teamMap.get(r.constructor_id).sim.push(r);
  }
  for (const [id, title, field, predicate] of [['team_wins', 'Constructor wins', 'total_race_wins', r => r.type === 'race' && r.position === 1], ['team_podiums', 'Constructor podiums', 'total_podiums', r => r.type === 'race' && podium(r)], ['team_poles', 'Constructor poles', 'total_pole_positions', r => r.type === 'race' && r.pole === 1], ['team_sprint_wins', 'Constructor sprint wins', 'total_sprint_race_wins', r => r.type === 'sprint' && r.position === 1]]) {
    add(id, title, 'Constructors', 'Count', 'Constructor identities follow F1DB; renamed entrants retain their recorded constructor identity.', [...teamMap.values()].map(t => {
      const real = t.base[field] ?? 0,
        played = t.sim.filter(r => r.played && predicate(r)).length,
        simulated = t.sim.filter(r => !r.played && predicate(r)).length;
      return {
        name: t.name,
        value: real + played + simulated,
        real,
        played,
        simulated,
        source: src(real, played + simulated)
      };
    }).filter(r => r.value > 0));
  }
  const tc = includeSim ? simulatedChampions(db, true) : [];
  const ids = new Map(db.prepare('SELECT id,history_constructor_id FROM teams').all().map(t => [t.history_constructor_id, t.id]));
  add('team_titles', 'Constructors’ championships', 'Constructors', 'Titles', 'Constructors’ championship began in 1958; completed seasons only.', [...teamMap.entries()].map(([id, t]) => {
    const real = t.base.total_championship_wins ?? 0,
      game = tc.filter(c => c.winner.id === ids.get(id)).length;
    return {
      name: t.name,
      value: real + game,
      real,
      game,
      source: src(real, game)
    };
  }).filter(r => r.value > 0));
  extraRecords({
    db,
    includeSim,
    people,
    raceRows,
    rows,
    seasons,
    teamMap,
    add
  });
  return {
    scope: includeSim ? 'combined' : 'real',
    cutoff: HISTORY.cutoff,
    verifiedAt: HISTORY.verifiedAt,
    sources: HISTORY.sources,
    historyRaces: HISTORY.races.length,
    playedRaces: new Set(sim.filter(r => r.type === 'race' && r.played).map(r => r.race_id)).size,
    simulatedRaces: new Set(sim.filter(r => r.type === 'race' && !r.played).map(r => r.race_id)).size,
    cards
  };
}
