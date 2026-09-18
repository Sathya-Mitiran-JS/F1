export const HISTORICAL_LEGENDS = [{
  name: 'Michael Schumacher',
  championships: 7,
  wins: 91,
  podiums: 155,
  poles: 68,
  starts: 306,
  fastest_laps: 77,
  era: '1991–2012',
  note: 'Seven titles, five consecutive with Ferrari — the benchmark of ruthless completeness.'
}, {
  name: 'Ayrton Senna',
  championships: 3,
  wins: 41,
  podiums: 80,
  poles: 65,
  starts: 161,
  fastest_laps: 19,
  era: '1984–1994',
  note: 'The qualifying god. 65 poles in 161 races and the most mythologised talent in history.'
}, {
  name: 'Alain Prost',
  championships: 4,
  wins: 51,
  podiums: 106,
  poles: 33,
  starts: 199,
  fastest_laps: 41,
  era: '1980–1993',
  note: 'The Professor — four titles won on precision, tyre care and racecraft.'
}, {
  name: 'Juan Manuel Fangio',
  championships: 5,
  wins: 24,
  podiums: 35,
  poles: 29,
  starts: 51,
  fastest_laps: 23,
  era: '1950–1958',
  note: 'Five titles with four different constructors. A 47% win rate that will never be touched.'
}, {
  name: 'Jim Clark',
  championships: 2,
  wins: 25,
  podiums: 32,
  poles: 33,
  starts: 72,
  fastest_laps: 28,
  era: '1960–1968',
  note: 'The purest natural talent of the 1960s — dominant whenever the car survived.'
}, {
  name: 'Niki Lauda',
  championships: 3,
  wins: 25,
  podiums: 54,
  poles: 24,
  starts: 171,
  fastest_laps: 24,
  era: '1971–1985',
  note: 'Three titles and the greatest comeback in the history of sport.'
}, {
  name: 'Jackie Stewart',
  championships: 3,
  wins: 27,
  podiums: 43,
  poles: 17,
  starts: 99,
  fastest_laps: 15,
  era: '1965–1973',
  note: 'Three titles in nine seasons and the sport\'s safety revolution.'
}, {
  name: 'Sebastian Vettel',
  championships: 4,
  wins: 53,
  podiums: 122,
  poles: 57,
  starts: 299,
  fastest_laps: 38,
  era: '2007–2022',
  note: 'Four consecutive titles and nine wins in a row in 2013.'
}, {
  name: 'Nelson Piquet',
  championships: 3,
  wins: 23,
  podiums: 60,
  poles: 24,
  starts: 204,
  fastest_laps: 23,
  era: '1978–1991',
  note: 'Three titles built on intelligence and mechanical feel.'
}, {
  name: 'Nigel Mansell',
  championships: 1,
  wins: 31,
  podiums: 59,
  poles: 32,
  starts: 187,
  fastest_laps: 30,
  era: '1980–1995',
  note: 'Il Leone — 1992 champion in the most dominant car-season of its era.'
}];
const ERA_FACTOR = era => {
  if (!era) return 1.0;
  const start = parseInt(era, 10);
  if (start < 1970) return 1.35;
  if (start < 1990) return 1.2;
  if (start < 2010) return 1.1;
  return 1.0;
};
export function ensureLegendsSeeded(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS historical_legends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      championships INTEGER, wins INTEGER, podiums INTEGER, poles INTEGER,
      starts INTEGER, fastest_laps INTEGER, era TEXT, note TEXT
    )
  `);
  const ins = db.prepare(`
    INSERT OR IGNORE INTO historical_legends (name, championships, wins, podiums, poles, starts, fastest_laps, era, note)
    VALUES (?,?,?,?,?,?,?,?,?)
  `);
  for (const l of HISTORICAL_LEGENDS) {
    ins.run(l.name, l.championships, l.wins, l.podiums, l.poles, l.starts, l.fastest_laps, l.era, l.note);
  }
}
export function computeGoatIndex(db) {
  const entries = [];
  const gridDrivers = db.prepare(`
    SELECT d.id, d.name, d.is_fictional, csp.world_championships wc, csp.total_wins wins,
           csp.total_podiums podiums, csp.total_poles poles, csp.total_race_starts starts,
           csp.total_fastest_laps fl, csp.total_points pts
    FROM drivers d JOIN career_stats_precomputed csp ON csp.driver_id = d.id
    WHERE csp.total_race_starts >= 20
  `).all();
  const h2h = {};
  const h2hRows = db.prepare(`
    SELECT sr.driver_id did, dth.team_id tid, s.year, rw.id wid, sr.finishing_position fp, sr.classified c
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = s.year
    WHERE sr.session_type = 'race'
  `).all();
  const byCell = {};
  for (const r of h2hRows) (byCell[`${r.wid}:${r.tid}`] ??= []).push(r);
  for (const cell of Object.values(byCell)) {
    if (cell.length !== 2) continue;
    const [a, b] = cell;
    const fa = a.c ? a.fp : null,
      fb = b.c ? b.fp : null;
    const winA = fa != null && (fb == null || fa < fb);
    const winB = fb != null && (fa == null || fb < fa);
    h2h[a.did] ??= {
      w: 0,
      n: 0
    };
    h2h[b.did] ??= {
      w: 0,
      n: 0
    };
    if (winA || winB) {
      h2h[a.did].n++;
      h2h[b.did].n++;
      if (winA) h2h[a.did].w++;
      if (winB) h2h[b.did].w++;
    }
  }
  for (const d of gridDrivers) {
    const starts = Number(d.starts),
      wins = Number(d.wins);
    const winPct = starts ? wins / starts : 0;
    const podPct = starts ? Number(d.podiums) / starts : 0;
    const tm = h2h[d.id];
    const tmDominance = tm && tm.n >= 10 ? tm.w / tm.n : 0.5;
    entries.push(buildGoatEntry({
      name: d.name,
      driver_id: Number(d.id),
      era: null,
      is_active: true,
      championships: Number(d.wc),
      wins,
      podiums: Number(d.podiums),
      poles: Number(d.poles),
      starts,
      winPct,
      podPct,
      tmDominance,
      eraFactor: 1.0
    }));
  }
  for (const l of db.prepare('SELECT * FROM historical_legends').all()) {
    const starts = Number(l.starts),
      wins = Number(l.wins);
    entries.push(buildGoatEntry({
      name: l.name,
      driver_id: null,
      era: l.era,
      is_active: false,
      note: l.note,
      championships: Number(l.championships),
      wins,
      podiums: Number(l.podiums),
      poles: Number(l.poles),
      starts,
      winPct: starts ? wins / starts : 0,
      podPct: starts ? Number(l.podiums) / starts : 0,
      tmDominance: 0.5,
      eraFactor: ERA_FACTOR(l.era)
    }));
  }
  return entries.sort((a, b) => b.goat_score - a.goat_score).map((e, i) => ({
    rank: i + 1,
    ...e
  }));
}
function buildGoatEntry(x) {
  const components = {
    championships: Math.round(x.championships * 120 * x.eraFactor),
    wins: Math.round(x.wins * 4 * x.eraFactor),
    win_percentage: Math.round(x.winPct * 220),
    podium_percentage: Math.round(x.podPct * 90),
    poles: Math.round(x.poles * 1.6 * x.eraFactor),
    longevity: Math.round(Math.sqrt(Math.max(x.starts, 1)) * 6),
    teammate_dominance: Math.round((x.tmDominance - 0.5) * 120)
  };
  const goat_score = Object.values(components).reduce((a, b) => a + b, 0);
  const explain = [];
  if (x.championships) explain.push(`${x.championships} title${x.championships > 1 ? 's' : ''} (${components.championships} pts${x.eraFactor > 1 ? `, ×${x.eraFactor} era factor` : ''})`);
  if (x.wins) explain.push(`${x.wins} wins at ${(x.winPct * 100).toFixed(1)}% (${components.wins + components.win_percentage} pts)`);
  if (components.teammate_dominance > 5) explain.push(`beat teammates ${(x.tmDominance * 100).toFixed(0)}% of the time (+${components.teammate_dominance})`);
  if (components.teammate_dominance < -5) explain.push(`lost the garage battle overall (${components.teammate_dominance})`);
  explain.push(`${x.starts} starts (+${components.longevity} longevity)`);
  return {
    name: x.name,
    driver_id: x.driver_id,
    era: x.era ?? 'Active — Grid26 era',
    is_active: x.is_active,
    note: x.note ?? null,
    championships: x.championships,
    wins: x.wins,
    podiums: x.podiums,
    poles: x.poles,
    starts: x.starts,
    win_pct: Math.round(x.winPct * 1000) / 10,
    goat_score,
    components,
    explanation: explain.join(' · ')
  };
}
export function computeLegacy(db, driverId) {
  const csp = db.prepare('SELECT * FROM career_stats_precomputed WHERE driver_id = ?').get(driverId);
  if (!csp) return null;
  const iconic = Number(db.prepare('SELECT COUNT(*) n FROM race_highlights WHERE driver_id = ? AND importance >= 4').get(driverId)?.n ?? 0);
  const rivalries = Number(db.prepare(`SELECT COUNT(*) n FROM driver_relationships WHERE (driver_a_id = ? OR driver_b_id = ?) AND rel_type IN ('rivalry','conflict')`).get(driverId, driverId)?.n ?? 0);
  const pop = Number(db.prepare('SELECT fan_popularity FROM driver_profiles WHERE driver_id = ?').get(driverId)?.fan_popularity ?? 50);
  const goldAchievements = Number(db.prepare(`SELECT COUNT(*) n FROM achievements WHERE driver_id = ? AND tier IN ('gold','legendary')`).get(driverId)?.n ?? 0);
  const awards = Number(db.prepare('SELECT COUNT(*) n FROM season_awards WHERE driver_id = ?').get(driverId)?.n ?? 0);
  const score = Math.round(Number(csp.world_championships) * 40 + Number(csp.total_wins) * 2.5 + Number(csp.total_podiums) * 0.6 + iconic * 2 + rivalries * 4 + pop * 0.3 + goldAchievements * 6 + awards * 1.5);
  return {
    legacy_score: score,
    breakdown: {
      championships: Number(csp.world_championships),
      wins: Number(csp.total_wins),
      iconic_moments: iconic,
      rivalries,
      fan_popularity: pop,
      major_achievements: goldAchievements,
      awards_won: awards
    }
  };
}
export const HOF_CRITERIA = [{
  key: 'legend',
  label: '4+ World Championships',
  test: s => s.championships >= 4
}, {
  key: 'elite',
  label: '2+ World Championships, 100+ podiums, 25+ wins',
  test: s => s.championships >= 2 && s.podiums >= 100 && s.wins >= 25
}];
export function hofStats(db, driverId) {
  const csp = db.prepare('SELECT world_championships wc, total_wins w, total_podiums p, total_race_starts st FROM career_stats_precomputed WHERE driver_id = ?').get(driverId) ?? {};
  const legacy = computeLegacy(db, driverId);
  return {
    championships: Number(csp.wc ?? 0),
    wins: Number(csp.w ?? 0),
    podiums: Number(csp.p ?? 0),
    starts: Number(csp.st ?? 0),
    legacy: legacy?.legacy_score ?? 0
  };
}
export function hofEligibility(db, driverId) {
  const s = hofStats(db, driverId);
  const met = HOF_CRITERIA.filter(c => c.test(s));
  return {
    eligible: met.length > 0,
    met: met.map(c => c.label),
    stats: s
  };
}
export function reconcileHallOfFame(db, season) {
  const removed = [];
  for (const h of db.prepare('SELECT driver_id FROM hall_of_fame').all()) {
    if (!hofEligibility(db, Number(h.driver_id)).eligible) {
      const name = db.prepare('SELECT name FROM drivers WHERE id = ?').get(Number(h.driver_id))?.name;
      db.prepare('DELETE FROM hall_of_fame WHERE driver_id = ?').run(Number(h.driver_id));
      removed.push(name);
    }
  }
  const inducted = autoInductHallOfFame(db, season);
  return {
    inducted,
    removed
  };
}
export function autoInductHallOfFame(db, season) {
  const drivers = db.prepare(`
    SELECT d.id, d.name FROM drivers d
    JOIN career_stats_precomputed csp ON csp.driver_id = d.id
    WHERE d.id NOT IN (SELECT driver_id FROM hall_of_fame)
  `).all();
  const ins = db.prepare('INSERT OR IGNORE INTO hall_of_fame (driver_id, inducted_season, citation) VALUES (?,?,?)');
  const inducted = [];
  for (const d of drivers) {
    const e = hofEligibility(db, Number(d.id));
    if (!e.eligible) continue;
    const s = e.stats;
    const citation = `Inducted for ${e.met[0].toLowerCase()} — ${s.championships} title${s.championships === 1 ? '' : 's'}, ${s.wins} wins, Legacy Score ${s.legacy}.`;
    if (ins.run(Number(d.id), season ?? null, citation).changes) inducted.push(d.name);
  }
  return inducted;
}
export function driverArchetype(db, driverId) {
  const a = db.prepare('SELECT * FROM driver_attributes WHERE driver_id = ?').get(driverId);
  const csp = db.prepare('SELECT world_championships wc, total_wins w FROM career_stats_precomputed WHERE driver_id = ?').get(driverId);
  if (!a) return null;
  const n = k => Number(a[k]);
  const comebackWins = Number(db.prepare(`
    SELECT COUNT(*) n FROM session_results WHERE driver_id = ? AND finishing_position = 1
      AND grid_position >= 10 AND session_type = 'race'`).get(driverId)?.n ?? 0);
  if (Number(csp?.wc) >= 2) return 'Champion';
  if (comebackWins >= 3) return 'Comeback Specialist';
  if (n('wet_weather') >= 90) return 'Rain Master';
  if (n('qualifying_pace') >= 92 && n('qualifying_pace') > n('race_pace')) return 'Qualifying Beast';
  if (n('tyre_management') >= 90) return 'Tyre Whisperer';
  if (n('aggression') >= 88) return 'Aggressor';
  if (Number(csp?.wc) >= 1) return 'Champion';
  if (n('consistency') >= 88) return 'Metronome';
  if (n('overtaking') >= 87) return 'Racer';
  return 'Dark Horse';
}
const ACHIEVEMENT_DEFS = [['first_win', 'Race Winner', 'bronze', s => s.wins >= 1, s => 'Won a grand prix'], ['wins_10', '10 Club', 'silver', s => s.wins >= 10, s => `${s.wins} career wins`], ['wins_25', 'Serial Winner', 'gold', s => s.wins >= 25, s => `${s.wins} career wins`], ['wins_50', 'All-Time Great', 'legendary', s => s.wins >= 50, s => `${s.wins} career wins`], ['poles_10', 'Front-Row Regular', 'silver', s => s.poles >= 10, s => `${s.poles} career poles`], ['poles_25', 'Saturday Royalty', 'gold', s => s.poles >= 25, s => `${s.poles} career poles`], ['champion', 'World Champion', 'gold', s => s.wc >= 1, s => `${s.wc} World Championship${s.wc > 1 ? 's' : ''}`], ['champion_multi', 'Multiple Champion', 'legendary', s => s.wc >= 2, s => `${s.wc} World Championships`], ['podiums_50', 'Podium Machine', 'gold', s => s.podiums >= 50, s => `${s.podiums} career podiums`], ['starts_100', 'Centurion', 'silver', s => s.starts >= 100, s => `${s.starts} race starts`], ['starts_300', 'Iron Man', 'legendary', s => s.starts >= 300, s => `${s.starts} race starts`]];
export function scanAchievements(db) {
  const drivers = db.prepare(`
    SELECT d.id, d.name, csp.world_championships wc, csp.total_wins wins, csp.total_podiums podiums,
           csp.total_poles poles, csp.total_race_starts starts
    FROM drivers d JOIN career_stats_precomputed csp ON csp.driver_id = d.id
  `).all();
  const ins = db.prepare(`
    INSERT OR IGNORE INTO achievements (driver_id, achievement_key, label, detail, tier) VALUES (?,?,?,?,?)
  `);
  let added = 0;
  for (const d of drivers) {
    const s = {
      wc: Number(d.wc),
      wins: Number(d.wins),
      podiums: Number(d.podiums),
      poles: Number(d.poles),
      starts: Number(d.starts)
    };
    for (const [key, label, tier, test, detail] of ACHIEVEMENT_DEFS) {
      if (test(s)) added += ins.run(Number(d.id), key, label, detail(s), tier).changes;
    }
    const wetWins = Number(db.prepare(`
      SELECT COUNT(*) n FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.driver_id = ? AND sr.finishing_position = 1 AND sr.session_type = 'race'
        AND rw.weather IN ('wet','heavy_rain','mixed','changing','extreme','light_rain')`).get(Number(d.id))?.n ?? 0);
    if (wetWins >= 3) added += ins.run(Number(d.id), 'rain_master', 'Rain Master', `${wetWins} wet-race victories`, 'gold').changes;
    const backWin = db.prepare(`
      SELECT MAX(grid_position) g FROM session_results
      WHERE driver_id = ? AND finishing_position = 1 AND session_type = 'race'`).get(Number(d.id));
    if (Number(backWin?.g) >= 15) added += ins.run(Number(d.id), 'comeback_win', 'The Impossible Win', `Won from P${backWin.g} on the grid`, 'legendary').changes;
    const slams = Number(db.prepare(`
      SELECT COUNT(*) n FROM session_results WHERE driver_id = ? AND grand_slam = 1`).get(Number(d.id))?.n ?? 0);
    if (slams >= 1) added += ins.run(Number(d.id), 'grand_slam', 'Grand Slam', `${slams} career grand slam${slams > 1 ? 's' : ''}`, 'gold').changes;
  }
  return added;
}
export function eraComparison(db) {
  const eras = [{
    key: 'pioneers',
    label: 'Pioneer & Classic Era (1950–1979)',
    filter: l => parseInt(l.era) < 1980
  }, {
    key: 'golden',
    label: 'Golden Era (1980–1999)',
    filter: l => parseInt(l.era) >= 1980 && parseInt(l.era) < 2000
  }, {
    key: 'modern',
    label: 'Modern Era (2000–2025)',
    filter: l => parseInt(l.era) >= 2000
  }];
  const legends = db.prepare('SELECT * FROM historical_legends').all();
  const out = eras.map(e => ({
    era: e.label,
    drivers: legends.filter(e.filter).map(l => ({
      name: l.name,
      championships: l.championships,
      wins: l.wins,
      starts: l.starts,
      win_pct: l.starts ? Math.round(1000 * l.wins / l.starts) / 10 : 0,
      note: l.note
    })).sort((a, b) => b.championships - a.championships || b.wins - a.wins)
  }));
  const active = db.prepare(`
    SELECT d.id, d.name, csp.world_championships wc, csp.total_wins wins, csp.total_race_starts starts
    FROM drivers d JOIN career_stats_precomputed csp ON csp.driver_id = d.id
    WHERE csp.total_wins >= 1 ORDER BY csp.world_championships DESC, csp.total_wins DESC LIMIT 12
  `).all();
  out.push({
    era: 'Grid26 Era (2026– )',
    drivers: active.map(a => ({
      name: a.name,
      driver_id: Number(a.id),
      championships: Number(a.wc),
      wins: Number(a.wins),
      starts: Number(a.starts),
      win_pct: a.starts ? Math.round(1000 * a.wins / a.starts) / 10 : 0
    }))
  });
  return out;
}
