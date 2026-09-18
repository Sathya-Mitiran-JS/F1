const RACE_SESSIONS = "('race','sprint')";
export function computeSeasonComebacks(db, seasonId) {
  const all = (q, ...p) => db.prepare(q).all(...p);
  const rounds = all('SELECT id, round_number FROM race_weekends WHERE season_id = ? ORDER BY round_number', Number(seasonId));
  if (rounds.length < 3) return [];
  const cum = {};
  const deepest = {};
  let lastRoundPlayed = 0;
  for (const rw of rounds) {
    const results = all(`SELECT driver_id, points FROM session_results
       WHERE race_weekend_id = ? AND session_type IN ${RACE_SESSIONS}`, Number(rw.id));
    if (!results.length) continue;
    lastRoundPlayed = rw.round_number;
    for (const r of results) {
      const did = Number(r.driver_id);
      cum[did] = (cum[did] ?? 0) + Number(r.points);
    }
    const standings = Object.entries(cum).sort((a, b) => b[1] - a[1]);
    const leaderPts = standings[0][1];
    standings.forEach(([didStr, pts], i) => {
      const did = Number(didStr);
      const deficit = leaderPts - pts;
      if (deficit > (deepest[did]?.deficit ?? -1)) {
        deepest[did] = {
          deficit,
          round: rw.round_number,
          rankAtLow: i + 1
        };
      }
    });
  }
  const finalStandings = Object.entries(cum).sort((a, b) => b[1] - a[1]);
  if (!finalStandings.length) return [];
  const championId = Number(finalStandings[0][0]);
  const championPts = finalStandings[0][1];
  return finalStandings.map(([didStr, pts], i) => {
    const did = Number(didStr);
    const low = deepest[did] ?? {
      deficit: 0,
      round: 0,
      rankAtLow: i + 1
    };
    const finalGap = championPts - pts;
    const finalRank = i + 1;
    const complete = !!db.prepare('SELECT locked FROM seasons WHERE id=?').get(Number(seasonId))?.locked;
    const wonTitle = complete && did === championId;
    const recovered = Math.max(0, low.deficit - finalGap);
    return {
      driver_id: did,
      season_id: Number(seasonId),
      max_deficit: low.deficit,
      deficit_round: low.round,
      rank_at_low: low.rankAtLow,
      final_gap: finalGap,
      final_rank: finalRank,
      won_title: wonTitle,
      season_complete: complete,
      recovered,
      rounds_played: lastRoundPlayed,
      total_rounds: rounds.length
    };
  });
}
function qualifies(c) {
  if (c.won_title) return c.max_deficit >= 15;
  return c.recovered >= 25 && c.final_rank <= 4;
}
function describe(c, year, driverName) {
  if (!c.season_complete) return `Recovered ${c.recovered} points of a ${c.max_deficit}-point deficit and now sits P${c.final_rank} in the ongoing ${year} championship`;
  const ord = n => n === 1 ? 'the title' : n === 2 ? 'runner-up' : n === 3 ? 'third' : `P${n}`;
  if (c.won_title) {
    return `Overturned a ${c.max_deficit}-point championship deficit to be crowned ${year} champion`;
  }
  const from = c.rank_at_low >= 6 ? `from P${c.rank_at_low} and ${c.max_deficit} points down after round ${c.deficit_round}` : `from ${c.max_deficit} points adrift after round ${c.deficit_round}`;
  const to = c.final_rank === 2 ? `to finish runner-up, ${c.final_gap} shy of the crown` : `to finish ${ord(c.final_rank)}`;
  return `Stormed back ${from} ${to}`;
}
export function biggestComebackOfSeason(db, seasonId) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const rows = computeSeasonComebacks(db, seasonId).filter(qualifies);
  if (!rows.length) return null;
  rows.sort((a, b) => b.recovered - a.recovered || b.max_deficit - a.max_deficit);
  const c = rows[0];
  const year = get('SELECT year FROM seasons WHERE id = ?', Number(seasonId))?.year;
  const name = get('SELECT name FROM drivers WHERE id = ?', c.driver_id)?.name;
  return {
    ...c,
    year,
    driver: name,
    detail: describe(c, year, name)
  };
}
export function allComebacks(db) {
  const all = (q, ...p) => db.prepare(q).all(...p);
  const get = (q, ...p) => db.prepare(q).get(...p);
  const seasons = all('SELECT id, year FROM seasons ORDER BY year');
  const out = [];
  for (const s of seasons) {
    for (const c of computeSeasonComebacks(db, s.id).filter(qualifies)) {
      const name = get('SELECT name FROM drivers WHERE id = ?', c.driver_id)?.name;
      out.push({
        driver: name,
        driver_id: c.driver_id,
        season: s.year,
        deficit: c.max_deficit,
        recovered: c.recovered,
        won_title: c.won_title,
        final_rank: c.final_rank,
        final_gap: c.final_gap,
        detail: describe(c, s.year, name),
        source: 'grid26'
      });
    }
  }
  return out.sort((a, b) => b.recovered - a.recovered || b.deficit - a.deficit);
}
export function driverBestComeback(db, driverId) {
  const all = (q, ...p) => db.prepare(q).all(...p);
  const get = (q, ...p) => db.prepare(q).get(...p);
  const seasons = all('SELECT id, year FROM seasons ORDER BY year');
  let best = null;
  for (const s of seasons) {
    const mine = computeSeasonComebacks(db, s.id).find(c => c.driver_id === Number(driverId));
    if (!mine || !qualifies(mine)) continue;
    if (!best || mine.recovered > best.recovered) {
      best = {
        ...mine,
        year: s.year
      };
    }
  }
  if (!best) return null;
  const name = get('SELECT name FROM drivers WHERE id = ?', Number(driverId))?.name;
  return {
    ...best,
    detail: describe(best, best.year, name)
  };
}
export function generateComebackNews(db) {
  const all = (q, ...p) => db.prepare(q).all(...p);
  const get = (q, ...p) => db.prepare(q).get(...p);
  db.prepare("DELETE FROM news WHERE category = 'comeback'").run();
  const insert = db.prepare(`
    INSERT INTO news (season, round_number, race_weekend_id, source, category, headline, summary, importance, drivers_json, is_manual_rel)
    VALUES (?,?,?,?,?,?,?,?,?,0)
  `);
  let inserted = 0;
  for (const s of all('SELECT id, year FROM seasons ORDER BY year')) {
    const c = biggestComebackOfSeason(db, s.id);
    if (!c) continue;
    const finalWeekend = get(`
      SELECT rw.id, rw.round_number FROM race_weekends rw
      WHERE rw.season_id = ? AND EXISTS (
        SELECT 1 FROM session_results sr WHERE sr.race_weekend_id = rw.id AND sr.session_type = 'race')
      ORDER BY rw.round_number DESC LIMIT 1`, Number(s.id));
    if (!finalWeekend) continue;
    const headline = c.won_title ? `From the canvas to the crown: ${c.driver}'s ${c.year} title comeback` : `The charge of ${c.year}: ${c.driver} claws back from ${c.max_deficit} down`;
    const lowSpot = c.rank_at_low >= 6 ? `Languishing in P${c.rank_at_low} and ${c.max_deficit} points behind the championship leader` : `${c.max_deficit} points behind the championship leader`;
    const body = c.won_title ? `${c.driver} looked out of it — ${c.max_deficit} points down after round ${c.deficit_round} of the ${c.year} season — before authoring one of the great championship turnarounds. The deficit didn't just shrink; it evaporated, and by the time the chequered flag fell on the year, ${c.driver} stood alone as champion. Comebacks like this are why they never stop racing until the maths says they must.` : `Write ${c.driver} off at your peril. ${lowSpot} after round ${c.deficit_round}, the ${c.year} season looked like a lost cause. What followed was the recovery drive of the year: race after race of relentless points, a ${c.recovered}-point swing hauled back, and a final-round finish just ${c.final_gap} ${c.final_gap === 1 ? 'point' : 'points'} shy of the title. The championship table will remember P${c.final_rank}. Anyone who watched it unfold will remember the fight.`;
    insert.run(s.year, finalWeekend.round_number, finalWeekend.id, 'espn', 'comeback', headline, body, 5, JSON.stringify([c.driver_id]));
    inserted++;
  }
  return inserted;
}
