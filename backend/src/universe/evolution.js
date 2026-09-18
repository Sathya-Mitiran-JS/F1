import { driverArchetype } from './legacy.js';
import { getSeedAttributes } from './seed.js';
import { personalityText, drivingStyleText, strengthsText, weaknessesText, teamRelationshipText, championshipLegacyText, seasonNarratives, collectSeasonMemories, careerChapterText, careerArcText, driverEpithet, seasonEpithet } from './prose.js';
function buildSeasonSummaries(db, driverId, throughYear) {
  const rows = db.prepare(`
    SELECT s.id sid, s.year, t.name team,
      COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')),0) points,
      COUNT(*) FILTER (WHERE sr.finishing_position=1 AND sr.session_type='race') wins,
      COUNT(*) FILTER (WHERE sr.finishing_position<=3 AND sr.finishing_position IS NOT NULL AND sr.session_type='race') podiums,
      COUNT(*) FILTER (WHERE sr.qualifying_position=1 AND sr.session_type='race') poles,
      COUNT(*) FILTER (WHERE sr.dnf=1 AND sr.session_type='race') dnfs,
      COUNT(*) FILTER (WHERE sr.dnf=1 AND sr.session_type='race'
        AND (sr.dnf_reason LIKE '%rash%' OR sr.dnf_reason LIKE '%ollision%' OR sr.dnf_reason LIKE '%ccident%')) crashes
    FROM driver_team_history dth
    JOIN seasons s ON s.year = dth.season
    JOIN teams t ON t.id = dth.team_id
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = s.id)
    WHERE dth.driver_id = ? AND s.year <= ?
    GROUP BY s.year HAVING COUNT(sr.id) > 0
    ORDER BY s.year
  `).all(driverId, throughYear);
  return rows.map(r => {
    const standings = db.prepare(`
      SELECT sr.driver_id, SUM(sr.points) pts FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE rw.season_id = ? AND sr.session_type IN ('race','sprint')
      GROUP BY sr.driver_id ORDER BY pts DESC`).all(r.sid);
    const pos = standings.findIndex(x => Number(x.driver_id) === Number(driverId)) + 1;
    const gap = pos >= 2 && standings[0] ? Number(standings[0].pts) - Number(standings.find(x => Number(x.driver_id) === Number(driverId))?.pts ?? 0) : 0;
    const mem = collectSeasonMemories(db, driverId, r.year);
    return {
      year: r.year,
      team: r.team,
      position: pos || 99,
      wins: Number(r.wins),
      poles: Number(r.poles),
      podiums: Number(r.podiums),
      dnfs: Number(r.dnfs),
      crashes: Number(r.crashes),
      champion: pos === 1,
      runnerUp: pos === 2,
      gap,
      keyVictory: mem.victories[0] ?? null,
      keyHeartbreak: mem.heartbreaks[0] ?? null
    };
  });
}
const ATTR_COLS = ['qualifying_pace', 'race_pace', 'tyre_management', 'wet_weather', 'aggression', 'consistency', 'adaptability', 'starts', 'defending', 'overtaking', 'racecraft', 'pressure_handling', 'clutch_factor', 'mechanical_sympathy'];
const clampAttr = v => Math.max(40, Math.min(99, Math.round(v)));
function ageAt(dob, year) {
  if (!dob) return null;
  return year - new Date(dob).getFullYear();
}
function seasonFacts(db, year) {
  const season = db.prepare('SELECT id FROM seasons WHERE year = ?').get(year);
  if (!season) return null;
  const sid = Number(season.id);
  const rows = db.prepare(`
    SELECT d.id, d.name, d.date_of_birth, t.id AS team_id, t.name AS team,
      COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')), 0) AS points,
      COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race') AS wins,
      COUNT(*) FILTER (WHERE sr.finishing_position <= 3 AND sr.finishing_position IS NOT NULL AND sr.session_type='race') AS podiums,
      COUNT(*) FILTER (WHERE sr.qualifying_position = 1 AND sr.session_type='race') AS poles,
      COUNT(*) FILTER (WHERE sr.session_type='race') AS races,
      COUNT(*) FILTER (WHERE sr.dnf = 1 AND sr.session_type='race') AS dnfs,
      COUNT(*) FILTER (WHERE sr.dnf = 1 AND sr.session_type='race'
        AND (sr.dnf_reason LIKE '%rash%' OR sr.dnf_reason LIKE '%ollision%' OR sr.dnf_reason LIKE '%ccident%')) AS crashes,
      COUNT(*) FILTER (WHERE sr.finishing_position = 1 AND sr.session_type='race'
        AND EXISTS (SELECT 1 FROM race_weekends rw2 WHERE rw2.id = sr.race_weekend_id
                    AND rw2.weather IN ('wet','heavy_rain','mixed','changing','extreme','light_rain'))) AS wet_wins,
      AVG(sr.grid_position) FILTER (WHERE sr.session_type='race') AS avg_grid,
      AVG(sr.finishing_position) FILTER (WHERE sr.session_type='race' AND sr.classified=1) AS avg_finish
    FROM driver_team_history dth
    JOIN drivers d ON d.id = dth.driver_id
    JOIN teams t ON t.id = dth.team_id
    LEFT JOIN session_results sr ON sr.driver_id = d.id
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
    WHERE dth.season = ?
    GROUP BY d.id ORDER BY points DESC, wins DESC
  `).all(sid, year);
  return rows.map((r, i) => ({
    ...r,
    id: Number(r.id),
    championship_position: i + 1,
    age: ageAt(r.date_of_birth, year),
    seasons_raced: db.prepare('SELECT COUNT(DISTINCT season) n FROM driver_team_history WHERE driver_id = ? AND season <= ?').get(Number(r.id), year).n,
    prior_titles: 0
  }));
}
export function evolveAttributes(db, year) {
  if (db.prepare('SELECT 1 FROM dna_evolved WHERE season = ?').get(year)) return [];
  const facts = seasonFacts(db, year);
  if (!facts || !facts.length || !Number(facts[0].points)) return [];
  const champion = facts[0];
  const report = [];
  const snapIns = db.prepare(`
    INSERT OR REPLACE INTO driver_attribute_history
      (driver_id, season, ${ATTR_COLS.join(', ')}, changes_json)
    VALUES (?, ?, ${ATTR_COLS.map(() => '?').join(', ')}, ?)
  `);
  for (const f of facts) {
    const attrs = db.prepare('SELECT * FROM driver_attributes WHERE driver_id = ?').get(f.id);
    if (!attrs) continue;
    const changes = [];
    const add = (attr, delta, reason) => {
      if (!delta) return;
      changes.push({
        attr,
        delta,
        reason
      });
    };
    const gapToTitle = Number(champion.points) - Number(f.points);
    if (f.championship_position === 1) {
      add('pressure_handling', +2, `Won the ${year} World Championship`);
      add('clutch_factor', +1, 'Delivered when the title was on the line');
    }
    if (f.championship_position === 2 && gapToTitle <= 25) {
      add('pressure_handling', +1, `Lost the ${year} title by only ${gapToTitle} pts — forged by the fight`);
      add('clutch_factor', +1, 'Title-fight experience under maximum pressure');
    }
    if (Number(f.wins) >= 5) add('consistency', +1, `${f.wins} wins — winning became routine`);
    if (Number(f.wet_wins) >= 2) add('wet_weather', +1, `${f.wet_wins} wet-race wins — rain reputation growing`);
    if (Number(f.races) >= 15 && Number(attrs.racecraft) < 92) {
      add('racecraft', +1, `A full season of racing (${f.races} starts)`);
    }
    if (Number(f.races) >= 15 && Number(attrs.tyre_management) < 90) {
      add('tyre_management', +1, 'Another year of tyre data and race management');
    }
    if (f.seasons_raced <= 2 && (f.age == null || f.age <= 24)) {
      const weakest = ATTR_COLS.map(a => [a, Number(attrs[a])]).sort((x, y) => x[1] - y[1]).slice(0, 2);
      for (const [a] of weakest) add(a, +2, 'Young driver development curve');
    }
    if (Number(f.dnfs) === 0 && Number(f.races) >= 15) {
      add('consistency', +1, 'Finished every race started');
      add('mechanical_sympathy', +1, 'A season without breaking the car');
    }
    if (Number(f.crashes) >= 3) {
      add('consistency', -2, `${f.crashes} crash retirements`);
      add('aggression', +1, 'Reputation for over-driving grew');
    }
    if (Number(f.podiums) === 0 && f.championship_position > 12 && f.seasons_raced >= 3) {
      add('pressure_handling', -1, 'A pointless slog of a season — confidence eroded');
    }
    if (f.age != null && f.age >= 36) {
      add('qualifying_pace', -1, `Age ${f.age} — one-lap edge fading`);
      add('starts', -1, 'Reaction times past their peak');
    }
    if (f.age != null && f.age >= 39) {
      add('race_pace', -1, `Age ${f.age} — the physical peak is behind`);
    }
    if (Number(f.poles) >= 4) add('qualifying_pace', +1, `${f.poles} poles — Saturday speed sharpening`);
    const comebacks = Number(db.prepare(`
      SELECT COUNT(*) n FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id
      JOIN seasons s ON s.id=rw.season_id WHERE sr.driver_id=? AND s.year=? AND sr.session_type='race'
        AND sr.dnf=0 AND sr.grid_position-sr.finishing_position>=8`).get(f.id, year)?.n ?? 0);
    if (comebacks >= 2) {
      add('overtaking', +1, `${comebacks} comeback drives`);
      add('racecraft', +1, 'Passing craft honed in traffic');
    }
    if (f.avg_grid != null && f.avg_finish != null && Number(f.avg_finish) < Number(f.avg_grid) - 1.5) {
      add('race_pace', +1, 'Consistently out-races his grid slot');
    }
    if (f.avg_grid != null && f.avg_finish != null && Number(f.avg_finish) > Number(f.avg_grid) + 1.5) {
      add('starts', -1, 'Too often loses ground on Sundays');
    }
    const DEVELOPING = ['racecraft', 'tyre_management', 'pressure_handling', 'consistency', 'defending', 'overtaking', 'adaptability'];
    if (f.age != null && f.age <= 22) {
      const devs = DEVELOPING.filter(a => Number(attrs[a]) < 90).sort((x, y) => Number(attrs[x]) - Number(attrs[y])).slice(0, 2);
      for (const a of devs) add(a, +1, `Age ${f.age} — still climbing the development curve`);
    } else if (f.age != null && f.age >= 23 && f.age <= 30) {
      const dev = DEVELOPING.filter(a => Number(attrs[a]) < 92).sort((x, y) => Number(attrs[x]) - Number(attrs[y]))[0];
      if (dev) add(dev, +1, `Prime years (age ${f.age}) — ${dev.replace(/_/g, ' ')} still improving`);
    } else if (f.age != null && f.age >= 31 && f.age <= 35) {
      add(Number(attrs.tyre_management) <= Number(attrs.racecraft) ? 'tyre_management' : 'racecraft', +1, `Age ${f.age} — experience compounding into race wisdom`);
    }
    if (!changes.length) {
      const signature = ATTR_COLS.map(a => [a, Number(attrs[a])]).sort((x, y) => y[1] - x[1])[0][0];
      add(signature, Number(f.podiums) > 0 ? +1 : -1, Number(f.podiums) > 0 ? 'A steady year sharpened the strongest weapon' : 'A quiet year dulled the edge slightly');
    }
    snapIns.run(f.id, year, ...ATTR_COLS.map(a => Number(attrs[a])), JSON.stringify(changes));
    if (changes.length) {
      const totals = {};
      for (const c of changes) totals[c.attr] = (totals[c.attr] ?? 0) + c.delta;
      for (const [attr, delta] of Object.entries(totals)) {
        db.prepare(`UPDATE driver_attributes SET ${attr} = ? WHERE driver_id = ?`).run(clampAttr(Number(attrs[attr]) + delta), f.id);
      }
      report.push({
        driver: f.name,
        changes
      });
    }
  }
  db.prepare('INSERT OR IGNORE INTO dna_evolved (season) VALUES (?)').run(year);
  return report;
}
export function resetAndReplayAttributes(db) {
  const seeds = getSeedAttributes();
  const setCols = ATTR_COLS.map(c => `${c} = ?`).join(', ');
  for (const [name, attrs] of Object.entries(seeds)) {
    const d = db.prepare('SELECT id FROM drivers WHERE name = ?').get(name);
    if (!d) continue;
    db.prepare(`UPDATE driver_attributes SET ${setCols} WHERE driver_id = ?`).run(...ATTR_COLS.map(c => attrs[c]), Number(d.id));
  }
  db.exec('DELETE FROM dna_evolved');
  const seasons = db.prepare(`
    SELECT DISTINCT s.year FROM seasons s
    WHERE EXISTS (SELECT 1 FROM race_weekends rw JOIN session_results sr ON sr.race_weekend_id = rw.id
                  WHERE rw.season_id = s.id AND sr.session_type = 'race')
    ORDER BY s.year
  `).all().map(r => r.year);
  const report = [];
  for (const y of seasons) report.push({
    season: y,
    changes: evolveAttributes(db, y).length
  });
  return {
    seasons,
    report
  };
}
function titlesBefore(db, driverId, year) {
  return Number(db.prepare(`
    WITH sp AS (
      SELECT rw.season_id, sr.driver_id, SUM(sr.points) pts,
             COUNT(*) FILTER (WHERE sr.finishing_position=1 AND sr.session_type='race') w
      FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE s.year < ? AND s.locked = 1 AND sr.session_type IN ('race','sprint')
      GROUP BY rw.season_id, sr.driver_id),
    rk AS (SELECT driver_id, ROW_NUMBER() OVER (PARTITION BY season_id ORDER BY pts DESC, w DESC, driver_id) rn FROM sp)
    SELECT COUNT(*) n FROM rk WHERE rn=1 AND driver_id = ?
  `).get(year, driverId)?.n ?? 0);
}
function wasChampionLastYear(db, driverId, year) {
  const prev = db.prepare(`
    SELECT sr.driver_id, SUM(sr.points) pts FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN seasons s ON s.id = rw.season_id
    WHERE s.year = ? AND sr.session_type IN ('race','sprint') GROUP BY sr.driver_id ORDER BY pts DESC LIMIT 1
  `).get(year - 1);
  return prev ? Number(prev.driver_id) === Number(driverId) : false;
}
function careerStatus(db, f, year) {
  const priorTitles = titlesBefore(db, f.id, year);
  const wonThisSeason = f.championship_position === 1 ? 1 : 0;
  const histTitles = Number(db.prepare('SELECT world_championships FROM career_stats_historical WHERE driver_id = ?').get(f.id)?.world_championships ?? 0);
  const totalTitles = priorTitles + wonThisSeason + histTitles;
  const histWins = Number(db.prepare('SELECT wins FROM career_stats_historical WHERE driver_id = ?').get(f.id)?.wins ?? 0);
  const gridWins = Number(db.prepare(`
    SELECT COUNT(*) n FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    WHERE sr.driver_id = ? AND s.year <= ? AND sr.finishing_position = 1 AND sr.session_type = 'race'
  `).get(f.id, year)?.n ?? 0);
  const careerWins = histWins + gridWins;
  if (totalTitles >= 2 || totalTitles >= 1 && careerWins >= 30) return 'Legend';
  if (f.championship_position === 1) return 'Champion';
  if (f.championship_position <= 3) return 'Title Contender';
  if (f.seasons_raced <= 1) return 'Rookie';
  if (f.seasons_raced <= 3 && f.championship_position <= 10) return 'Rising Star';
  if (f.age != null && f.age >= 34) return 'Veteran';
  if (f.seasons_raced >= 5 && Number(f.podiums) === 0) return 'Journeyman';
  return 'Established';
}
function seasonLine(f, status, champion) {
  const bits = [];
  if (f.championship_position === 1) {
    bits.push(`Won the World Championship with ${f.wins} wins and ${f.points} points`);
  } else if (f.championship_position === 2) {
    bits.push(`Championship runner-up, ${Number(champion.points) - Number(f.points)} points behind ${champion.name}`);
  } else {
    bits.push(`P${f.championship_position} in the championship with ${f.points} points`);
  }
  if (Number(f.wins) > 0 && f.championship_position > 1) bits.push(`${f.wins} win${f.wins > 1 ? 's' : ''}`);
  if (Number(f.crashes) >= 3) bits.push(`a bruising ${f.crashes} crash retirements`);else if (Number(f.dnfs) === 0 && Number(f.races) >= 15) bits.push('finished every race');
  if (Number(f.wet_wins) >= 1) bits.push(`${f.wet_wins} wet-race win${f.wet_wins > 1 ? 's' : ''}`);
  return bits.join(' · ');
}
function proseContext(db, f, year, champion) {
  const status = careerStatus(db, f, year);
  const attrs = db.prepare('SELECT * FROM driver_attribute_history WHERE driver_id = ? AND season = ?').get(f.id, year) ?? db.prepare('SELECT * FROM driver_attributes WHERE driver_id = ?').get(f.id) ?? {};
  const arch = driverArchetype(db, f.id);
  const titleRows = db.prepare(`
    WITH sp AS (
      SELECT rw.season_id, s.year sy, sr.driver_id, SUM(sr.points) pts,
             COUNT(*) FILTER (WHERE sr.finishing_position=1 AND sr.session_type='race') w
      FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id
      JOIN seasons s ON s.id=rw.season_id
      WHERE s.year < ? AND s.locked = 1 AND sr.session_type IN ('race','sprint')
      GROUP BY rw.season_id, sr.driver_id),
    rk AS (SELECT sy, driver_id, ROW_NUMBER() OVER (PARTITION BY season_id ORDER BY pts DESC, w DESC, driver_id) rn FROM sp)
    SELECT sy, rn FROM rk WHERE driver_id = ?`).all(year, f.id);
  const priorTitles = titleRows.filter(r => r.rn === 1).length + Number(db.prepare('SELECT world_championships wc FROM career_stats_historical WHERE driver_id = ?').get(f.id)?.wc ?? 0);
  const wonTitleThisSeason = f.championship_position === 1;
  const titles = priorTitles + (wonTitleThisSeason ? 1 : 0);
  const runnerUps = titleRows.filter(r => r.rn === 2).length + (f.championship_position === 2 ? 1 : 0);
  const titleYear = wonTitleThisSeason ? year : titleRows.filter(r => r.rn === 1).map(r => r.sy).sort().pop() ?? 9999;
  const defendingChampion = wasChampionLastYear(db, f.id, year);
  const lostCrown = defendingChampion && f.championship_position !== 1;
  const firstTitle = wonTitleThisSeason && titles === 1;
  const careerWins = Number(db.prepare('SELECT total_wins tw FROM career_stats_precomputed WHERE driver_id = ?').get(f.id)?.tw ?? 0);
  const bigComebacks = Number(db.prepare(`
    SELECT COUNT(*) n FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    WHERE sr.driver_id = ? AND s.year = ? AND sr.session_type='race' AND sr.dnf=0
      AND sr.grid_position - sr.finishing_position >= 8`).get(f.id, year)?.n ?? 0);
  const mate = db.prepare(`
    SELECT d.id, d.name, COALESCE(SUM(sr.points),0) pts
    FROM driver_team_history dth JOIN drivers d ON d.id = dth.driver_id
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?))
    WHERE dth.season = ? AND dth.team_id = ? AND dth.driver_id != ?
    GROUP BY d.id ORDER BY pts DESC LIMIT 1`).get(year, year, f.team_id, f.id);
  return {
    year,
    archetype: arch,
    attrs,
    phase: status,
    nationality: db.prepare('SELECT nationality FROM drivers WHERE id = ?').get(f.id)?.nationality,
    gapToTitle: Number(champion.points) - Number(f.points),
    age: f.age,
    titles,
    priorTitles,
    runnerUps,
    titleYear,
    careerWins,
    bigComebacks,
    wonTitleThisSeason,
    firstTitle,
    defendingChampion,
    lostCrown,
    teammate: mate?.name ?? null,
    teammateGap: mate ? Math.abs(Number(f.points) - Number(mate.pts)) : 0,
    beatTeammate: mate ? Number(f.points) >= Number(mate.pts) : true
  };
}
export function snapshotProfiles(db, year) {
  const facts = seasonFacts(db, year);
  if (!facts || !facts.length || !Number(facts[0].points)) return 0;
  const champion = facts[0];
  const ins = db.prepare(`
    INSERT OR REPLACE INTO driver_profile_history
      (driver_id, season, personality, driving_style, reputation, strengths, weaknesses,
       public_image, career_status, season_line, team_relationship, championship_legacy,
       biggest_victories, biggest_heartbreaks, media_narratives, career_chapter, career_arc, epithet)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);
  let count = 0;
  for (const f of facts) {
    const driver = {
      id: f.id,
      name: f.name,
      nationality: db.prepare('SELECT nationality FROM drivers WHERE id = ?').get(f.id)?.nationality
    };
    const p = db.prepare('SELECT * FROM driver_profiles WHERE driver_id = ?').get(f.id);
    const status = careerStatus(db, f, year);
    const line = seasonLine(f, status, champion);
    const ctx = proseContext(db, f, year, champion);
    const personality = personalityText(driver, f, ctx);
    const drivingStyle = drivingStyleText(driver, f, ctx);
    const strengths = strengthsText(driver, f, ctx);
    const weaknesses = weaknessesText(driver, f, ctx);
    const teamRel = teamRelationshipText(driver, f, ctx);
    const legacy = championshipLegacyText(driver, ctx);
    const narratives = seasonNarratives(driver, f, ctx);
    const chapter = careerChapterText(driver, f, ctx);
    const epithet = seasonEpithet(driver, f, ctx);
    const arc = careerArcText(driver, buildSeasonSummaries(db, f.id, year), ctx);
    const repBits = [];
    if (f.championship_position === 1) repBits.push('The reigning World Champion — the reference point of the grid.');else if (f.championship_position <= 3) repBits.push('Regarded as a genuine title threat.');
    if (Number(f.wet_wins) >= 2) repBits.push('Increasingly spoken of as a wet-weather specialist.');
    if (Number(f.crashes) >= 3) repBits.push('Critics point at the crash count.');
    if (status === 'Veteran') repBits.push('The elder statesman phase of the career.');
    if (status === 'Legend') repBits.push('Already talked about among the all-time greats.');
    const reputation = repBits.join(' ') || `${status} — a season that read as ${line}.`;
    const mem = collectSeasonMemories(db, f.id, year);
    const mergeList = (existingJson, additions) => {
      let existing = [];
      try {
        existing = existingJson ? JSON.parse(existingJson) : [];
      } catch {}
      const merged = [...existing];
      for (const a of additions) if (!merged.includes(a)) merged.push(a);
      return merged.slice(0, 12);
    };
    const victories = mergeList(p?.biggest_victories, mem.victories);
    const heartbreaks = mergeList(p?.biggest_heartbreaks, mem.heartbreaks);
    ins.run(f.id, year, personality, drivingStyle, reputation, strengths, weaknesses, `Fan popularity ${p?.fan_popularity ?? 50}/100 · ${status}`, status, line, teamRel, legacy, JSON.stringify(mem.victories), JSON.stringify(mem.heartbreaks), JSON.stringify(narratives), chapter, arc, epithet);
    if (p) {
      const popDelta = Number(f.wins) * 1.5 + Number(f.podiums) * 0.4 + (f.championship_position === 1 ? 4 : 0) - (Number(f.podiums) === 0 && f.championship_position > 14 ? 2 : 0);
      const newPop = Math.max(20, Math.min(99, Math.round(Number(p.fan_popularity) * 0.9 + 5 + popDelta)));
      const iconic = Number(db.prepare('SELECT COUNT(*) n FROM race_highlights WHERE driver_id = ? AND importance >= 4').get(f.id)?.n ?? 0);
      const base = Math.pow(newPop / 100, 3) * 45 + ctx.careerWins * 0.28 + ctx.titles * 3.2 + iconic * 0.25;
      const seasonBoost = Number(f.wins) * 0.35 + (f.championship_position === 1 ? 3 : 0) + Number(f.wet_wins) * 0.4;
      const followersM = base + seasonBoost;
      const prevFollowers = Number(p.social_followers ?? 0);
      const newFollowers = Math.max(prevFollowers, Math.round(followersM * 1_000_000));
      db.prepare(`
        UPDATE driver_profiles SET
          fan_popularity = ?, media_reputation = ?, personality = ?, driving_style = ?,
          strengths = ?, weaknesses = ?, team_relationship = ?, championship_legacy = ?,
          biggest_victories = ?, biggest_heartbreaks = ?, media_narratives = ?,
          career_chapter = ?, career_arc = ?, epithet = ?
        WHERE driver_id = ?
      `).run(newPop, reputation, personality, drivingStyle, strengths, weaknesses, teamRel, legacy, JSON.stringify(victories), JSON.stringify(heartbreaks), JSON.stringify(narratives), chapter, arc, epithet, f.id);
    }
    count++;
  }
  return count;
}
export function ensureRelationship(db, aId, bId, relType, seed = {}) {
  const [x, y] = aId < bId ? [aId, bId] : [bId, aId];
  let rel = db.prepare('SELECT * FROM driver_relationships WHERE driver_a_id = ? AND driver_b_id = ? AND rel_type = ?').get(x, y, relType);
  if (!rel) {
    const r = db.prepare(`
      INSERT INTO driver_relationships (driver_a_id, driver_b_id, rel_type, intensity, description, since_season, chemistry, respect, tension)
      VALUES (?,?,?,?,?,?,?,?,?)
    `).run(x, y, relType, seed.intensity ?? 50, seed.description ?? null, seed.since ?? null, seed.chemistry ?? 0, seed.respect ?? 60, seed.tension ?? 20);
    rel = db.prepare('SELECT * FROM driver_relationships WHERE id = ?').get(Number(r.lastInsertRowid));
  }
  return rel;
}
export function adjustRelationship(db, relId, {
  chemistry = 0,
  respect = 0,
  tension = 0
}, event, year = null, round = null) {
  const rel = db.prepare('SELECT * FROM driver_relationships WHERE id = ?').get(relId);
  if (!rel) return;
  const nc = Math.max(-100, Math.min(100, Number(rel.chemistry ?? 0) + chemistry));
  const nr = Math.max(0, Math.min(100, Number(rel.respect ?? 60) + respect));
  const nt = Math.max(0, Math.min(100, Number(rel.tension ?? 20) + tension));
  db.prepare('UPDATE driver_relationships SET chemistry = ?, respect = ?, tension = ?, intensity = ? WHERE id = ?').run(nc, nr, nt, Math.max(Number(rel.intensity), nt, Math.abs(nc)), relId);
  db.prepare(`
    INSERT INTO relationship_history (relationship_id, season, round_number, chemistry, respect, tension, event)
    VALUES (?,?,?,?,?,?,?)
  `).run(relId, year, round, nc, nr, nt, event);
}
export function evolveRelationships(db, year) {
  const facts = seasonFacts(db, year);
  if (!facts || facts.length < 2 || !Number(facts[0].points)) return [];
  const events = [];
  const byTeam = {};
  for (const f of facts) (byTeam[f.team_id] ??= []).push(f);
  for (const pair of Object.values(byTeam)) {
    if (pair.length < 2) continue;
    const [a, b] = pair;
    const rel = ensureRelationship(db, a.id, b.id, 'teammate_chemistry', {
      description: `Teammates at ${a.team}`,
      since: year,
      chemistry: 10,
      respect: 60,
      tension: 25
    });
    const gap = Math.abs(Number(a.points) - Number(b.points));
    const dominant = Number(a.points) >= Number(b.points) ? a : b;
    const beaten = dominant === a ? b : a;
    if (gap >= 120) {
      adjustRelationship(db, Number(rel.id), {
        tension: +12,
        chemistry: -8,
        respect: +3
      }, `${year}: ${dominant.name} crushed ${beaten.name} by ${gap} points — the garage hierarchy hardened`, year);
      events.push(`${a.team}: hierarchy hardened (${gap} pt gap)`);
    } else if (gap <= 40 && Number(a.podiums) + Number(b.podiums) >= 6) {
      adjustRelationship(db, Number(rel.id), {
        tension: +15,
        respect: +5
      }, `${year}: only ${gap} points split the ${a.team} pair — an even, escalating fight`, year);
      events.push(`${a.team}: even garage battle (${gap} pt gap)`);
    } else {
      adjustRelationship(db, Number(rel.id), {
        tension: -4,
        chemistry: +3
      }, `${year}: a settled season together at ${a.team}`, year);
    }
  }
  const [p1, p2] = facts;
  if (Number(p2.points) > 0 && Number(p1.points) - Number(p2.points) <= 60) {
    const rel = ensureRelationship(db, p1.id, p2.id, 'rivalry', {
      description: `Championship rivals since ${year}`,
      since: year,
      chemistry: -10,
      respect: 65,
      tension: 40
    });
    adjustRelationship(db, Number(rel.id), {
      tension: +10,
      respect: +6,
      chemistry: -4
    }, `${year}: fought for the World Championship — ${p1.name} prevailed by ${Number(p1.points) - Number(p2.points)} pts`, year);
    events.push(`Title rivalry: ${p1.name} vs ${p2.name}`);
  }
  return events;
}
export function applySeasonEvolution(db, year) {
  const out = {
    attributes: [],
    profiles: 0,
    relationships: []
  };
  try {
    out.attributes = evolveAttributes(db, year);
  } catch (e) {
    console.error('[evolve/attrs]', e.message);
  }
  try {
    out.profiles = snapshotProfiles(db, year);
  } catch (e) {
    console.error('[evolve/profiles]', e.message);
  }
  try {
    out.relationships = evolveRelationships(db, year);
  } catch (e) {
    console.error('[evolve/rels]', e.message);
  }
  return out;
}
