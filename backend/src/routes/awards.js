import { Router } from 'express';
export function computeSeasonAwards(db, year) {
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const season = get('SELECT id FROM seasons WHERE year = ?', year);
  if (!season) throw new Error(`Season ${year} not found`);
  const seasonId = Number(season.id);
  const drivers = all(`
    SELECT d.id, d.name, t.id AS team_id, t.name AS team,
      COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')), 0) AS points,
      COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race') AS wins,
      COUNT(*) FILTER (WHERE sr.finishing_position <= 3 AND sr.finishing_position IS NOT NULL AND sr.session_type='race') AS podiums,
      COUNT(*) FILTER (WHERE sr.qualifying_position = 1 AND sr.session_type='race') AS poles,
      COUNT(*) FILTER (WHERE sr.session_type='race') AS entries,
      COUNT(*) FILTER (WHERE sr.dnf = 1 AND sr.session_type='race') AS dnfs,
      COUNT(*) FILTER (WHERE sr.dnf = 1 AND sr.session_type='race'
                         AND (sr.dnf_reason LIKE '%rash%' OR sr.dnf_reason LIKE '%ollision%' OR sr.dnf_reason LIKE '%ccident%')) AS crash_dnfs,
      COUNT(*) FILTER (WHERE sr.dnf = 1 AND sr.session_type='race'
                         AND NOT (sr.dnf_reason LIKE '%rash%' OR sr.dnf_reason LIKE '%ollision%' OR sr.dnf_reason LIKE '%ccident%')) AS mech_dnfs,
      AVG(sr.grid_position)      FILTER (WHERE sr.session_type='race') AS avg_grid,
      AVG(sr.finishing_position) FILTER (WHERE sr.session_type='race' AND sr.classified=1) AS avg_finish,
      SUM(sr.grid_position - sr.finishing_position)
        FILTER (WHERE sr.session_type='race' AND sr.classified=1
                  AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL) AS gained,
      MAX(sr.grid_position - sr.finishing_position)
        FILTER (WHERE sr.session_type='race' AND sr.classified=1
                  AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL) AS best_single_gain
    FROM driver_team_history dth
    JOIN drivers d ON d.id = dth.driver_id
    JOIN teams t ON t.id = dth.team_id
    LEFT JOIN session_results sr ON sr.driver_id = d.id
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
    WHERE dth.season = ?
    GROUP BY d.id ORDER BY points DESC, wins DESC
  `, seasonId, year);
  if (!drivers.length || !Number(drivers[0].points)) {
    throw new Error(`Season ${year} has no results to score`);
  }
  const withEntries = drivers.filter(d => Number(d.entries) >= Math.max(3, Number(drivers[0].entries) * 0.5));
  const teams = all(`
    SELECT t.id, t.name, COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')), 0) AS points,
      COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race') AS wins
    FROM driver_team_history dth
    JOIN teams t ON t.id = dth.team_id
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
    WHERE dth.season = ?
    GROUP BY t.id ORDER BY points DESC
  `, seasonId, year);
  const teamPos = Object.fromEntries(teams.map((t, i) => [Number(t.id), i + 1]));
  const prevStandings = all(`
    SELECT sr.driver_id, SUM(sr.points) pts
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    WHERE s.year = ? AND sr.session_type IN ('race','sprint')
    GROUP BY sr.driver_id ORDER BY pts DESC
  `, year - 1);
  const prevPos = {};
  prevStandings.forEach((r, i) => {
    prevPos[Number(r.driver_id)] = i + 1;
  });
  const rookies = drivers.filter(d => !get('SELECT 1 FROM driver_team_history WHERE driver_id = ? AND season < ?', d.id, year) && !(Number(get('SELECT race_starts FROM career_stats_historical WHERE driver_id = ?', d.id)?.race_starts ?? 0) > 0));
  const popularity = {};
  for (const r of all('SELECT driver_id, fan_popularity FROM driver_profiles')) {
    popularity[Number(r.driver_id)] = Number(r.fan_popularity);
  }
  const comebackCounts = Object.fromEntries(all(`
    SELECT driver_id, COUNT(*) n FROM race_highlights
    WHERE category = 'comeback' AND driver_id IS NOT NULL
      AND race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
    GROUP BY driver_id
  `, seasonId).map(r => [Number(r.driver_id), Number(r.n)]));
  const awards = [];
  const push = (key, name, category, entity, explanation, stats) => {
    if (!entity) return;
    awards.push({
      key,
      name,
      category,
      driver_id: entity.driver_id ?? null,
      team_id: entity.team_id ?? null,
      winner_name: entity.winner_name,
      explanation,
      stats
    });
  };
  const D = d => d ? {
    driver_id: Number(d.id),
    winner_name: d.name
  } : null;
  const champ = drivers[0];
  push('driver_of_year', 'Driver of the Year', 'official', D(champ), `${champ.name} topped the championship with ${champ.points} points and ${champ.wins} wins.`, {
    points: champ.points,
    wins: champ.wins,
    podiums: champ.podiums
  });
  const topTeam = teams[0];
  push('team_of_year', 'Team of the Year', 'official', topTeam ? {
    team_id: Number(topTeam.id),
    winner_name: topTeam.name
  } : null, `${topTeam?.name} led the constructors' standings with ${topTeam?.points} points.`, {
    points: topTeam?.points,
    wins: topTeam?.wins
  });
  const rookie = rookies[0];
  push('rookie_of_year', 'Rookie of the Year', 'official', D(rookie), rookie ? `${rookie.name} scored ${rookie.points} points in their debut Grid26 season.` : null, rookie ? {
    points: rookie.points,
    wins: rookie.wins
  } : null);
  const improved = drivers.filter(d => prevPos[Number(d.id)] != null).map((d, i) => ({
    ...d,
    delta: prevPos[Number(d.id)] - (drivers.findIndex(x => x.id === d.id) + 1)
  })).sort((a, b) => b.delta - a.delta)[0];
  if (improved && improved.delta >= 2) {
    push('most_improved', 'Most Improved', 'official', D(improved), `${improved.name} climbed from P${prevPos[Number(improved.id)]} in ${year - 1} to P${drivers.findIndex(x => x.id === improved.id) + 1}.`, {
      previous_position: prevPos[Number(improved.id)],
      new_position: drivers.findIndex(x => x.id === improved.id) + 1
    });
  }
  const bestQualifier = [...withEntries].filter(d => d.avg_grid != null).sort((a, b) => a.avg_grid - b.avg_grid)[0];
  push('best_qualifier', 'Best Qualifier', 'official', D(bestQualifier), `${bestQualifier?.name} averaged P${Number(bestQualifier?.avg_grid).toFixed(1)} on the grid with ${bestQualifier?.poles} poles.`, {
    avg_grid: Number(bestQualifier?.avg_grid).toFixed(2),
    poles: bestQualifier?.poles
  });
  const bestRacer = [...withEntries].sort((a, b) => Number(b.gained ?? -99) - Number(a.gained ?? -99))[0];
  push('best_racer', 'Best Racer', 'official', D(bestRacer), `${bestRacer?.name} gained ${bestRacer?.gained} positions across the season — the field's best on Sundays.`, {
    positions_gained: bestRacer?.gained
  });
  const unlucky = [...withEntries].sort((a, b) => Number(b.mech_dnfs) - Number(a.mech_dnfs))[0];
  if (unlucky && Number(unlucky.mech_dnfs) >= 2) {
    push('most_unlucky', 'Most Unlucky Driver', 'fun', D(unlucky), `${unlucky.name} suffered ${unlucky.mech_dnfs} mechanical retirements — none of them their fault.`, {
      mechanical_dnfs: unlucky.mech_dnfs,
      total_dnfs: unlucky.dnfs
    });
  }
  const satDelta = d => d.avg_finish != null && d.avg_grid != null ? Number(d.avg_finish) - Number(d.avg_grid) : null;
  const mrSaturday = [...withEntries].filter(d => satDelta(d) != null).sort((a, b) => satDelta(b) - satDelta(a))[0];
  if (mrSaturday && satDelta(mrSaturday) > 1) {
    push('mr_saturday', 'Mr Saturday', 'fun', D(mrSaturday), `${mrSaturday.name} qualified P${Number(mrSaturday.avg_grid).toFixed(1)} on average but finished P${Number(mrSaturday.avg_finish).toFixed(1)} — brilliant on Saturday, cursed on Sunday.`, {
      avg_grid: Number(mrSaturday.avg_grid).toFixed(2),
      avg_finish: Number(mrSaturday.avg_finish).toFixed(2)
    });
  }
  const sundaySpec = [...withEntries].filter(d => satDelta(d) != null).sort((a, b) => satDelta(a) - satDelta(b))[0];
  if (sundaySpec && satDelta(sundaySpec) < -1) {
    push('sunday_specialist', 'Sunday Specialist', 'fun', D(sundaySpec), `${sundaySpec.name} started P${Number(sundaySpec.avg_grid).toFixed(1)} on average and finished P${Number(sundaySpec.avg_finish).toFixed(1)} — race day is where they live.`, {
      avg_grid: Number(sundaySpec.avg_grid).toFixed(2),
      avg_finish: Number(sundaySpec.avg_finish).toFixed(2)
    });
  }
  const chaos = [...withEntries].sort((a, b) => Number(b.crash_dnfs) - Number(a.crash_dnfs))[0];
  if (chaos && Number(chaos.crash_dnfs) >= 2) {
    push('chaos_merchant', 'Chaos Merchant', 'fun', D(chaos), `${chaos.name} was involved in ${chaos.crash_dnfs} crash retirements. Never boring.`, {
      crash_dnfs: chaos.crash_dnfs
    });
  }
  const stratDisaster = [...withEntries].sort((a, b) => Number(a.gained ?? 0) - Number(b.gained ?? 0))[0];
  if (stratDisaster && Number(stratDisaster.gained) <= -8) {
    push('strategy_disaster', 'Strategy Disaster', 'fun', D(stratDisaster), `${stratDisaster.name} lost a net ${-stratDisaster.gained} positions over the season — somebody check the pit wall.`, {
      positions_lost: -stratDisaster.gained
    });
  }
  const runnerUp = drivers[1];
  push('almost_champion', 'Almost Champion', 'fun', D(runnerUp), `${runnerUp?.name} finished ${Number(champ.points) - Number(runnerUp?.points)} points short of the title. So close.`, {
    points: runnerUp?.points,
    gap_to_champion: Number(champ.points) - Number(runnerUp?.points)
  });
  const fanFav = [...withEntries].map(d => ({
    ...d,
    favScore: (popularity[Number(d.id)] ?? 50) + (comebackCounts[Number(d.id)] ?? 0) * 6 + Number(d.wins) * 3
  })).sort((a, b) => b.favScore - a.favScore)[0];
  push('fan_favorite', 'Fan Favorite', 'fun', D(fanFav), `${fanFav?.name} — ${comebackCounts[Number(fanFav?.id)] ?? 0} comeback drives and box-office racing all year.`, {
    comeback_drives: comebackCounts[Number(fanFav?.id)] ?? 0,
    popularity: popularity[Number(fanFav?.id)] ?? 50
  });
  const villain = [...withEntries].filter(d => drivers.findIndex(x => x.id === d.id) < 10).sort((a, b) => (popularity[Number(a.id)] ?? 50) - (popularity[Number(b.id)] ?? 50))[0];
  push('villain', 'Villain of the Season', 'fun', D(villain), `${villain?.name} — ruthlessly effective (P${drivers.findIndex(x => x.id === villain?.id) + 1} in the championship), never in it for the popularity contest.`, {
    championship_position: drivers.findIndex(x => x.id === villain?.id) + 1
  });
  const iron = [...withEntries].filter(d => Number(d.dnfs) === 0).sort((a, b) => Number(b.entries) - Number(a.entries))[0];
  if (iron) {
    push('iron_driver', 'Iron Driver', 'fun', D(iron), `${iron.name} finished every single race they started — ${iron.entries} of ${iron.entries}.`, {
      races: iron.entries,
      dnfs: 0
    });
  }
  const bestComeback = [...withEntries].sort((a, b) => Number(b.best_single_gain ?? 0) - Number(a.best_single_gain ?? 0))[0];
  if (bestComeback && Number(bestComeback.best_single_gain) >= 8) {
    push('best_comeback', 'Best Comeback', 'fun', D(bestComeback), `${bestComeback.name} gained ${bestComeback.best_single_gain} places in a single race — the drive of the season.`, {
      single_race_gain: bestComeback.best_single_gain
    });
  }
  const disappointment = drivers.filter(d => prevPos[Number(d.id)] != null && prevPos[Number(d.id)] <= 8).map(d => ({
    ...d,
    drop: drivers.findIndex(x => x.id === d.id) + 1 - prevPos[Number(d.id)]
  })).sort((a, b) => b.drop - a.drop)[0];
  if (disappointment && disappointment.drop >= 3) {
    push('biggest_disappointment', 'Biggest Disappointment', 'fun', D(disappointment), `${disappointment.name} fell from P${prevPos[Number(disappointment.id)]} to P${drivers.findIndex(x => x.id === disappointment.id) + 1} — a year to forget.`, {
      previous: prevPos[Number(disappointment.id)],
      current: drivers.findIndex(x => x.id === disappointment.id) + 1
    });
  }
  const perDriverRaces = {};
  for (const d of withEntries) {
    perDriverRaces[Number(d.id)] = all(`
      SELECT sr.finishing_position fp, sr.grid_position gp, sr.points, sr.dnf, sr.dnf_reason,
             rw.round_number, rw.weather, rw.safety_cars
      FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE sr.driver_id = ? AND sr.session_type = 'race' AND rw.season_id = ?
      ORDER BY rw.round_number
    `, Number(d.id), seasonId);
  }
  const totalRounds = Number(get('SELECT COUNT(*) n FROM race_weekends WHERE season_id = ?', seasonId)?.n ?? 24);
  const WETTISH = new Set(['wet', 'heavy_rain', 'light_rain', 'mixed', 'changing', 'extreme']);
  const stat = (id, fn) => fn(perDriverRaces[Number(id)] ?? []);
  const wet = withEntries.map(d => ({
    ...d,
    wetPts: stat(d.id, rs => rs.filter(r => WETTISH.has(r.weather)).reduce((a, r) => a + Number(r.points), 0))
  })).sort((a, b) => b.wetPts - a.wetPts)[0];
  if (wet && wet.wetPts > 0) {
    push('best_wet_driver', 'Best Wet Driver', 'official', D(wet), `${wet.name} scored ${wet.wetPts} points in rain-affected races — untouchable when the weather turned.`, {
      wet_points: wet.wetPts
    });
  }
  const overtaker = [...withEntries].sort((a, b) => Number(b.gained ?? -99) - Number(a.gained ?? -99))[0];
  if (overtaker && Number(overtaker.gained) > 0) {
    push('best_overtaker', 'Best Overtaker', 'official', D(overtaker), `${overtaker.name} made up ${overtaker.gained} positions on race days across the season.`, {
      total_positions_gained: overtaker.gained
    });
  }
  const consist = withEntries.map(d => {
    const fins = stat(d.id, rs => rs.filter(r => !r.dnf && r.fp != null).map(r => r.fp));
    if (fins.length < 5) return null;
    const mean = fins.reduce((a, b) => a + b, 0) / fins.length;
    return {
      ...d,
      sd: Math.sqrt(fins.reduce((a, b) => a + (b - mean) ** 2, 0) / fins.length)
    };
  }).filter(Boolean).sort((a, b) => a.sd - b.sd)[0];
  if (consist) {
    push('most_consistent', 'Most Consistent', 'official', D(consist), `${consist.name}'s finishing positions varied least of anyone (σ = ${consist.sd.toFixed(2)}).`, {
      finish_stddev: consist.sd.toFixed(2)
    });
  }
  const teamGain = {};
  for (const d of withEntries) teamGain[d.team_id] = (teamGain[d.team_id] ?? 0) + Number(d.gained ?? 0);
  const stratTeamId = Object.entries(teamGain).sort((a, b) => b[1] - a[1])[0];
  if (stratTeamId && stratTeamId[1] > 0) {
    const t = teams.find(x => Number(x.id) === Number(stratTeamId[0]));
    if (t) push('best_strategist', 'Best Strategist', 'official', {
      team_id: Number(t.id),
      winner_name: t.name
    }, `${t.name}'s pit wall converted grid slots into ${stratTeamId[1]} net gained positions across both cars.`, {
      team_positions_gained: stratTeamId[1]
    });
  }
  const professor = withEntries.map(d => ({
    ...d,
    age: d.name && get('SELECT date_of_birth dob FROM drivers WHERE id = ?', d.id)?.dob ? year - new Date(get('SELECT date_of_birth dob FROM drivers WHERE id = ?', d.id).dob).getFullYear() : null
  })).filter(d => d.age != null && d.age >= 30 && Number(d.crash_dnfs) === 0).sort((a, b) => Number(b.points) - Number(a.points))[0];
  if (professor) {
    push('professor', 'The Professor', 'performance', D(professor), `${professor.name}, ${professor.age}, scored ${professor.points} points without a single self-inflicted retirement. Experience is a weapon.`, {
      age: professor.age,
      points: professor.points,
      crash_dnfs: 0
    });
  }
  const clutch = withEntries.map(d => {
    const rs = perDriverRaces[Number(d.id)] ?? [];
    const cut = Math.ceil(totalRounds * 0.75);
    const late = rs.filter(r => r.round_number > cut);
    const early = rs.filter(r => r.round_number <= cut);
    if (late.length < 3 || !early.length) return null;
    const ppr = xs => xs.reduce((a, r) => a + Number(r.points), 0) / xs.length;
    return {
      ...d,
      delta: ppr(late) - ppr(early),
      latePpr: ppr(late)
    };
  }).filter(Boolean).sort((a, b) => b.delta - a.delta)[0];
  if (clutch && clutch.delta > 2) {
    push('clutch_award', 'Clutch Award', 'performance', D(clutch), `${clutch.name} raised their game when it counted — ${clutch.latePpr.toFixed(1)} points per race in the run-in, up ${clutch.delta.toFixed(1)} on their season norm.`, {
      late_season_ppr: clutch.latePpr.toFixed(1),
      improvement: clutch.delta.toFixed(1)
    });
  }
  const iceman = withEntries.filter(d => Number(d.crash_dnfs) === 0 && d.avg_finish != null && Number(d.id) !== Number(professor?.id)).sort((a, b) => Number(a.avg_finish) - Number(b.avg_finish))[0];
  if (iceman) {
    push('ice_man', 'Ice Man Award', 'performance', D(iceman), `${iceman.name} — average finish P${Number(iceman.avg_finish).toFixed(1)}, zero self-inflicted mistakes. Unshakeable.`, {
      avg_finish: Number(iceman.avg_finish).toFixed(2)
    });
  }
  const fighter = withEntries.map(d => {
    const bad = stat(d.id, rs => rs.filter(r => !r.dnf && r.gp >= 11 && r.fp != null));
    if (bad.length < 3) return null;
    const avgGain = bad.reduce((a, r) => a + (r.gp - r.fp), 0) / bad.length;
    return {
      ...d,
      avgGain,
      n: bad.length
    };
  }).filter(Boolean).sort((a, b) => b.avgGain - a.avgGain)[0];
  if (fighter && fighter.avgGain > 2) {
    push('fighter', 'Fighter Award', 'performance', D(fighter), `Start ${fighter.name} deep in the pack at your peril — averaged +${fighter.avgGain.toFixed(1)} places from P11 or worse (${fighter.n} such races).`, {
      avg_gain_from_back: fighter.avgGain.toFixed(1)
    });
  }
  const dominator = withEntries.map(d => ({
    ...d,
    poleWins: stat(d.id, rs => rs.filter(r => r.fp === 1 && r.gp === 1).length)
  })).sort((a, b) => b.poleWins - a.poleWins)[0];
  if (dominator && dominator.poleWins >= 2) {
    push('dominator', 'Dominator Award', 'performance', D(dominator), `${dominator.name} converted pole into victory ${dominator.poleWins} times — weekends owned from Saturday.`, {
      pole_to_win: dominator.poleWins
    });
  }
  const radioStar = withEntries.filter(d => drivers.findIndex(x => x.id === d.id) >= 5).sort((a, b) => (popularity[Number(b.id)] ?? 50) - (popularity[Number(a.id)] ?? 50))[0];
  if (radioStar) {
    push('radio_star', 'Radio Star', 'fun', D(radioStar), `${radioStar.name} — the season's best entertainment value, whatever the results said.`, {
      fan_popularity: popularity[Number(radioStar.id)] ?? 50
    });
  }
  const victim = withEntries.map(d => {
    const good = stat(d.id, rs => rs.filter(r => !r.dnf && r.gp != null && r.gp <= 10 && r.fp != null));
    if (good.length < 4) return null;
    return {
      ...d,
      lost: good.reduce((a, r) => a + Math.min(0, r.gp - r.fp), 0)
    };
  }).filter(Boolean).sort((a, b) => a.lost - b.lost)[0];
  if (victim && victim.lost <= -10) {
    push('strategy_victim', 'Strategy Victim', 'fun', D(victim), `${victim.name} lost ${-victim.lost} positions from top-10 grid slots. The pit wall owes an apology tour.`, {
      positions_lost_from_top10: -victim.lost
    });
  }
  const scVictim = withEntries.map(d => {
    const scr = stat(d.id, rs => rs.filter(r => !r.dnf && Number(r.safety_cars) > 0 && r.gp != null && r.fp != null));
    if (scr.length < 2) return null;
    return {
      ...d,
      scDelta: scr.reduce((a, r) => a + (r.gp - r.fp), 0) / scr.length,
      n: scr.length
    };
  }).filter(Boolean).sort((a, b) => a.scDelta - b.scDelta)[0];
  if (scVictim && scVictim.scDelta < -2) {
    push('safety_car_victim', 'Safety Car Victim', 'fun', D(scVictim), `Every time the safety car appeared, ${scVictim.name} suffered — averaging ${scVictim.scDelta.toFixed(1)} places across ${scVictim.n} interrupted races.`, {
      avg_delta_in_sc_races: scVictim.scDelta.toFixed(1)
    });
  }
  const curse = withEntries.map(d => ({
    ...d,
    cursed: stat(d.id, rs => rs.filter(r => r.dnf && r.gp != null && r.gp <= 10 && !/rash|ollision|ccident/i.test(r.dnf_reason ?? '')).length)
  })).sort((a, b) => b.cursed - a.cursed)[0];
  if (curse && curse.cursed >= 2) {
    push('mechanical_curse', 'Mechanical Curse', 'fun', D(curse), `${curse.cursed} times the car died under ${curse.name} while running from a points-paying grid slot.`, {
      points_position_breakdowns: curse.cursed
    });
  }
  const comebackKing = withEntries.map(d => ({
    ...d,
    cbs: stat(d.id, rs => rs.filter(r => !r.dnf && r.gp >= 10 && r.fp != null && r.fp <= 3).length)
  })).sort((a, b) => b.cbs - a.cbs)[0];
  if (comebackKing && comebackKing.cbs >= 2) {
    push('comeback_king', 'Comeback King', 'fun', D(comebackKing), `${comebackKing.cbs} podiums from P10 or worse on the grid — ${comebackKing.name} does it the hard way.`, {
      podiums_from_p10_plus: comebackKing.cbs
    });
  }
  const fade = withEntries.map(d => {
    const rs = perDriverRaces[Number(d.id)] ?? [];
    const half = Math.ceil(totalRounds / 2);
    const h1 = rs.filter(r => r.round_number <= half).reduce((a, r) => a + Number(r.points), 0);
    const h2 = rs.filter(r => r.round_number > half).reduce((a, r) => a + Number(r.points), 0);
    return {
      ...d,
      h1,
      h2,
      drop: h1 - h2
    };
  }).filter(d => d.h1 >= 40).sort((a, b) => b.drop - a.drop)[0];
  if (fade && fade.drop >= 30) {
    push('disappearing_act', 'Disappearing Act', 'fun', D(fade), `${fade.name} scored ${fade.h1} points before the summer and only ${fade.h2} after it. Missing persons report filed.`, {
      first_half: fade.h1,
      second_half: fade.h2
    });
  }
  const oneLap = withEntries.filter(d => Number(d.poles) >= 2 && Number(d.wins) === 0).sort((a, b) => Number(b.poles) - Number(a.poles))[0];
  if (oneLap) {
    push('one_lap_wonder', 'One Lap Wonder', 'fun', D(oneLap), `${oneLap.poles} pole positions, zero wins. ${oneLap.name} owns Saturday and rents Sunday.`, {
      poles: oneLap.poles,
      wins: 0
    });
  }
  const merchant = withEntries.filter(d => drivers.findIndex(x => x.id === d.id) >= Math.floor(drivers.length / 2) && d.avg_grid != null).sort((a, b) => Number(a.avg_grid) - Number(b.avg_grid))[0];
  if (merchant && Number(merchant.avg_grid) <= 12) {
    push('qualifying_merchant', 'Qualifying Merchant', 'fun', D(merchant), `${merchant.name} qualified P${Number(merchant.avg_grid).toFixed(1)} on average and still finished P${drivers.findIndex(x => x.id === merchant.id) + 1} in the standings. Saturdays sold separately.`, {
      avg_grid: Number(merchant.avg_grid).toFixed(1)
    });
  }
  {
    const half = Math.ceil(totalRounds / 2);
    const midLeader = get(`
      SELECT sr.driver_id, SUM(sr.points) pts FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE rw.season_id = ? AND rw.round_number <= ? AND sr.session_type IN ('race','sprint')
      GROUP BY sr.driver_id ORDER BY pts DESC LIMIT 1`, seasonId, half);
    if (midLeader && Number(midLeader.driver_id) !== Number(champ.id)) {
      const bottler = drivers.find(d => Number(d.id) === Number(midLeader.driver_id));
      if (bottler) {
        push('championship_bottler', 'Championship Bottler', 'fun', D(bottler), `${bottler.name} led the championship at half distance (${midLeader.pts} pts) and finished P${drivers.findIndex(x => x.id === bottler.id) + 1}. It was in their hands.`, {
          mid_season_points: midLeader.pts,
          final_position: drivers.findIndex(x => x.id === bottler.id) + 1
        });
      }
    }
  }
  const bottomTeams = new Set(teams.slice(-3).map(t => Number(t.id)));
  const cult = withEntries.filter(d => bottomTeams.has(Number(d.team_id))).sort((a, b) => Number(b.points) - Number(a.points))[0];
  if (cult && Number(cult.points) > 0) {
    push('cult_hero', 'Cult Hero', 'fun', D(cult), `${cult.points} points dragged out of the P${teamPos[Number(cult.team_id)]} constructor. ${cult.name}'s fans know exactly what they're watching.`, {
      points: cult.points,
      constructor_position: teamPos[Number(cult.team_id)]
    });
  }
  const meme = withEntries.map(d => ({
    ...d,
    lasts: stat(d.id, rs => {
      let n = 0;
      for (const r of rs) if (!r.dnf && r.fp != null && r.fp >= 19) n++;
      return n;
    })
  })).sort((a, b) => b.lasts - a.lasts)[0];
  if (meme && meme.lasts >= 4) {
    push('meme_legend', 'Meme Legend', 'fun', D(meme), `${meme.lasts} finishes in the P19+ zone. The internet thanks ${meme.name} for their service.`, {
      backmarker_finishes: meme.lasts
    });
  }
  const heartbreak = withEntries.map(d => ({
    ...d,
    hb: stat(d.id, rs => rs.filter(r => r.dnf && r.gp != null && r.gp <= 5).length)
  })).sort((a, b) => b.hb - a.hb)[0];
  if (heartbreak && heartbreak.hb >= 2) {
    push('heartbreak_award', 'Heartbreak Award', 'fun', D(heartbreak), `${heartbreak.hb} retirements from top-5 grid slots — nobody lost more guaranteed silverware than ${heartbreak.name}.`, {
      front_running_dnfs: heartbreak.hb
    });
  }
  const overUnder = withEntries.map(d => {
    const champIdx = drivers.findIndex(x => x.id === d.id) + 1;
    const carPos = teamPos[Number(d.team_id)] ?? 6;
    return {
      ...d,
      champIdx,
      carPos,
      overDelta: carPos * 2 - 0.5 - champIdx
    };
  });
  const over = [...overUnder].sort((a, b) => b.overDelta - a.overDelta)[0];
  push('overachiever', 'Overachiever', 'fun', D(over), `${over?.name} finished P${over?.champIdx} in a car that ranked P${over?.carPos} among constructors — punching far above the machinery.`, {
    championship_position: over?.champIdx,
    constructor_position: over?.carPos
  });
  const under = [...overUnder].sort((a, b) => a.overDelta - b.overDelta)[0];
  push('underachiever', 'Underachiever', 'fun', D(under), `${under?.name} finished P${under?.champIdx} in the P${under?.carPos} constructor — the car deserved more.`, {
    championship_position: under?.champIdx,
    constructor_position: under?.carPos
  });
  const ins = db.prepare(`
    INSERT INTO season_awards (season, award_key, award_name, category, driver_id, team_id, winner_name, explanation, stats_json)
    VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(season, award_key) DO UPDATE SET
      award_name = excluded.award_name, category = excluded.category,
      driver_id = excluded.driver_id, team_id = excluded.team_id,
      winner_name = excluded.winner_name, explanation = excluded.explanation,
      stats_json = excluded.stats_json
  `);
  db.exec('BEGIN');
  try {
    for (const a of awards) {
      ins.run(year, a.key, a.name, a.category, a.driver_id, a.team_id, a.winner_name, a.explanation, a.stats ? JSON.stringify(a.stats) : null);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return awards;
}
export function awardsRouter(db) {
  const router = Router();
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  router.get('/api/awards', (_req, res) => {
    res.json(all(`
      SELECT sa.*, d.name AS driver_name, t.name AS team_name, t.color_primary AS team_color
      FROM season_awards sa
      LEFT JOIN drivers d ON d.id = sa.driver_id
      LEFT JOIN teams t ON t.id = sa.team_id
      ORDER BY sa.season DESC, sa.category, sa.award_key
    `));
  });
  router.get('/api/awards/:year', (req, res) => {
    const year = parseInt(req.params.year, 10);
    res.json(all(`
      SELECT sa.*, d.name AS driver_name, t.name AS team_name, t.color_primary AS team_color
      FROM season_awards sa
      LEFT JOIN drivers d ON d.id = sa.driver_id
      LEFT JOIN teams t ON t.id = sa.team_id
      WHERE sa.season = ?
      ORDER BY sa.category, sa.award_key
    `, year));
  });
  router.post('/api/awards/:year/compute', (req, res) => {
    const year = parseInt(req.params.year, 10);
    try {
      const awards = computeSeasonAwards(db, year);
      res.json({
        ok: true,
        season: year,
        computed: awards.length
      });
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  return router;
}
