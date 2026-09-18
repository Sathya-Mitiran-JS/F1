import { ensureRelationship, adjustRelationship } from './evolution.js';
import { contractRumourNews } from './contracts.js';
export const SOURCES = {
  formula1: {
    name: 'Formula1.com',
    tone: 'official'
  },
  espn: {
    name: 'ESPN F1',
    tone: 'business'
  },
  sky: {
    name: 'Sky Sports F1',
    tone: 'drama'
  },
  motorsport: {
    name: 'Motorsport.com',
    tone: 'technical'
  },
  tabloid: {
    name: 'The Paddock Insider',
    tone: 'gossip'
  }
};
const WETTISH = new Set(['wet', 'heavy_rain', 'light_rain', 'mixed', 'changing', 'extreme']);
const weatherWord = w => w === 'extreme' ? 'extreme-weather' : w === 'heavy_rain' || w === 'wet' ? 'rain-soaked' : w === 'light_rain' ? 'drizzle-affected' : w === 'mixed' || w === 'changing' ? 'wet-dry' : '';
const pick = (arr, seedNum) => arr[Math.abs(seedNum) % arr.length];
export function generateNewsForWeekend(db, weekendId) {
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const epithetOf = id => get('SELECT epithet FROM driver_profiles WHERE driver_id = ?', id)?.epithet || null;
  const w = get(`
    SELECT rw.*, s.year, t.name AS track_name, t.country,
      (SELECT COUNT(*) FROM race_weekends WHERE season_id = rw.season_id) AS total_rounds
    FROM race_weekends rw JOIN seasons s ON s.id = rw.season_id JOIN tracks t ON t.id = rw.track_id
    WHERE rw.id = ?`, weekendId);
  if (!w) return [];
  const results = all(`
    SELECT sr.finishing_position fp, sr.grid_position gp, sr.points, sr.dnf, sr.dnf_reason,
           sr.fastest_lap fl, sr.grand_slam gs,
           d.id AS driver_id, d.name, t.id AS team_id, t.name AS team
    FROM session_results sr
    JOIN drivers d ON d.id = sr.driver_id
    LEFT JOIN driver_team_history dth ON dth.driver_id = d.id AND dth.season = ?
    LEFT JOIN teams t ON t.id = dth.team_id
    WHERE sr.race_weekend_id = ? AND sr.session_type = 'race'
    ORDER BY CASE WHEN sr.finishing_position IS NULL THEN 999 ELSE sr.finishing_position END
  `, w.year, weekendId);
  if (!results.length) return [];
  const winner = results.find(r => r.fp === 1);
  const p2 = results.find(r => r.fp === 2);
  const dnfs = results.filter(r => r.dnf);
  const standings = all(`
    SELECT d.id, d.name, COALESCE(SUM(sr.points),0) pts
    FROM driver_team_history dth JOIN drivers d ON d.id = dth.driver_id
    LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id AND sr.session_type IN ('race','sprint')
      AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ? AND round_number <= ?)
    WHERE dth.season = ? GROUP BY d.id ORDER BY pts DESC
  `, Number(w.season_id), Number(w.round_number), w.year);
  const leader = standings[0],
    second = standings[1];
  const gap = leader && second ? Number(leader.pts) - Number(second.pts) : 0;
  const roundsLeft = Number(w.total_rounds) - Number(w.round_number);
  const clinched = roundsLeft >= 0 && gap > roundsLeft * 26;
  db.prepare('DELETE FROM news WHERE race_weekend_id = ? AND is_manual_rel = 0').run(weekendId);
  const ins = db.prepare(`
    INSERT INTO news (season, round_number, race_weekend_id, source, category, headline, summary, importance, drivers_json, team_id)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `);
  const publish = (source, category, headline, summary, importance, driverIds = [], teamId = null) => {
    ins.run(w.year, Number(w.round_number), weekendId, source, category, headline, summary, importance, JSON.stringify(driverIds), teamId);
    return {
      source,
      category,
      headline,
      importance
    };
  };
  const published = [];
  const seed = Number(weekendId);
  const notes = (w.race_notes ?? '').trim();
  const ww = weatherWord(w.weather);
  if (winner) {
    const streak = Number(get(`
      SELECT COUNT(*) n FROM (
        SELECT sr.driver_id, ROW_NUMBER() OVER (ORDER BY rw.round_number DESC) rn
        FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        WHERE rw.season_id = ? AND rw.round_number <= ? AND sr.finishing_position = 1 AND sr.session_type='race')
      WHERE driver_id = ? AND rn <= 10
    `, Number(w.season_id), Number(w.round_number), winner.driver_id)?.n ?? 0);
    const recentWinners = all(`
      SELECT sr.driver_id FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      WHERE rw.season_id = ? AND rw.round_number <= ? AND sr.finishing_position = 1 AND sr.session_type='race'
      ORDER BY rw.round_number DESC LIMIT 10`, Number(w.season_id), Number(w.round_number));
    let run = 0;
    for (const r of recentWinners) {
      if (Number(r.driver_id) === Number(winner.driver_id)) run++;else break;
    }
    const fromBack = winner.gp != null && winner.gp >= 10;
    const gs = winner.gs;
    const headline = clinched && Number(leader?.id) === Number(winner.driver_id) ? pick([`${winner.name} crowned World Champion with victory at the ${w.race_name}`, `Job done: ${winner.name} seals the title in style at the ${w.race_name}`, `${winner.name} is the ${w.year} World Champion after ${w.race_name} triumph`], seed) : gs ? pick([`Perfection: ${winner.name} completes a Grand Slam at the ${w.race_name}`, `${winner.name} leads every lap for a flawless ${w.race_name} Grand Slam`], seed) : fromBack ? pick([`${winner.name} storms from P${winner.gp} to win ${ww ? ww + ' ' : ''}${w.race_name}`, `Charge of the day: ${winner.name} conquers the ${w.race_name} from P${winner.gp}`, `From P${winner.gp} to P1 — ${winner.name} produces a ${w.race_name} classic`], seed) : run >= 3 ? pick([`${winner.name} makes it ${run} in a row at the ${w.race_name}`, `Unstoppable: ${run} straight for ${winner.name} after the ${w.race_name}`, `${winner.name} extends the winning streak to ${run} at the ${w.race_name}`], seed) : (() => {
      const ep = epithetOf(winner.driver_id);
      const opts = [`${winner.name} ${pick(['wins', 'controls', 'takes', 'masters', 'conquers'], seed + 1)} ${ww ? 'chaotic ' : ''}${w.race_name}`, `${winner.name} takes the spoils at a ${ww ? ww + ' ' : ''}${w.race_name}`, `Victory for ${winner.name} at the ${w.race_name}`];
      if (ep) opts.push(`${ep} strikes again: ${winner.name} wins the ${w.race_name}`, `${winner.name} — ${ep.toLowerCase()} — delivers at the ${w.race_name}`);
      return pick(opts, seed + 2);
    })();
    published.push(publish('formula1', 'race_report', headline, `${winner.name} (${winner.team}) won round ${w.round_number} from P${winner.gp ?? '?'} on the grid` + `${p2 ? `, ahead of ${p2.name}` : ''}${dnfs.length ? `. ${dnfs.length} retirement${dnfs.length > 1 ? 's' : ''}.` : '.'}` + (notes ? ` Race notes: ${notes.slice(0, 180)}` : ''), clinched ? 5 : fromBack || run >= 3 ? 4 : 3, [winner.driver_id, p2?.driver_id].filter(Boolean), winner.team_id));
  }
  if (leader && second) {
    const winnerIsLeader = winner && Number(leader.id) === Number(winner.driver_id);
    published.push(publish('espn', 'championship', clinched ? `${leader.name} seals the title — the ${w.year} championship is over` : winnerIsLeader ? `${leader.name} tightens grip on the championship — lead now ${gap} points` : `Championship pressure builds: ${leader.name}'s lead ${gap <= 25 ? 'shrinks to' : 'stands at'} ${gap} points`, `After round ${w.round_number} of ${w.total_rounds}: ${leader.name} ${leader.pts} pts, ${second.name} ${second.pts} pts. ${roundsLeft} round${roundsLeft === 1 ? '' : 's'} remain.`, clinched ? 5 : gap <= 15 ? 4 : 2, [Number(leader.id), Number(second.id)]));
  }
  const hotPairs = all(`
    SELECT dr.*, da.name an, dbb.name bn FROM driver_relationships dr
    JOIN drivers da ON da.id = dr.driver_a_id JOIN drivers dbb ON dbb.id = dr.driver_b_id
    WHERE dr.tension >= 55 ORDER BY dr.tension DESC LIMIT 3
  `);
  const inRace = new Set(results.map(r => Number(r.driver_id)));
  const hot = hotPairs.find(p => inRace.has(Number(p.driver_a_id)) && inRace.has(Number(p.driver_b_id)));
  if (hot) {
    const ra = results.find(r => Number(r.driver_id) === Number(hot.driver_a_id));
    const rb = results.find(r => Number(r.driver_id) === Number(hot.driver_b_id));
    const closeBattle = ra && rb && !ra.dnf && !rb.dnf && Math.abs((ra.fp ?? 99) - (rb.fp ?? 99)) <= 2;
    if (closeBattle || Number(hot.tension) >= 70) {
      published.push(publish('sky', 'rivalry', closeBattle ? `${hot.an} vs ${hot.bn}: wheel-to-wheel again at the ${w.race_name}` : `The ${hot.an}–${hot.bn} tension is reaching boiling point`, closeBattle ? `They finished P${ra.fp} and P${rb.fp}, separated by ${Math.abs(ra.fp - rb.fp)} position${Math.abs(ra.fp - rb.fp) === 1 ? '' : 's'}. Relationship tension: ${hot.tension}/100.` : `Paddock sources describe the atmosphere as strained. Tension rating: ${hot.tension}/100 — and rising.`, closeBattle ? 4 : 3, [Number(hot.driver_a_id), Number(hot.driver_b_id)]));
      adjustRelationship(db, Number(hot.id), {
        tension: +2
      }, `Sky Sports coverage amplified the rivalry after the ${w.race_name}`, w.year, Number(w.round_number));
    }
  }
  let simD = null;
  try {
    simD = w.sim_details ? JSON.parse(w.sim_details) : null;
  } catch {}
  const teamOneTwo = winner && p2 && winner.team_id && winner.team_id === p2.team_id;
  if (teamOneTwo || simD?.strategy_notes?.length) {
    published.push(publish('motorsport', 'technical', teamOneTwo ? `Technical analysis: how ${winner.team} locked out the ${w.race_name}` : `Strategy breakdown: the calls that decided the ${w.race_name}`, teamOneTwo ? `${winner.team} delivered a 1-2 with ${winner.name} ahead of ${p2.name} — race pace and execution both a class apart.` : `Key strategic moments: ${simD.strategy_notes.join('; ')}.`, teamOneTwo ? 3 : 2, teamOneTwo ? [winner.driver_id, p2.driver_id] : [], teamOneTwo ? winner.team_id : null));
  }
  const teamPairs = {};
  for (const r of results) if (r.team_id) (teamPairs[r.team_id] ??= []).push(r);
  const strainedGarage = Object.values(teamPairs).find(pair => pair.length === 2 && !pair[0].dnf && !pair[1].dnf && pair[0].fp <= 3 && pair[1].fp - pair[0].fp >= 8);
  const bigCrash = dnfs.find(d => /rash|ollision|ccident/i.test(d.dnf_reason ?? '') && d.gp != null && d.gp <= 6);
  if (strainedGarage) {
    const [star, strugg] = strainedGarage;
    published.push(publish('tabloid', 'controversy', `Is the ${star.team} garage beginning to crack?`, `${star.name} took P${star.fp} while ${strugg.name} trailed home P${strugg.fp}. Insiders whisper that patience on the other side of the garage is wearing thin.`, 2, [star.driver_id, strugg.driver_id], star.team_id));
    const rel = ensureRelationship(db, Number(star.driver_id), Number(strugg.driver_id), 'teammate_chemistry', {
      description: `Teammates at ${star.team}`,
      since: w.year
    });
    adjustRelationship(db, Number(rel.id), {
      tension: +3,
      chemistry: -2
    }, `Tabloid story after the ${w.race_name}: "${star.team} garage cracking?"`, w.year, Number(w.round_number));
  } else if (bigCrash) {
    published.push(publish('tabloid', 'controversy', `${bigCrash.name}'s ${w.race_name} disaster raises questions`, `Out of the race from P${bigCrash.gp} on the grid (${bigCrash.dnf_reason}). The vultures are circling — every big name is one bad month from a crisis headline.`, 2, [bigCrash.driver_id]));
  }
  const records = all(`
    SELECT headline, detail, driver_id FROM race_highlights
    WHERE race_weekend_id = ? AND category IN ('milestone_win','grand_slam','back_of_grid_win','milestone_podium')
    LIMIT 2`, weekendId);
  for (const rec of records) {
    published.push(publish('formula1', 'record', rec.headline, rec.detail, 5, rec.driver_id ? [Number(rec.driver_id)] : []));
  }
  if (winner && WETTISH.has(w.weather)) {
    published.push(publish('sky', 'driver_spotlight', pick([`${winner.name} delivers a masterful drive in the ${ww || 'wet'} conditions`, `Rain dance: ${winner.name} rules the ${ww || 'wet'} at the ${w.race_name}`, `${winner.name} walks on water in the ${w.race_name} deluge`], seed + 9), `Rain rewards the brave — ${winner.name}'s stock as a bad-weather driver just rose again.`, 3, [winner.driver_id]));
  }
  const mover = results.filter(r => !r.dnf && r.gp && r.fp && r.fp > 3).map(r => ({
    ...r,
    gained: r.gp - r.fp
  })).sort((a, b) => b.gained - a.gained)[0];
  if (mover && mover.gained >= 5) {
    published.push(publish('motorsport', 'driver_spotlight', pick([`Drive of the day: ${mover.name} carves from P${mover.gp} to P${mover.fp}`, `${mover.name} the unsung hero of the ${w.race_name}, up ${mover.gained} places`, `Quietly brilliant: ${mover.name} gains ${mover.gained} spots at the ${w.race_name}`], seed + 11), `${mover.name} climbed ${mover.gained} positions to P${mover.fp} — the sort of gritty midfield drive that wins a driver new admirers.`, 3, [mover.driver_id], mover.team_id));
  }
  const p3 = results.find(r => r.fp === 3);
  const gossip = [p3 && {
    h: `${p3.name} back on the rostrum — is a corner being turned?`,
    cat: 'driver_spotlight',
    d: `A P3 at the ${w.race_name} has the paddock reassessing ${p3.name}'s season.`,
    ids: [p3.driver_id],
    src: 'espn'
  }, dnfs.length >= 4 && {
    h: `Carnage at the ${w.race_name}: ${dnfs.length} cars fail to finish`,
    cat: 'race_report',
    d: `A brutal afternoon of attrition — ${dnfs.map(x => x.name).slice(0, 4).join(', ')} all among the casualties.`,
    ids: dnfs.slice(0, 3).map(x => x.driver_id),
    src: 'sky'
  }, winner && p2 && Math.abs(winner.points ?? 0) >= 0 && !teamOneTwo && {
    h: `${winner.name} holds off ${p2.name} in ${w.race_name} thriller`,
    cat: 'race_report',
    d: `The lead pair traded blows all afternoon before ${winner.name} prevailed.`,
    ids: [winner.driver_id, p2.driver_id],
    src: 'sky'
  }].filter(Boolean);
  const g = gossip.length ? gossip[Math.abs(seed + 13) % gossip.length] : null;
  if (g) published.push(publish(g.src, g.cat, g.h, g.d, 2, g.ids.filter(Boolean)));
  if (Number(w.round_number) === Math.max(1, Number(w.total_rounds) - 4)) {
    try {
      db.prepare(`DELETE FROM news WHERE season = ? AND category = 'transfer_rumor' AND race_weekend_id IS NULL`).run(w.year);
      contractRumourNews(db, w.year);
    } catch (e) {
      console.error('[contract-rumour]', e.message);
    }
  }
  return published;
}
export function publishEventNews(db, {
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
