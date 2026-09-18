import { HISTORY, standings } from './history.js';
const sum = (r, f) => r.reduce((n, x) => n + (Number(f(x)) || 0), 0);
const retired = r => !!r.reason && !['DNS', 'DNQ', 'DNPQ', 'DSQ', 'EX'].includes(r.status);
const classified = r => r.position > 0;
const validGrid = r => r.grid > 0 && classified(r);
const source = rows => rows.some(r => r.simulation) ? 'combined' : 'real';
export function extraRecords({
  db,
  includeSim,
  people,
  raceRows,
  rows,
  seasons,
  teamMap,
  add
}) {
  const pp = [...people.values()],
    career = p => {
      const rr = p.sim.filter(r => r.type === 'race');
      return {
        wins: (p.base.total_race_wins ?? 0) + rr.filter(r => r.position === 1).length,
        podiums: (p.base.total_podiums ?? 0) + rr.filter(r => r.position > 0 && r.position <= 3).length,
        points: (p.base.total_points ?? 0) + sum(p.sim, r => r.points),
        starts: (p.base.total_race_starts ?? 0) + rr.filter(r => r.started).length
      };
    };
  const counts = [['retirements', 'Grand Prix retirements', 'Reliability', retired, 'Mechanical and accident retirements, including classified retirements; DNS and disqualifications excluded.'], ['second_places', 'Second-place finishes', 'Career', r => r.position === 2, 'Final Grand Prix classifications.'], ['third_places', 'Third-place finishes', 'Career', r => r.position === 3, 'Final Grand Prix classifications.'], ['fourth_places', 'Fourth-place finishes', 'Career', r => r.position === 4, 'Final Grand Prix classifications.'], ['points_finishes', 'Points-scoring Grands Prix', 'Career', r => r.points > 0, 'A Grand Prix with points awarded under its era’s rules; sprints excluded.'], ['poles_not_won', 'Poles without a race win', 'Racecraft', r => r.pole === 1 && r.position !== 1, 'Official pole credits not converted into a Grand Prix victory.'], ['wins_from_grid_one', 'Wins from grid position one', 'Racecraft', r => r.grid === 1 && r.position === 1, 'Starting first and winning does not imply leading every lap.'], ['win_fastest_double', 'Win + fastest-lap doubles', 'Racecraft', r => r.position === 1 && r.fastest === 1, 'Grand Prix wins with the fastest lap in the same race.'], ['five_places_gained', 'Races gaining five or more places', 'Racecraft', r => validGrid(r) && r.grid - r.position >= 5, 'Numeric grid to final classification; excludes pit-lane starts.'], ['five_places_lost', 'Races losing five or more places', 'Racecraft', r => validGrid(r) && r.position - r.grid >= 5, 'Classified results only; excludes retirements without a classification.'], ['wins_outside_top_three', 'Wins from outside the top three', 'Racecraft', r => r.grid > 3 && r.position === 1, 'Numeric starting-grid positions only.'], ['podiums_outside_top_ten', 'Podiums from outside the top ten', 'Racecraft', r => r.grid > 10 && r.position > 0 && r.position <= 3, 'Numeric starting-grid positions only.'], ['disqualifications', 'Race disqualifications', 'Reliability', r => r.status === 'DSQ', 'Final disqualifications, distinct from retirements and non-starts.'], ['non_starts', 'Did-not-start entries', 'Reliability', r => r.status === 'DNS', 'Official DNS classifications; not counted as starts.']];
  for (const [id, title, category, fn, note] of counts) add(id, title, category, 'Races', note, pp.map(p => {
    const rr = p.rows.filter(r => r.type === 'race' && fn(r));
    return {
      name: p.name,
      value: rr.length,
      source: source(rr)
    };
  }).filter(r => r.value > 0));
  for (const [id, title, fn, unit, note, ascending] of [['average_finish', 'Average classified finish', r => sum(r, x => x.position) / r.length, 'Position', 'Minimum 20 classified Grands Prix. Unclassified results are excluded.', true], ['finish_consistency', 'Classified finish consistency', r => {
    const avg = sum(r, x => x.position) / r.length;
    return Math.sqrt(sum(r, x => (x.position - avg) ** 2) / r.length);
  }, 'Std. dev.', 'Population standard deviation of classified finishes; minimum 20. Lower means less variation.', true], ['career_grid_gain', 'Net positions gained', 'Racecraft', null, null, false]]) {
    if (id === 'career_grid_gain') continue;
    add(id, title, 'Racecraft', unit, note, pp.map(p => {
      const rr = p.rows.filter(r => r.type === 'race' && classified(r));
      return {
        name: p.name,
        value: rr.length >= 20 ? fn(rr) : NaN,
        detail: `${rr.length} classified races`,
        source: source(rr)
      };
    }), ascending);
  }
  add('net_positions_gained', 'Net career positions gained', 'Racecraft', 'Places', 'Sum of numeric grid minus final classification; gains and losses both count.', pp.map(p => {
    const rr = p.rows.filter(r => r.type === 'race' && validGrid(r));
    return {
      name: p.name,
      value: sum(rr, r => r.grid - r.position),
      source: source(rr)
    };
  }).filter(r => r.value > 0));
  add('average_places_gained', 'Average places gained', 'Racecraft', 'Places', 'Minimum 20 classified races with a numeric starting grid.', pp.map(p => {
    const rr = p.rows.filter(r => r.type === 'race' && validGrid(r));
    return {
      name: p.name,
      value: rr.length >= 20 ? sum(rr, r => r.grid - r.position) / rr.length : NaN,
      detail: `${rr.length} races`,
      source: source(rr)
    };
  }));
  add('average_grid', 'Average starting-grid position', 'Racecraft', 'Grid', 'Minimum 20 numeric Grand Prix starting-grid slots. Pit-lane starts excluded.', pp.map(p => {
    const rr = p.rows.filter(r => r.type === 'race' && r.grid > 0 && r.status !== 'DNS');
    return {
      name: p.name,
      value: rr.length >= 20 ? sum(rr, r => r.grid) / rr.length : NaN,
      detail: `${rr.length} grid positions`,
      source: source(rr)
    };
  }), true);
  add('pole_conversion', 'Pole-to-win conversion', 'Racecraft', '%', 'Minimum five official Grand Prix poles.', pp.map(p => {
    const rr = p.rows.filter(r => r.type === 'race' && r.pole === 1),
      n = rr.filter(r => r.position === 1).length;
    return {
      name: p.name,
      value: rr.length >= 5 ? n * 100 / rr.length : NaN,
      detail: `${n} wins / ${rr.length} poles`,
      source: source(rr)
    };
  }));
  add('retirement_rate', 'Lowest retirement rate', 'Reliability', '%', 'Minimum 50 Grand Prix starts; excludes DNS and disqualification.', pp.map(p => {
    const rr = p.rows.filter(r => r.type === 'race'),
      n = career(p).starts;
    return {
      name: p.name,
      value: n >= 50 ? rr.filter(retired).length * 100 / n : NaN,
      detail: `${rr.filter(retired).length} retirements / ${n} starts`,
      source: source(rr)
    };
  }), true);
  add('points_per_start', 'Points per Grand Prix start', 'Career', 'Points', 'Career points include sprints; minimum 20 GP starts. Scoring systems differ by era.', pp.map(p => {
    const c = career(p);
    return {
      name: p.name,
      value: c.starts >= 20 ? c.points / c.starts : NaN,
      detail: `${c.points} points / ${c.starts} GP starts`,
      source: source(p.rows)
    };
  }));
  const simSeasons = includeSim ? db.prepare('SELECT year FROM seasons WHERE year>=2026 AND locked=1').all().map(s => ({
    year: s.year,
    rows: standings(db, s.year)
  })) : [];
  const local = new Map(db.prepare('SELECT id,history_driver_id FROM drivers').all().map(d => [d.id, d.history_driver_id ?? `sim-driver-${d.id}`]));
  const titleRows = [...HISTORY.driverStandings.filter(r => r.year < 2026).map(r => ({
    ...r,
    simulation: false
  })), ...simSeasons.flatMap(s => s.rows.map(r => ({
    year: s.year,
    driver_id: local.get(r.id),
    points: r.points,
    position_number: r.position,
    simulation: true
  })))];
  for (const [id, title, test] of [['championship_seconds', 'Championship runner-up finishes', p => p === 2], ['championship_top_three', 'Top-three championship finishes', p => p > 0 && p <= 3], ['championship_top_five', 'Top-five championship finishes', p => p > 0 && p <= 5]]) add(id, title, 'Championships', 'Seasons', 'Completed championships only; official final standings.', pp.map(p => {
    const rr = titleRows.filter(r => r.driver_id === p.id && test(r.position_number));
    return {
      name: p.name,
      value: rr.length,
      source: source(rr)
    };
  }).filter(r => r.value > 0));
  add('wins_without_title', 'Most wins without a championship', 'Championships', 'Wins', 'No world drivers’ title in the selected scope.', pp.filter(p => !titleRows.some(r => r.driver_id === p.id && r.position_number === 1)).map(p => ({
    name: p.name,
    value: career(p).wins,
    source: source(p.rows)
  })).filter(r => r.value > 0));
  add('points_without_win', 'Most points without a GP win', 'Career', 'Points', 'Career points include sprints; zero Grand Prix wins in this scope.', pp.filter(p => career(p).wins === 0).map(p => ({
    name: p.name,
    value: career(p).points,
    source: source(p.rows)
  })).filter(r => r.value > 0));
  add('starts_without_podium', 'Most starts without a podium', 'Career', 'Starts', 'Grand Prix starts; no Grand Prix podium in this scope.', pp.filter(p => career(p).podiums === 0).map(p => ({
    name: p.name,
    value: career(p).starts,
    source: source(p.rows)
  })).filter(r => r.value > 0));
  const titleYears = [...new Set(titleRows.map(r => r.year))],
    margins = titleYears.map(year => {
      const top = titleRows.filter(r => r.year === year).sort((a, b) => a.position_number - b.position_number);
      return top.length >= 2 ? {
        name: people.get(top[0].driver_id)?.name ?? top[0].driver_id,
        value: top[0].points - top[1].points,
        detail: `${year} · over ${people.get(top[1].driver_id)?.name}`,
        source: source(top.slice(0, 2))
      } : null;
    }).filter(Boolean);
  add('largest_title_margin', 'Largest title-winning margin', 'Championships', 'Points', 'Official championship points, including dropped-score rules in earlier eras.', margins);
  add('smallest_title_margin', 'Closest title-winning margin', 'Championships', 'Points', 'Official championship points; a zero margin means decided on countback.', margins, true);
  const seasonBuckets = new Map();
  for (const r of raceRows) {
    const key = `${r.driver_id}/${r.year}`;
    if (!seasonBuckets.has(key)) seasonBuckets.set(key, []);
    seasonBuckets.get(key).push(r);
  }
  for (const [id, title, fn, note] of [['season_retirements', 'Most retirements in a season', rr => rr.filter(retired).length, 'Grand Prix retirements; DNS and DSQ excluded.'], ['season_places_gained', 'Most net places gained in a season', rr => sum(rr.filter(validGrid), r => r.grid - r.position), 'Numeric grid to final classification; gains and losses both count.'], ['season_points_finishes', 'Most points finishes in a season', rr => rr.filter(r => r.points > 0).length, 'Grand Prix points-scoring results only; sprints excluded.'], ['season_top_fives', 'Most top-five finishes in a season', rr => rr.filter(r => r.position > 0 && r.position <= 5).length, 'Final Grand Prix classifications.']]) add(id, title, 'Seasons', id === 'season_places_gained' ? 'Places' : 'Races', note, [...seasonBuckets.values()].map(rr => ({
    name: people.get(rr[0].driver_id)?.name,
    value: fn(rr),
    detail: `${rr[0].year}${rr[0].year >= 2026 ? ' · selected timeline' : ''}`,
    source: source(rr)
  })).filter(r => r.value > 0));
  add('season_different_winners', 'Most different winners in a season', 'Seasons', 'Drivers', 'Distinct Grand Prix winners. In-progress years reflect results available in this scope.', [...new Set(raceRows.map(r => r.year))].map(year => {
    const rr = raceRows.filter(r => r.year === year && r.position === 1);
    return {
      name: String(year),
      value: new Set(rr.map(r => r.driver_id)).size,
      detail: year >= 2026 ? 'Selected timeline' : 'Completed real season',
      source: source(rr)
    };
  }));
  add('largest_position_loss', 'Largest classified position loss', 'Races', 'Places', 'Numeric starting grid to final classified position; unclassified DNFs excluded.', raceRows.filter(validGrid).map(r => ({
    name: people.get(r.driver_id)?.name,
    value: r.position - r.grid,
    detail: `${r.year} ${r.race_name} · P${r.grid} → P${r.position}`,
    source: r.played ? 'played' : r.simulation ? 'simulation' : 'real'
  })).filter(r => r.value > 0));
  add('single_race_points', 'Most points from one Grand Prix', 'Races', 'Points', 'Grand Prix points only; includes the 2014 Abu Dhabi double-points rule and historical fastest-lap points.', raceRows.map(r => ({
    name: people.get(r.driver_id)?.name,
    value: r.points,
    detail: `${r.year} ${r.race_name}`,
    source: r.played ? 'played' : r.simulation ? 'simulation' : 'real'
  })).filter(r => r.value > 0));
  const circuits = new Map();
  for (const r of raceRows.filter(classified)) {
    const key = `${r.driver_id}/${r.circuit_id}`;
    if (!circuits.has(key)) circuits.set(key, []);
    circuits.get(key).push(r);
  }
  add('circuit_specialists', 'Circuit specialists by average finish', 'Racecraft', 'Position', 'Minimum five classified Grands Prix at a circuit; excludes unclassified results.', [...circuits.values()].filter(rr => rr.length >= 5).map(rr => ({
    name: people.get(rr[0].driver_id)?.name,
    value: sum(rr, r => r.position) / rr.length,
    detail: `${rr[0].circuit_id.replaceAll('-', ' ')} · ${rr.length} classifications`,
    source: source(rr)
  })), true);
  add('circuit_wins', 'Most wins at one circuit', 'Racecraft', 'Wins', 'Circuit identity persists across layout changes.', [...circuits.values()].map(rr => ({
    name: people.get(rr[0].driver_id)?.name,
    value: rr.filter(r => r.position === 1).length,
    detail: rr[0].circuit_id.replaceAll('-', ' '),
    source: source(rr)
  })).filter(r => r.value > 0));
  const teamEvents = new Map();
  for (const r of raceRows) {
    const key = `${r.constructor_id}/${r.race_id}`;
    if (!teamEvents.has(key)) teamEvents.set(key, []);
    teamEvents.get(key).push(r);
  }
  const teams = [...teamMap.entries()];
  for (const [id, title, fn, note] of [['team_one_twos', 'Constructor one-two finishes', rr => rr.some(r => r.position === 1) && rr.some(r => r.position === 2), 'A constructor occupying first and second in the same Grand Prix.'], ['team_double_podiums', 'Constructor double-podium races', rr => rr.filter(r => r.position > 0 && r.position <= 3).length >= 2, 'At least two podium classifications for a constructor in the same Grand Prix.'], ['team_double_points', 'Constructor multiple-points finishes', rr => rr.filter(r => r.points > 0).length >= 2, 'At least two drivers scoring Grand Prix points for the same constructor.']]) add(id, title, 'Constructors', 'Races', note, teams.map(([id, t]) => {
    const rr = [...teamEvents.values()].filter(rr => rr[0].constructor_id === id && fn(rr));
    return {
      name: t.name,
      value: rr.length,
      source: rr.some(rr => rr.some(r => r.simulation)) ? 'combined' : 'real'
    };
  }).filter(r => r.value > 0));
  add('team_points', 'Constructor points awarded', 'Constructors', 'Points', 'Sum of points credited to constructors by F1DB plus simulated points; era rules differ.', teams.map(([, t]) => {
    const real = t.base.total_points ?? 0,
      simulated = sum(t.sim, r => r.points);
    return {
      name: t.name,
      value: real + simulated,
      real,
      simulated,
      source: simulated ? 'combined' : 'real'
    };
  }).filter(r => r.value > 0));
  add('team_retirements', 'Constructor retirements', 'Constructors', 'Retirements', 'Grand Prix car retirements, including classified retirements; DNS and DSQ excluded.', teams.map(([id, t]) => {
    const rr = raceRows.filter(r => r.constructor_id === id && retired(r));
    return {
      name: t.name,
      value: rr.length,
      source: source(rr)
    };
  }).filter(r => r.value > 0));
  add('team_average_finish', 'Constructor average classified finish', 'Constructors', 'Position', 'Minimum 50 classified car-results; unclassified retirements excluded.', teams.map(([id, t]) => {
    const rr = raceRows.filter(r => r.constructor_id === id && classified(r));
    return {
      name: t.name,
      value: rr.length >= 50 ? sum(rr, r => r.position) / rr.length : NaN,
      detail: `${rr.length} classifications`,
      source: source(rr)
    };
  }), true);
  add('team_win_rate', 'Constructor win rate', 'Constructors', '%', 'Wins divided by Grands Prix entered, not car entries. Minimum 50 races.', teams.map(([id, t]) => {
    const rr = raceRows.filter(r => r.constructor_id === id),
      n = new Set(rr.map(r => r.race_id)).size,
      w = new Set(rr.filter(r => r.position === 1).map(r => r.race_id)).size;
    return {
      name: t.name,
      value: n >= 50 ? w * 100 / n : NaN,
      detail: `${w} wins / ${n} races`,
      source: source(rr)
    };
  }));
  add('career_seasons', 'Most seasons with a GP start', 'Career', 'Seasons', 'Seasons with at least one actual Grand Prix start.', pp.map(p => ({
    name: p.name,
    value: new Set(p.rows.filter(r => r.type === 'race' && !['DNS', 'DNQ', 'DNPQ', 'EX'].includes(r.status)).map(r => r.year)).size,
    source: source(p.rows)
  })).filter(r => r.value > 0));
  add('winning_seasons', 'Most seasons with a GP win', 'Career', 'Seasons', 'Distinct seasons with at least one Grand Prix victory.', pp.map(p => ({
    name: p.name,
    value: new Set(p.rows.filter(r => r.type === 'race' && r.position === 1).map(r => r.year)).size,
    source: source(p.rows)
  })).filter(r => r.value > 0));
  add('podium_seasons', 'Most seasons with a podium', 'Career', 'Seasons', 'Distinct seasons with at least one Grand Prix podium.', pp.map(p => ({
    name: p.name,
    value: new Set(p.rows.filter(r => r.type === 'race' && r.position > 0 && r.position <= 3).map(r => r.year)).size,
    source: source(p.rows)
  })).filter(r => r.value > 0));
}
