import { checkContract } from './contractGuard.js';
import { isDriverProtected } from './negotiations.js';
function publishEventNews(db, {
  season,
  source = 'formula1',
  category,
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
const clampSalary = v => Math.max(1, Math.round(v * 10) / 10);
function career(db, driverId) {
  const c = db.prepare('SELECT world_championships wc, total_wins w, total_points pts, total_podiums pod FROM career_stats_precomputed WHERE driver_id = ?').get(driverId) ?? {};
  return {
    wc: Number(c.wc ?? 0),
    wins: Number(c.w ?? 0),
    pts: Number(c.pts ?? 0),
    pods: Number(c.pod ?? 0)
  };
}
function lastSeasonForm(db, driverId, completedYear) {
  const row = db.prepare(`
    SELECT SUM(points) pts, SUM(CASE WHEN finishing_position=1 THEN 1 ELSE 0 END) wins
    FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN seasons s ON s.id = rw.season_id
    WHERE sr.driver_id = ? AND s.year = ? AND sr.session_type IN ('race','sprint')
  `).get(driverId, completedYear) ?? {};
  const standings = db.prepare(`
    SELECT driver_id, SUM(points) pts FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN seasons s ON s.id = rw.season_id
    WHERE s.year = ? AND sr.session_type IN ('race','sprint') GROUP BY driver_id ORDER BY pts DESC
  `).all(completedYear);
  const pos = standings.findIndex(r => Number(r.driver_id) === Number(driverId)) + 1;
  return {
    pts: Number(row.pts ?? 0),
    wins: Number(row.wins ?? 0),
    position: pos > 0 ? pos : null
  };
}
export function renewContractsForSeason(db, year) {
  const completedYear = year - 1;
  const grid = db.prepare('SELECT driver_id, team_id FROM driver_team_history WHERE season = ?').all(year);
  const signings = [];
  for (const g of grid) {
    const active = db.prepare(`
      SELECT 1 FROM driver_contracts WHERE driver_id = ? AND status = 'active'
        AND start_season <= ? AND end_season >= ?`).get(g.driver_id, year, year);
    if (active) continue;
    const c = career(db, g.driver_id);
    const form = lastSeasonForm(db, g.driver_id, completedYear);
    const p = isDriverProtected(db, g.driver_id, completedYear);
    const len = p.protected ? p.isChampion ? 4 : 3 : c.wc >= 1 ? 3 : c.wins >= 15 ? 3 : c.wins >= 5 ? 2 : 1 + Number(g.driver_id) % 2;
    const salary = clampSalary(3 + c.wc * 12 + Math.min(c.wins, 50) * 0.55 + c.pts / 450 + (form.position && form.position <= 3 ? 6 : form.position && form.position <= 6 ? 2 : 0) + form.wins * 1.2);
    const chk = checkContract(db, {
      driverId: g.driver_id,
      startSeason: year,
      endSeason: year + len,
      salaryM: salary,
      source: 'renewContracts'
    });
    if (!chk.ok) continue;
    const safeSalary = chk.salaryM;
    db.prepare(`UPDATE driver_contracts SET status = 'expired' WHERE driver_id = ? AND status = 'active'`).run(g.driver_id);
    db.prepare(`
      INSERT INTO driver_contracts (driver_id, team_id, start_season, end_season, role, status, salary_m)
      VALUES (?,?,?,?, 'driver', 'active', ?)
      ON CONFLICT(driver_id, start_season) DO UPDATE SET
        team_id = excluded.team_id, end_season = excluded.end_season,
        status = 'active', salary_m = excluded.salary_m
    `).run(g.driver_id, g.team_id, year, year + len, safeSalary);
    signings.push({
      driver_id: Number(g.driver_id),
      team_id: Number(g.team_id),
      len,
      salary: safeSalary,
      form,
      career: c
    });
  }
  return signings;
}
export function publishContractNews(db, year, signings) {
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  for (const s of signings) {
    const driver = get('SELECT name FROM drivers WHERE id = ?', s.driver_id)?.name;
    const team = get('SELECT name FROM teams WHERE id = ?', s.team_id)?.name;
    if (!driver || !team) continue;
    const champion = s.career.wc >= 1;
    const contender = s.form.position && s.form.position <= 3;
    const to = year + s.len;
    let headline, summary, source, importance;
    if (champion && contender) {
      source = 'formula1';
      importance = 4;
      headline = `${team} tie down ${driver} in a landmark deal through ${to}`;
      summary = `Fresh off a title-calibre campaign, the World Champion commits to ${team} on a reported $${s.salary}M-a-year package — the cornerstone of the project.`;
    } else if (contender) {
      source = 'sky';
      importance = 3;
      headline = `${driver} rewarded with a bumper ${team} extension to ${to}`;
      summary = `A breakout season has earned ${driver} a lucrative new deal worth around $${s.salary}M a year. The paddock had circled — ${team} moved first.`;
    } else if (s.len === 1) {
      source = 'tabloid';
      importance = 2;
      headline = `${driver} handed a make-or-break one-year ${team} lifeline`;
      summary = `No long-term security here — just twelve months to prove the doubters wrong or be shown the door. The pressure is on from lap one.`;
    } else {
      source = 'espn';
      importance = 2;
      headline = `${driver} stays put: new ${team} deal runs to ${to}`;
      summary = `${team} confirm ${driver} on a ${s.len}-year agreement worth a reported $${s.salary}M annually. Continuity over fireworks.`;
    }
    publishEventNews(db, {
      season: year,
      source,
      category: 'transfer_rumor',
      headline,
      summary,
      importance,
      driverIds: [s.driver_id],
      teamId: s.team_id
    });
  }
}
export function contractRumourNews(db, year) {
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  const finalYearDeals = db.prepare(`
    SELECT dc.driver_id, dc.team_id, d.name driver, t.name team
    FROM driver_contracts dc JOIN drivers d ON d.id = dc.driver_id JOIN teams t ON t.id = dc.team_id
    WHERE dc.status = 'active' AND dc.end_season = ?`).all(year);
  const published = [];
  for (const c of finalYearDeals) {
    const form = lastSeasonForm(db, c.driver_id, year);
    const pop = Number(get('SELECT fan_popularity FROM driver_profiles WHERE driver_id = ?', c.driver_id)?.fan_popularity ?? 50);
    const p = isDriverProtected(db, c.driver_id, year - 1);
    if (p.protected) {
      publishEventNews(db, {
        season: year,
        source: 'tabloid',
        category: 'transfer_rumor',
        headline: `Unshakeable: ${c.team} and ${c.driver} untouchable after championship form`,
        summary: `With his deal up at the end of the year and the form book glowing, rival principals don't even dare to circle ${c.driver}. ${c.team} has him locked down tight.`,
        importance: 3,
        driverIds: [c.driver_id],
        teamId: c.team_id
      });
      published.push(c.driver);
    } else if (form.position && form.position <= 4) {
      publishEventNews(db, {
        season: year,
        source: 'tabloid',
        category: 'transfer_rumor',
        headline: `Silly-season heats up: is ${c.driver} being courted away from ${c.team}?`,
        summary: `With his deal up at the end of the year and the form book glowing, rival principals are said to be circling ${c.driver}. ${c.team} insist he isn't going anywhere.`,
        importance: 3,
        driverIds: [c.driver_id],
        teamId: c.team_id
      });
      published.push(c.driver);
    } else if (form.position && form.position >= 14) {
      publishEventNews(db, {
        season: year,
        source: 'tabloid',
        category: 'transfer_rumor',
        headline: `${c.driver}'s ${c.team} seat under threat as contract talks stall`,
        summary: `A quiet season and an expiring contract are a dangerous combination. The paddock rumour mill has already begun pairing the seat with hungrier names.`,
        importance: 2,
        driverIds: [c.driver_id],
        teamId: c.team_id
      });
      published.push(c.driver);
    }
  }
  return published;
}
