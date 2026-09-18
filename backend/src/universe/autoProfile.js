import { generate, hashInput } from '../ai/provider.js';
export async function updateDriverProfilesAfterRace(db, weekendId) {
  try {
    const weekend = db.prepare('SELECT rw.id, rw.season_id, s.year, rw.race_name, rw.round_number FROM race_weekends rw JOIN seasons s ON s.id = rw.season_id WHERE rw.id = ?').get(weekendId);
    if (!weekend) return;
    const drivers = db.prepare(`
      SELECT DISTINCT driver_id 
      FROM session_results 
      WHERE race_weekend_id = ? AND session_type = 'race'
    `).all(weekendId);
    const batchSize = 3;
    for (let i = 0; i < drivers.length; i += batchSize) {
      const batch = drivers.slice(i, i + batchSize);
      const contexts = batch.map(d => buildDriverContext(db, d.driver_id, weekend.year));
      const prompt = `You are a professional motorsport journalist updating F1 driver profiles after ${weekend.year} ${weekend.race_name} (Round ${weekend.round_number}).
Update the profiles for the following drivers. Use ONLY the provided data. No hallucinations. Each driver MUST get unique content.
For each driver, provide the following sections separated by exact tags:
<biography>: 2-3 sentence career overview incorporating latest results
<career_summary>: Current season narrative (1-2 sentences)
<personality>: Character trait description based on racing style
<driving_style>: Technical driving description
<strengths>: Top 2-3 strengths
<weaknesses>: 1-2 areas to improve
<media_reputation>: Current media narrative (1 sentence)
<career_chapter>: Where they are in their career arc (e.g., 'The Dominant Champion', 'Rising Star')
<epithet>: A 2-4 word nickname (e.g., 'The Italian Prodigy', 'Mr. Consistency')

Drivers data:
${contexts.map((ctx, idx) => `
[[${idx + 1}]] DRIVER: ${ctx.name}
Current Team: ${ctx.team}
Age: ${ctx.age || 'Unknown'} | Nationality: ${ctx.nationality || 'Unknown'}
Career: ${ctx.wins} wins, ${ctx.podiums} podiums, ${ctx.poles} poles, ${ctx.points} pts
Season ${weekend.year} Standings: P${ctx.standingsPos} (${ctx.seasonPoints} pts, gap to leader: ${ctx.gapToLeader} pts)
Season ${weekend.year} Form: ${ctx.seasonWins} wins, ${ctx.seasonPodiums} podiums, ${ctx.seasonDnfs} DNFs
Recent 3 Races: ${ctx.recentRaces.map(r => `${r.race} (P${r.pos})`).join(', ')}
`).join('\n')}

Format your response EXACTLY like this for each driver:
[[1]]
<biography>...
<career_summary>...
<personality>...
<driving_style>...
<strengths>...
<weaknesses>...
<media_reputation>...
<career_chapter>...
<epithet>...
`;
      const inputHash = hashInput(`driver_profiles_${weekendId}`, JSON.stringify(contexts));
      const refId = parseInt(`1${weekendId}${i}`);
      console.log(`[AutoProfile] Updating driver profiles batch ${i / batchSize + 1}...`);
      const result = await generate(db, {
        kind: 'profile_update',
        refId: refId,
        prompt: prompt,
        inputHash: inputHash,
        maxTokens: 3000,
        temperature: 0.7
      });
      if (!result.cached && result.text) {
        parseAndUpdateDrivers(db, result.text, batch.map(d => d.driver_id));
      }
    }
  } catch (e) {
    console.error('Auto-profile driver update error:', e);
  }
}
function parseAndUpdateDrivers(db, text, driverIds) {
  const blocks = text.split(/\s*\[\[\d+\]\]\s*/).filter(b => b.trim().length > 0);
  const stmt = db.prepare(`
    UPDATE driver_profiles 
    SET biography = ?, career_summary = ?, personality = ?, driving_style = ?, 
        strengths = ?, weaknesses = ?, media_reputation = ?, career_chapter = ?, 
        epithet = ?
    WHERE driver_id = ?
  `);
  for (let i = 0; i < driverIds.length; i++) {
    const block = blocks[i];
    if (!block) continue;
    const extract = tag => {
      const regex = new RegExp(`<${tag}>([\\s\\S]*?)(?:<\\w+>|$)`);
      const match = block.match(regex);
      return match ? match[1].trim() : null;
    };
    stmt.run(extract('biography'), extract('career_summary'), extract('personality'), extract('driving_style'), extract('strengths'), extract('weaknesses'), extract('media_reputation'), extract('career_chapter'), extract('epithet'), driverIds[i]);
  }
}
function buildDriverContext(db, driverId, year) {
  const driver = db.prepare(`SELECT name, nationality, date_of_birth,
    CAST((julianday('now') - julianday(date_of_birth)) / 365.25 AS INTEGER) as age
    FROM drivers WHERE id = ?`).get(driverId) || {};
  const careerStats = db.prepare('SELECT total_wins, total_podiums, total_poles, total_points FROM career_stats_precomputed WHERE driver_id = ?').get(driverId) || {};
  const seasonStats = db.prepare(`
    SELECT SUM(points) as pts, SUM(CASE WHEN finishing_position=1 THEN 1 ELSE 0 END) as wins, 
           SUM(CASE WHEN finishing_position<=3 AND finishing_position IS NOT NULL THEN 1 ELSE 0 END) as pods,
           SUM(CASE WHEN dnf=1 THEN 1 ELSE 0 END) as dnfs
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    WHERE sr.driver_id = ? AND s.year = ? AND sr.session_type = 'race'
  `).get(driverId, year) || {};
  const team = db.prepare(`
    SELECT t.name 
    FROM driver_team_history dth
    JOIN teams t ON t.id = dth.team_id
    WHERE dth.driver_id = ? AND dth.season = ?
  `).get(driverId, year) || {};
  const standings = db.prepare(`
    SELECT driver_id, SUM(points) as pts
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    WHERE s.year = ? AND sr.session_type IN ('race', 'sprint')
    GROUP BY driver_id
    ORDER BY pts DESC
  `).all(year);
  let pos = standings.findIndex(s => s.driver_id === driverId) + 1;
  let leaderPts = standings[0] ? standings[0].pts : 0;
  let myPts = pos > 0 ? standings[pos - 1].pts : 0;
  if (pos === 0) pos = 'N/A';
  const recent = db.prepare(`
    SELECT rw.race_name, sr.finishing_position, sr.dnf
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    WHERE sr.driver_id = ? AND s.year = ? AND sr.session_type = 'race'
    ORDER BY rw.round_number DESC
    LIMIT 3
  `).all(driverId, year);
  return {
    name: driver.name,
    nationality: driver.nationality,
    age: driver.age,
    wins: careerStats.total_wins || 0,
    podiums: careerStats.total_podiums || 0,
    poles: careerStats.total_poles || 0,
    points: careerStats.total_points || 0,
    seasonWins: seasonStats.wins || 0,
    seasonPodiums: seasonStats.pods || 0,
    seasonDnfs: seasonStats.dnfs || 0,
    seasonPoints: seasonStats.pts || 0,
    team: team.name || 'Unknown',
    standingsPos: pos,
    gapToLeader: (leaderPts || 0) - (myPts || 0),
    recentRaces: recent.map(r => ({
      race: r.race_name,
      pos: r.dnf ? 'DNF' : r.finishing_position
    }))
  };
}
export async function updateTeamProfilesAfterRace(db, weekendId) {
  try {
    const weekend = db.prepare('SELECT rw.id, rw.season_id, s.year, rw.race_name, rw.round_number FROM race_weekends rw JOIN seasons s ON s.id = rw.season_id WHERE rw.id = ?').get(weekendId);
    if (!weekend) return;
    const teams = db.prepare(`
      SELECT DISTINCT t.id 
      FROM session_results sr
      JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = ?
      JOIN teams t ON t.id = dth.team_id
      WHERE sr.race_weekend_id = ? AND sr.session_type = 'race'
    `).all(weekend.year, weekendId);
    for (const t of teams) {
      const ctx = buildTeamContext(db, t.id, weekend.year);
      const prompt = `You are a professional motorsport journalist updating F1 team profiles after ${weekend.year} ${weekend.race_name} (Round ${weekend.round_number}).
Update the profile for ${ctx.name}. Use ONLY the provided data. No hallucinations.
Provide the following sections separated by exact tags:
<story>: 2-3 paragraph overarching narrative for the team this season and their current trajectory.
<about>: 1 paragraph general team description.
<epithet>: A 2-4 word nickname (e.g., 'The Prancing Horse', 'The Midfield Scrappers')

Team Data:
Name: ${ctx.name}
Season ${weekend.year} Standings: P${ctx.standingsPos} (${ctx.seasonPoints} pts)
Season Form: ${ctx.wins} wins, ${ctx.podiums} podiums, ${ctx.dnfs} DNFs
Drivers: ${ctx.drivers.map(d => `${d.name} (P${d.pos} in race, ${d.pts} season pts)`).join(', ')}
Attributes: Budget ${ctx.budget}, Aero ${ctx.aero}, Strategy ${ctx.strategy}, Morale ${ctx.morale}

Format your response EXACTLY like this:
<story>...
<about>...
<epithet>...
`;
      const inputHash = hashInput(`team_profiles_${weekendId}_${t.id}`, JSON.stringify(ctx));
      const refId = parseInt(`2${weekendId}${t.id}`);
      console.log(`[AutoProfile] Updating team profile for ${ctx.name}...`);
      const result = await generate(db, {
        kind: 'profile_update',
        refId: refId,
        prompt: prompt,
        inputHash: inputHash,
        maxTokens: 1500,
        temperature: 0.7
      });
      if (!result.cached && result.text) {
        const text = result.text;
        const extract = tag => {
          const regex = new RegExp(`<${tag}>([\\s\\S]*?)(?:<\\w+>|$)`);
          const match = text.match(regex);
          return match ? match[1].trim() : null;
        };
        db.prepare(`
          UPDATE teams SET story = ?, about = ?, epithet = ? WHERE id = ?
        `).run(extract('story'), extract('about'), extract('epithet'), t.id);
      }
    }
  } catch (e) {
    console.error('Auto-profile team update error:', e);
  }
}
function buildTeamContext(db, teamId, year) {
  const team = db.prepare('SELECT name FROM teams WHERE id = ?').get(teamId) || {};
  const attrs = db.prepare('SELECT budget, engineering, aero, strategy, morale FROM team_attributes WHERE team_id = ?').get(teamId) || {};
  const standings = db.prepare(`
    SELECT dth.team_id, SUM(sr.points) as pts
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = s.year
    WHERE s.year = ? AND sr.session_type IN ('race', 'sprint')
    GROUP BY dth.team_id
    ORDER BY pts DESC
  `).all(year);
  let pos = standings.findIndex(s => s.team_id === teamId) + 1;
  let myPts = pos > 0 ? standings[pos - 1].pts : 0;
  if (pos === 0) pos = 'N/A';
  const stats = db.prepare(`
    SELECT SUM(CASE WHEN sr.finishing_position=1 THEN 1 ELSE 0 END) as wins, 
           SUM(CASE WHEN sr.finishing_position<=3 AND sr.finishing_position IS NOT NULL THEN 1 ELSE 0 END) as pods,
           SUM(CASE WHEN sr.dnf=1 THEN 1 ELSE 0 END) as dnfs
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = s.year
    WHERE dth.team_id = ? AND s.year = ? AND sr.session_type = 'race'
  `).get(teamId, year) || {};
  const drivers = db.prepare(`
    SELECT d.name, sr.finishing_position, sr.dnf, 
      (SELECT SUM(points) FROM session_results sr2 JOIN race_weekends rw2 ON rw2.id=sr2.race_weekend_id JOIN seasons s2 ON s2.id=rw2.season_id WHERE sr2.driver_id=d.id AND s2.year=?) as pts
    FROM drivers d
    JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?
    LEFT JOIN session_results sr ON sr.driver_id = d.id AND sr.session_type = 'race' AND sr.race_weekend_id = (SELECT MAX(id) FROM race_weekends WHERE season_id = (SELECT id FROM seasons WHERE year = ?) AND result_locked = 1)
    WHERE dth.team_id = ?
  `).all(year, year, year, teamId);
  return {
    name: team.name,
    budget: attrs.budget,
    aero: attrs.aero,
    strategy: attrs.strategy,
    morale: attrs.morale,
    standingsPos: pos,
    seasonPoints: myPts || 0,
    wins: stats.wins || 0,
    podiums: stats.pods || 0,
    dnfs: stats.dnfs || 0,
    drivers: drivers.map(d => ({
      name: d.name,
      pos: d.dnf ? 'DNF' : d.finishing_position,
      pts: d.pts || 0
    }))
  };
}
export function initAutoProfileHook(db) {
  return function (weekendId) {
    updateDriverProfilesAfterRace(db, weekendId).catch(e => console.error('Auto-profile driver update error:', e));
    updateTeamProfilesAfterRace(db, weekendId).catch(e => console.error('Auto-profile team update error:', e));
  };
}
