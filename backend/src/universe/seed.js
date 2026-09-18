const ATTRS = {
  'Lando Norris': [92, 91, 88, 84, 74, 86, 85, 80, 82, 87, 88, 82, 80, 85],
  'Oscar Piastri': [90, 90, 87, 80, 78, 90, 86, 84, 84, 85, 88, 88, 84, 86],
  'Charles Leclerc': [95, 89, 80, 82, 80, 78, 84, 82, 80, 86, 86, 78, 82, 74],
  'Lewis Hamilton': [90, 93, 92, 95, 76, 90, 90, 86, 88, 92, 96, 94, 93, 88],
  'Max Verstappen': [95, 96, 90, 96, 90, 92, 94, 88, 94, 95, 96, 95, 94, 84],
  'Isack Hadjar': [86, 85, 80, 78, 82, 79, 84, 80, 78, 82, 80, 78, 76, 78],
  'George Russell': [91, 88, 85, 82, 76, 87, 85, 84, 82, 83, 86, 84, 80, 86],
  'Kimi Antonelli': [88, 87, 78, 80, 80, 76, 88, 78, 76, 84, 80, 76, 78, 76],
  'Liam Lawson': [80, 80, 76, 74, 84, 74, 78, 78, 80, 79, 77, 74, 72, 76],
  'Arvid Lindblad': [82, 80, 74, 76, 82, 72, 80, 76, 74, 80, 76, 72, 74, 72],
  'Fernando Alonso': [84, 87, 90, 90, 84, 88, 92, 90, 92, 88, 95, 92, 90, 90],
  'Lance Stroll': [72, 76, 74, 80, 70, 72, 72, 82, 72, 72, 74, 68, 66, 78],
  'Pierre Gasly': [83, 82, 80, 80, 76, 80, 80, 80, 78, 80, 81, 78, 78, 80],
  'Franco Colapinto': [78, 78, 72, 72, 82, 70, 76, 76, 74, 78, 74, 72, 72, 70],
  'Carlos Sainz': [85, 86, 86, 82, 76, 86, 84, 82, 82, 83, 87, 84, 80, 86],
  'Alexander Albon': [82, 83, 82, 78, 74, 82, 82, 80, 82, 80, 82, 80, 76, 84],
  'Esteban Ocon': [80, 81, 80, 78, 80, 80, 78, 80, 84, 78, 79, 78, 76, 80],
  'Oliver Bearman': [81, 80, 74, 78, 80, 74, 80, 76, 74, 80, 76, 76, 76, 74],
  'Nico Hulkenberg': [84, 82, 82, 82, 74, 84, 82, 82, 80, 79, 84, 80, 74, 84],
  'Gabriel Bortoleto': [80, 79, 74, 74, 78, 74, 78, 76, 74, 78, 75, 72, 72, 74],
  'Sergio Perez': [76, 80, 86, 74, 72, 74, 74, 78, 82, 80, 80, 72, 74, 82],
  'Valtteri Bottas': [80, 79, 80, 76, 68, 80, 76, 80, 76, 74, 79, 74, 70, 84]
};
const ATTR_COLS = ['qualifying_pace', 'race_pace', 'tyre_management', 'wet_weather', 'aggression', 'consistency', 'adaptability', 'starts', 'defending', 'overtaking', 'racecraft', 'pressure_handling', 'clutch_factor', 'mechanical_sympathy'];
const TEAM_ATTRS = {
  'McLaren': [92, 92, 93, 86, 92, 90, 92, 93, 82],
  'Ferrari': [95, 90, 90, 78, 86, 88, 91, 90, 78],
  'Red Bull Racing': [93, 93, 92, 90, 94, 87, 90, 92, 76],
  'Mercedes': [94, 92, 89, 86, 90, 92, 93, 94, 74],
  'Racing Bulls': [72, 76, 75, 78, 82, 86, 89, 90, 72],
  'Aston Martin': [88, 84, 82, 74, 80, 86, 89, 90, 66],
  'Alpine': [74, 72, 71, 70, 76, 82, 87, 88, 58],
  'Williams': [78, 80, 78, 78, 80, 85, 88, 90, 74],
  'Haas': [66, 70, 70, 72, 74, 84, 88, 88, 62],
  'Audi': [84, 78, 74, 72, 76, 80, 86, 87, 64],
  'Cadillac': [80, 72, 70, 70, 72, 79, 85, 86, 66]
};
const PROFILES = {
  'Lando Norris': {
    biography: 'McLaren driver and 2025 World Champion, competing alongside Oscar Piastri.',
    personality: 'Quick-witted, self-deprecating, openly honest about pressure and mental health. The paddock\'s most relatable frontrunner.',
    driving_style: 'Late-braking precision with exceptional one-lap commitment. Manages races from the front rather than forcing moves.',
    strengths: 'Qualifying speed, tyre phase management, honest feedback loops with engineers.',
    weaknesses: 'Historically hard on himself after mistakes; occasional over-caution in wheel-to-wheel moments that matter.',
    media_reputation: 'Beloved. Sponsors queue up; the British press treat him as heir to Hamilton\'s mantle.',
    fan_popularity: 90,
    leadership: 76,
    team_reputation: 88
  },
  'Oscar Piastri': {
    biography: 'The ice-cold Australian who arrived at McLaren in 2023 and immediately looked like a ten-year veteran. A relentless accumulator of points and psychological edges.',
    personality: 'Famously unflappable. Deadpan humour, zero panic, total clarity under pressure.',
    driving_style: 'Surgical. Minimum steering input, maximum exit speed, never overdrives the car.',
    strengths: 'Consistency, pressure handling, racecraft economy — wins without drama.',
    weaknesses: 'Peak one-lap pace occasionally a tenth shy of the very best; can be too patient.',
    media_reputation: 'The quiet assassin. Pundits rate him the most complete driver of his generation.',
    fan_popularity: 82,
    leadership: 74,
    team_reputation: 90
  },
  'Charles Leclerc': {
    biography: 'Ferrari\'s Monegasque qualifying king, still chasing the title his talent deserves. More poles than anyone of his era relative to machinery.',
    personality: 'Emotional, driven, wears Ferrari\'s weight visibly. Radiates devotion to the Scuderia.',
    driving_style: 'Extreme entry commitment, dances the car on the edge in qualifying like few in history.',
    strengths: 'One-lap pace, street circuits, front-running composure.',
    weaknesses: 'Tyre life in long stints; fortunes tied to Ferrari\'s strategic chaos; hard on equipment.',
    media_reputation: 'The romantic hero of the sport — Italy\'s adopted son, forever "il Predestinato".',
    fan_popularity: 88,
    leadership: 78,
    team_reputation: 84
  },
  'Lewis Hamilton': {
    biography: 'Seven-time World Champion competing for Ferrari alongside Charles Leclerc.',
    personality: 'Icon beyond the sport. Fierce competitor wrapped in grace; carries every race as legacy-building.',
    driving_style: 'Adaptive genius — wet-weather master, tyre whisperer, the best race-manager of his era.',
    strengths: 'Wet races, championship pressure, extracting results on bad days.',
    weaknesses: 'One-lap peak now a fraction off the youngest chargers; saves his best for Sundays.',
    media_reputation: 'Global superstar. Every result is a headline; every season a referendum on greatness.',
    fan_popularity: 95,
    leadership: 92,
    team_reputation: 90
  },
  'Max Verstappen': {
    biography: 'Four consecutive titles (2021–24), author of the most dominant season ever recorded (2023), and still the reference point every rival measures against.',
    personality: 'Brutally direct, allergic to politics, races for the love of racing.',
    driving_style: 'Instinctive car control at the absolute limit; untouchable in low grip.',
    strengths: 'Everything, but especially wet weather, adaptability, and relentless race pace.',
    weaknesses: 'Patience with slower machinery; escalates wheel-to-wheel risk when title stakes peak.',
    media_reputation: 'Polarising and box-office. Respected by all, feared by most.',
    fan_popularity: 86,
    leadership: 84,
    team_reputation: 92
  },
  'Isack Hadjar': {
    biography: 'French driver competing for Red Bull Racing alongside Max Verstappen.',
    personality: 'Livewire energy, radio outbursts, infectious enthusiasm.',
    driving_style: 'Aggressive corner entry, thrives in traffic, improvises brilliantly.',
    strengths: 'Adaptability, overtaking bravery, zero fear of reputations.',
    weaknesses: 'Consistency across full seasons; emotional peaks and troughs.',
    media_reputation: 'The grid\'s best soundbite and a rising fan favourite.',
    fan_popularity: 80,
    leadership: 62,
    team_reputation: 78
  },
  'George Russell': {
    biography: 'Mercedes\' team leader and the 2026 season-opening winner. Methodical, political, and quick — the complete modern package.',
    personality: 'Polished professional; GPDA director with a statesman\'s instincts.',
    driving_style: 'Qualifying specialist with metronomic stint management.',
    strengths: 'Saturday speed, procedural discipline, extracting team direction.',
    weaknesses: 'Occasionally over-manages races that needed instinct; title-pressure record still thin.',
    media_reputation: 'Respected, if teased for the polish. Seen as a future champion-in-waiting.',
    fan_popularity: 76,
    leadership: 86,
    team_reputation: 86
  },
  'Kimi Antonelli': {
    biography: 'Italian driver competing for Mercedes alongside George Russell.',
    personality: 'Shy off-track, fearless on it. Growing into stardom in real time.',
    driving_style: 'Natural rotation on entry, remarkable adaptability for his age.',
    strengths: 'Raw speed, learning rate, fearlessness.',
    weaknesses: 'Race management still maturing; error clusters under sustained pressure.',
    media_reputation: 'Italy\'s next great hope — the pressure of a nation on teenage shoulders.',
    fan_popularity: 84,
    leadership: 58,
    team_reputation: 80
  },
  'Liam Lawson': {
    biography: 'The combative New Zealander who fought his way back from the Red Bull axe to a permanent Racing Bulls berth.',
    personality: 'Blunt, resilient, thrives on being underestimated.',
    driving_style: 'Elbows-out racer; strongest in chaotic, mixed-condition races.',
    strengths: 'Aggression, mental durability, first-lap gains.',
    weaknesses: 'Qualifying one-lap polish; accumulates avoidable contact.',
    media_reputation: 'Respected scrapper with a chip on his shoulder.',
    fan_popularity: 66,
    leadership: 60,
    team_reputation: 70
  },
  'Arvid Lindblad': {
    biography: 'Red Bull\'s British-Swedish junior graduate, blooded at Racing Bulls with midfield poise beyond his years.',
    personality: 'Quietly intense; a student of the sport.',
    driving_style: 'Tidy and progressive; builds weekends methodically.',
    strengths: 'Learning curve, qualifying flashes, composure.',
    weaknesses: 'Race-long tyre discipline; still collecting rookie scars.',
    media_reputation: 'The next big British hope after Norris and Russell.',
    fan_popularity: 62,
    leadership: 52,
    team_reputation: 72
  },
  'Fernando Alonso': {
    biography: 'Two titles, two decades, and still the most feared racer\'s brain on the grid at 45. The eternal competitor.',
    personality: 'Cunning, theatrical, and generous with rivals he respects — merciless with those he doesn\'t.',
    driving_style: 'Racecraft incarnate: tyre-whispering, opportunistic, tactically two laps ahead.',
    strengths: 'Race starts, defence, chaos exploitation, longevity.',
    weaknesses: 'Peak qualifying pace has faded; patience with uncompetitive machinery.',
    media_reputation: 'El Plan forever. The paddock\'s greatest storyteller and its sharpest political operator.',
    fan_popularity: 88,
    leadership: 90,
    team_reputation: 82
  },
  'Lance Stroll': {
    biography: 'Aston Martin\'s longest-serving driver, a wet-weather qualifier of genuine note whose peaks and valleys define his career.',
    personality: 'Reserved, insulated, indifferent to media narratives.',
    driving_style: 'Excellent starter; strong intermediate-tyre feel.',
    strengths: 'First laps, wet qualifying, physical durability.',
    weaknesses: 'Sunday pace plateaus; motivation questions that never quite go away.',
    media_reputation: 'Perennially questioned; occasionally, spectacularly vindicated.',
    fan_popularity: 48,
    leadership: 50,
    team_reputation: 60
  },
  'Pierre Gasly': {
    biography: 'Alpine\'s captain and Monza 2020 winner, dragging an underfunded project forward on charisma and consistency.',
    personality: 'Emotionally intelligent leader; wears his heart openly.',
    driving_style: 'Smooth, momentum-conserving, strong in low-grip conditions.',
    strengths: 'Team leadership, tyre economy, seizing rare opportunities.',
    weaknesses: 'Ultimate pace ceiling; fortunes hostage to Alpine\'s chaos.',
    media_reputation: 'Universally liked; the paddock\'s consensus "deserves better".',
    fan_popularity: 74,
    leadership: 82,
    team_reputation: 76
  },
  'Franco Colapinto': {
    biography: 'Argentina\'s first F1 regular in decades, a fan movement in himself, fighting to turn flashes into permanence at Alpine.',
    personality: 'Charismatic, meme-fluent, fearless.',
    driving_style: 'Instinctive and aggressive; adapts fast to new machinery.',
    strengths: 'Raw adaptation speed, street circuits, fanbase energy.',
    weaknesses: 'Crash frequency under pressure; long-run consistency.',
    media_reputation: 'South America\'s darling; every point is a national event.',
    fan_popularity: 78,
    leadership: 54,
    team_reputation: 62
  },
  'Carlos Sainz': {
    biography: 'The smooth operator — race winner with Ferrari, now Williams\' team leader and the benchmark of professional consistency.',
    personality: 'Analytical, diplomatic, relentless in preparation.',
    driving_style: 'Builds race weekends brick by brick; peaks on Sunday afternoons.',
    strengths: 'Race management, strategy input, extracting team maximum.',
    weaknesses: 'One-lap edge against elite teammates; needs machinery stability.',
    media_reputation: 'The paddock professional every team wants and every engineer trusts.',
    fan_popularity: 78,
    leadership: 84,
    team_reputation: 88
  },
  'Alexander Albon': {
    biography: 'Williams\' quietly excellent cornerstone who rebuilt his career from the Red Bull crucible into midfield-leading form.',
    personality: 'Warm, grounded, immune to drama.',
    driving_style: 'Precise under braking, gentle on tyres, strong in dirty air.',
    strengths: 'Consistency, tyre care, defensive positioning.',
    weaknesses: 'Ultimate qualifying peak; visibility in a midfield car.',
    media_reputation: 'The sport\'s most likeable understated performer.',
    fan_popularity: 76,
    leadership: 72,
    team_reputation: 82
  },
  'Esteban Ocon': {
    biography: 'Haas\' flinty team leader, a grand prix winner who has scrapped for every inch of his career since karting days against Verstappen.',
    personality: 'Steely, territorial, unyielding — especially with teammates.',
    driving_style: 'Defensive master; positions the car like a chess piece.',
    strengths: 'Defending, physical racing, seizing chaotic opportunities.',
    weaknesses: 'Teammate diplomacy; peak pace in clean-air qualifying.',
    media_reputation: 'Hard but respected; the man you don\'t want in your mirrors.',
    fan_popularity: 62,
    leadership: 74,
    team_reputation: 72
  },
  'Oliver Bearman': {
    biography: 'The British youngster who scored on a Ferrari super-sub debut and grew into Haas\' long-term project.',
    personality: 'Easy-going confidence; unbothered by occasion.',
    driving_style: 'Naturally quick with an old head in wheel-to-wheel moments.',
    strengths: 'Big-occasion composure, adaptability, overtaking judgement.',
    weaknesses: 'Weekend-long consistency; tyre management on worn rubber.',
    media_reputation: 'Britain\'s third wave — tipped for a top seat within years.',
    fan_popularity: 70,
    leadership: 56,
    team_reputation: 74
  },
  'Nico Hulkenberg': {
    biography: 'Audi\'s veteran anchor and the sport\'s great survivor — the podium curse finally broken at Silverstone 2025.',
    personality: 'Dry wit, zero illusions, ultimate professional.',
    driving_style: 'Qualifying sharpshooter; clean, repeatable race execution.',
    strengths: 'One-lap delivery, experience, machinery development feedback.',
    weaknesses: 'Career-long near-miss syndrome; late-career pace ceiling.',
    media_reputation: 'The paddock\'s beloved elder statesman.',
    fan_popularity: 72,
    leadership: 78,
    team_reputation: 80
  },
  'Gabriel Bortoleto': {
    biography: 'Brazil\'s returning hope — F2 champion, Alonso protégé, growing fast inside Audi\'s project.',
    personality: 'Sunny, hungry, sponge-like learner.',
    driving_style: 'Smooth fundamentals with growing aggression.',
    strengths: 'Learning rate, racecraft instincts, momentum circuits.',
    weaknesses: 'Experience; extracting one-lap peaks consistently.',
    media_reputation: 'Brazil\'s next Senna narrative — whether he wants it or not.',
    fan_popularity: 74,
    leadership: 54,
    team_reputation: 70
  },
  'Sergio Perez': {
    biography: 'The tyre-whisperer of his generation, back with Cadillac\'s new project after the Red Bull years, mentoring an American programme from zero.',
    personality: 'Warm, proud, carries Mexico with him everywhere.',
    driving_style: 'Legendary tyre conservation; one-stop specialist.',
    strengths: 'Tyre management, street circuits, race-day opportunism.',
    weaknesses: 'Qualifying against elite teammates; confidence fragility.',
    media_reputation: 'A national hero at home; a project leader abroad.',
    fan_popularity: 80,
    leadership: 76,
    team_reputation: 78
  },
  'Valtteri Bottas': {
    biography: 'Ten-time race winner, Mercedes\' championship wingman turned Cadillac\'s foundation-layer.',
    personality: 'Deadpan Finn; liberated and self-aware in his veteran chapter.',
    driving_style: 'Clean, fast, metronomic — the perfect calibration driver.',
    strengths: 'Reliability of output, qualifying execution, team building.',
    weaknesses: 'Wheel-to-wheel ruthlessness; peak Sunday aggression.',
    media_reputation: 'Cult icon status — the most likeable man in the paddock.',
    fan_popularity: 78,
    leadership: 74,
    team_reputation: 80
  }
};
const RELATIONSHIPS = [['Max Verstappen', 'Lewis Hamilton', 'rivalry', 88, 'The defining rivalry of the previous era — 2021 never really ended.', 2021], ['Lando Norris', 'Oscar Piastri', 'rivalry', 75, 'Papaya civil war, fought with icy politeness and identical machinery.', 2023], ['Lando Norris', 'Oscar Piastri', 'teammate_chemistry', 68, 'Professional and productive — but both know only one of them gets to be McLaren\'s era-defining champion.', 2023], ['Lewis Hamilton', 'Charles Leclerc', 'teammate_chemistry', 72, 'The master and Ferrari\'s crown prince — genuine warmth with an undercurrent of succession politics.', 2025], ['Fernando Alonso', 'Gabriel Bortoleto', 'mentor', 85, 'Alonso manages and mentors Bortoleto — the most protective relationship in the paddock.', 2024], ['Fernando Alonso', 'Lance Stroll', 'teammate_chemistry', 65, 'An easy alliance: Alonso leads, Stroll follows, Aston Martin keeps the peace.', 2023], ['George Russell', 'Kimi Antonelli', 'mentor', 74, 'Russell shepherds Mercedes\' prodigy while watching his own status very carefully.', 2025], ['Esteban Ocon', 'Pierre Gasly', 'conflict', 70, 'The oldest feud in French motorsport — childhood karting rivals whose truce is permanently provisional.', 2016], ['Max Verstappen', 'Isack Hadjar', 'teammate_chemistry', 66, 'Verstappen respects Hadjar\'s refusal to be a number two — which is exactly what makes the garage tense.', 2026], ['Sergio Perez', 'Valtteri Bottas', 'friendship', 80, 'Cadillac\'s veteran founders — two liberated ex-wingmen building something of their own.', 2026]];
const HOF = [['Lewis Hamilton', 2026, 'Seven world championships and a career spanning multiple eras of Formula 1.'], ['Max Verstappen', 2026, 'Four consecutive titles (2021–2024) including 2023, statistically the most dominant season ever driven.'], ['Fernando Alonso', 2026, 'Two championships, two decades of relentless excellence, and the finest racing brain of his generation.']];
export function getSeedAttributes() {
  const map = {};
  for (const [name, vals] of Object.entries(ATTRS)) {
    map[name] = Object.fromEntries(ATTR_COLS.map((c, i) => [c, vals[i]]));
  }
  return map;
}
export function getSeedPerception() {
  const map = {};
  for (const [name, p] of Object.entries(PROFILES)) {
    map[name] = {
      fan_popularity: p.fan_popularity ?? 50,
      leadership: p.leadership ?? 50,
      team_reputation: p.team_reputation ?? 50
    };
  }
  return map;
}
export function seedUniverse(db) {
  const idOf = db.prepare('SELECT id FROM drivers WHERE name = ?');
  const teamIdOf = db.prepare('SELECT id FROM teams WHERE name = ?');
  const attrExists = db.prepare('SELECT 1 FROM driver_attributes WHERE driver_id = ?');
  const attrIns = db.prepare(`
    INSERT INTO driver_attributes (driver_id, ${ATTR_COLS.join(', ')})
    VALUES (?, ${ATTR_COLS.map(() => '?').join(', ')})
  `);
  for (const [name, vals] of Object.entries(ATTRS)) {
    const d = idOf.get(name);
    if (!d || attrExists.get(Number(d.id))) continue;
    attrIns.run(Number(d.id), ...vals);
  }
  const tExists = db.prepare('SELECT 1 FROM team_attributes WHERE team_id = ?');
  const tIns = db.prepare(`
    INSERT INTO team_attributes
      (team_id, budget, engineering, aero, strategy, pit_crew,
       engine_reliability, gearbox_reliability, electronics_reliability, morale)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `);
  for (const [name, v] of Object.entries(TEAM_ATTRS)) {
    const t = teamIdOf.get(name);
    if (!t || tExists.get(Number(t.id))) continue;
    tIns.run(Number(t.id), ...v);
  }
  const pExists = db.prepare('SELECT 1 FROM driver_profiles WHERE driver_id = ?');
  const pIns = db.prepare(`
    INSERT INTO driver_profiles
      (driver_id, biography, career_summary, personality, driving_style, strengths,
       weaknesses, media_reputation, fan_popularity, leadership, team_reputation,
       team_relationship, championship_legacy, biggest_victories, biggest_heartbreaks, media_narratives)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);
  const insertProfile = (name, p) => {
    const d = idOf.get(name);
    if (!d || pExists.get(Number(d.id))) return;
    pIns.run(Number(d.id), p.biography ?? null, p.career_summary ?? null, p.personality ?? null, p.driving_style ?? null, p.strengths ?? null, p.weaknesses ?? null, p.media_reputation ?? null, p.fan_popularity ?? 50, p.leadership ?? 50, p.team_reputation ?? 50, p.team_relationship ?? null, p.championship_legacy ?? null, p.biggest_victories ? JSON.stringify(p.biggest_victories) : null, p.biggest_heartbreaks ? JSON.stringify(p.biggest_heartbreaks) : null, p.media_narratives ? JSON.stringify(p.media_narratives) : null);
  };
  for (const [name, p] of Object.entries(PROFILES)) insertProfile(name, p);
  const rIns = db.prepare(`
    INSERT OR IGNORE INTO driver_relationships
      (driver_a_id, driver_b_id, rel_type, intensity, description, since_season)
    VALUES (?,?,?,?,?,?)
  `);
  for (const [a, b, type, intensity, desc, since] of RELATIONSHIPS) {
    const da = idOf.get(a),
      dbb = idOf.get(b);
    if (!da || !dbb) continue;
    rIns.run(Number(da.id), Number(dbb.id), type, intensity, desc, since);
  }
  const hIns = db.prepare('INSERT OR IGNORE INTO hall_of_fame (driver_id, inducted_season, citation) VALUES (?,?,?)');
  for (const [name, season, citation] of HOF) {
    const d = idOf.get(name);
    if (d) hIns.run(Number(d.id), season, citation);
  }
  const anyContract = db.prepare('SELECT 1 FROM driver_contracts LIMIT 1').get();
  if (!anyContract) {
    const cur = db.prepare('SELECT year FROM seasons WHERE is_current = 1').get();
    if (cur) {
      const year = Number(cur.year);
      const grid = db.prepare('SELECT driver_id, team_id FROM driver_team_history WHERE season = ?').all(year);
      const cIns = db.prepare(`
        INSERT OR IGNORE INTO driver_contracts (driver_id, team_id, start_season, end_season, role, status, salary_m)
        VALUES (?,?,?,?,'driver','active',?)
      `);
      for (const g of grid) {
        const csp = db.prepare('SELECT world_championships wc, total_wins w, total_points pts FROM career_stats_precomputed WHERE driver_id = ?').get(Number(g.driver_id));
        const wc = Number(csp?.wc ?? 0),
          wins = Number(csp?.w ?? 0);
        const len = wc >= 1 ? 3 : wins >= 10 ? 2 : 1 + Number(g.driver_id) % 2;
        const salary = Math.round((3 + wc * 12 + Math.min(wins, 40) * 0.6 + Number(csp?.pts ?? 0) / 400) * 10) / 10;
        cIns.run(Number(g.driver_id), Number(g.team_id), year, year + len, salary);
      }
    }
  }
  const cur = db.prepare('SELECT year FROM seasons WHERE is_current = 1').get();
  if (cur) {
    const year = Number(cur.year);
    const grid = db.prepare('SELECT driver_id FROM driver_team_history WHERE season = ?').all(year);
    const confIns = db.prepare(`
      INSERT OR IGNORE INTO driver_confidence (driver_id, season, confidence, updated_at)
      VALUES (?,?,?,datetime('now'))
    `);
    for (const g of grid) confIns.run(Number(g.driver_id), year, 50);
  }
}
