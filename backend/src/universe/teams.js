function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}
const pick = (arr, seed) => arr[hash(seed) % arr.length];
function teamHistory(db, teamId) {
  const rows = db.prepare(`
    SELECT s.id sid, s.year,
      COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')),0) points,
      COUNT(*) FILTER (WHERE sr.finishing_position=1 AND sr.session_type='race') wins,
      COUNT(*) FILTER (WHERE sr.finishing_position<=3 AND sr.finishing_position IS NOT NULL AND sr.session_type='race') podiums
    FROM driver_team_history dth
    JOIN seasons s ON s.year = dth.season
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = s.id)
    WHERE dth.team_id = ?
    GROUP BY s.year HAVING COUNT(sr.id) > 0 ORDER BY s.year
  `).all(teamId);
  return rows.map(r => {
    const standings = db.prepare(`
      SELECT dth.team_id, SUM(sr.points) pts FROM driver_team_history dth
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id AND sr.session_type IN ('race','sprint')
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
      WHERE dth.season = ? GROUP BY dth.team_id ORDER BY pts DESC`).all(r.sid, r.year);
    const pos = standings.findIndex(x => Number(x.team_id) === Number(teamId)) + 1;
    return {
      ...r,
      position: pos || 99
    };
  });
}
function teamTitles(db, teamId) {
  return db.prepare(`
    WITH sp AS (
      SELECT rw.season_id, s.year, sr.driver_id, SUM(sr.points) pts,
             COUNT(*) FILTER (WHERE sr.finishing_position=1 AND sr.session_type='race') w
      FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id
      JOIN seasons s ON s.id=rw.season_id
      WHERE s.locked=1 AND sr.session_type IN ('race','sprint')
      GROUP BY rw.season_id, sr.driver_id),
    rk AS (SELECT year, driver_id, ROW_NUMBER() OVER (PARTITION BY season_id ORDER BY pts DESC, w DESC, driver_id) rn FROM sp)
    SELECT rk.year, d.name FROM rk
    JOIN drivers d ON d.id = rk.driver_id
    JOIN driver_team_history dth ON dth.driver_id = rk.driver_id AND dth.season = rk.year
    WHERE rk.rn = 1 AND dth.team_id = ? ORDER BY rk.year
  `).all(teamId);
}
export function generateTeamStory(db, teamId) {
  const team = db.prepare('SELECT * FROM teams WHERE id = ?').get(teamId);
  if (!team) return null;
  const hist = teamHistory(db, teamId);
  if (!hist.length) return team.about ?? null;
  const seed = teamId * 13;
  const totalWins = hist.reduce((s, r) => s + Number(r.wins), 0);
  const titles = teamTitles(db, teamId);
  const best = hist.reduce((b, r) => r.position < (b?.position ?? 99) ? r : b, null);
  const latest = hist[hist.length - 1];
  const ta = db.prepare('SELECT * FROM team_attributes WHERE team_id = ?').get(teamId);
  const drivers = db.prepare(`
    SELECT d.name FROM driver_team_history dth JOIN drivers d ON d.id = dth.driver_id
    WHERE dth.season = (SELECT MAX(season) FROM driver_team_history WHERE team_id = ?) AND dth.team_id = ?
  `).all(teamId, teamId).map(r => r.name);
  const paras = [];
  if (titles.length >= 2) paras.push(pick([`${team.name} are a powerhouse of the Grid26 era — ${titles.length} drivers' World Championships (${titles.map(t => t.year).join(', ')}) and ${totalWins} race wins have made them the benchmark every rival is measured against.`, `Few names carry the weight of ${team.name}. ${titles.length} World Championships and ${totalWins} victories deep, this is a team that does not enter seasons hoping to win — it enters expecting to.`], seed));else if (titles.length === 1) paras.push(pick([`${team.name} tasted the ultimate glory in ${titles[0].year}, when ${titles[0].name} carried them to a drivers' World Championship — the crowning moment of a project with ${totalWins} race wins to its name.`, `A World Championship winner through ${titles[0].name} in ${titles[0].year}, ${team.name} have proven they belong at the very front, ${totalWins} wins and counting.`], seed + 1));else if (totalWins >= 5) paras.push(pick([`${team.name} are a genuine force — ${totalWins} race wins across the Grid26 era mark them as a team knocking hard on the door of a championship.`, `With ${totalWins} victories to their name, ${team.name} have established themselves as regular front-runners, the title the one prize still missing from the trophy cabinet.`], seed + 2));else if (totalWins >= 1) paras.push(`${team.name} have known the taste of victory ${totalWins} time${totalWins === 1 ? '' : 's'}, a team building steadily toward the sport's summit.`);else paras.push(pick([`${team.name} are the plucky fighters of the grid, wringing every point from their machinery and dreaming of the day the results match the effort.`, `${team.name} grind on in the midfield, a team whose ambition outstrips its budget and whose fans keep the faith through the lean years.`], seed + 3));
  const posWord = latest.position <= 2 ? 'right at the front' : latest.position <= 5 ? 'in the thick of the midfield fight' : 'battling in the lower reaches';
  paras.push(pick([`They come into ${latest.year + 1} ${posWord}, having finished P${latest.position} among the constructors last time out with ${drivers.join(' and ')} in the cockpits${ta && Number(ta.performance_delta) < -0.3 ? ' and a car the winter is expected to sharpen further' : ta && Number(ta.performance_delta) > 0.3 ? ', though the whispers suggest the car may have slipped back' : ''}.`, `The current chapter finds ${team.name} ${posWord}: a P${latest.position} constructors' finish, ${drivers.join(' and ')} leading the charge, and a garage that ${ta && Number(ta.morale) >= 80 ? 'is buzzing with belief' : ta && Number(ta.morale) <= 55 ? 'is under real pressure to deliver' : 'keeps its head down and works'}.`], seed + 4));
  return paras.join('\n\n');
}
export function generateTeamSeasonNews(db, completedYear) {
  const season = db.prepare('SELECT id FROM seasons WHERE year = ?').get(completedYear);
  if (!season) return 0;
  const teams = db.prepare(`
    SELECT t.id, t.name, COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')),0) pts,
      COUNT(*) FILTER (WHERE sr.finishing_position=1 AND sr.session_type='race') wins
    FROM teams t JOIN driver_team_history dth ON dth.team_id = t.id AND dth.season = ?
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
    GROUP BY t.id ORDER BY pts DESC
  `).all(completedYear, Number(season.id));
  if (!teams.length) return 0;
  const ins = db.prepare(`
    INSERT INTO universe_events (season, event_type, headline, detail, team_id)
    VALUES (?,?,?,?,?)`);
  db.prepare(`DELETE FROM universe_events WHERE season = ? AND event_type = 'milestone' AND team_id IS NOT NULL`).run(completedYear);
  let n = 0;
  teams.forEach((t, i) => {
    const pos = i + 1;
    const seed = t.id * 7 + completedYear;
    let headline, detail;
    if (pos === 1) {
      headline = `${t.name} crowned ${completedYear} Constructors' Champions`;
      detail = `${t.pts} points and ${t.wins} wins — ${t.name} ruled the ${completedYear} season and lifted the constructors' crown in style.`;
    } else if (pos === 2) {
      headline = `${t.name} fall just short in the ${completedYear} constructors' fight`;
      detail = `Runners-up with ${t.pts} points and ${t.wins} wins — so much to be proud of, and yet the one that got away.`;
    } else if (pos <= 4) {
      headline = pick([`${t.name} bank a solid P${pos} in the ${completedYear} standings`, `${t.name} close out ${completedYear} best of the rest`], seed);
      detail = `${t.pts} points and ${t.wins} win${t.wins === 1 ? '' : 's'} — steady progress, and a platform to build on.`;
    } else if (t.wins > 0) {
      headline = `${t.name}'s ${completedYear}: flashes of brilliance amid the grind`;
      detail = `P${pos} in the constructors' with ${t.wins} win${t.wins === 1 ? '' : 's'} — proof the potential is there when it all clicks.`;
    } else {
      headline = pick([`${t.name} endure a difficult ${completedYear} campaign`, `${t.name} left to regroup after a tough ${completedYear}`], seed);
      detail = `P${pos} and ${t.pts} points — a season to learn from, with the fans owed a response.`;
    }
    ins.run(completedYear, 'milestone', headline, detail, Number(t.id));
    n++;
  });
  return n;
}
export function refreshAllTeamStories(db) {
  const teams = db.prepare(`
    SELECT t.id FROM teams t
    LEFT JOIN team_attributes ta ON ta.team_id = t.id
    WHERE COALESCE(ta.status, 'active') != 'eliminated'`).all();
  let n = 0;
  for (const t of teams) {
    const story = generateTeamStory(db, Number(t.id));
    if (story) {
      db.prepare('UPDATE teams SET story = ? WHERE id = ?').run(story, Number(t.id));
      n++;
    }
  }
  return n;
}
