import { queueLatestSocial, remoteSocialEnabled } from '../universe/social-conversations.js';
import { Router } from 'express';
import { computeGoatIndex, computeLegacy, driverArchetype, scanAchievements, eraComparison, ensureLegendsSeeded, HOF_CRITERIA, hofEligibility } from '../universe/legacy.js';
import { generateNewsForWeekend, SOURCES } from '../universe/news.js';
import { resetAndReplayPerception } from '../universe/perception.js';
import { resetAndReplayAttributes, snapshotProfiles } from '../universe/evolution.js';
import { autoInductHallOfFame, reconcileHallOfFame } from '../universe/legacy.js';
import { renewContractsForSeason, publishContractNews } from '../universe/contracts.js';
import { generateTeamSeasonNews, refreshAllTeamStories } from '../universe/teams.js';
import { driverBestComeback, generateComebackNews, allComebacks } from '../universe/comebacks.js';
import { driverSocialResponse, generateDriverSocialFeed, generateGridSocialFeed } from '../universe/social.js';
import { getOffers, evaluateCounter, executeSigning } from '../universe/negotiations.js';
import { seedProspects, listProspects, promoteProspect, getProspectDeal, evaluateProspectOffer } from '../universe/prospects.js';
import { seedExpansionCandidates, listExpansionCandidates, evaluateExpansionOffer, admitTeam } from '../universe/expansion.js';
import { generateFiaBulletins, listFiaBulletins } from '../universe/fia.js';
import { generateTeamEpithets, resetTeamEpithets } from '../universe/teamIdentity.js';
import { seedSponsors } from '../universe/extras.js';
import { seedTeamStaff, persistDynasties } from '../universe/expansion2.js';
import { buildRaceTelemetry } from '../universe/telemetry.js';
import { predictPodium } from '../universe/predictions.js';
const parseJson = (s, fb = null) => {
  try {
    return s ? JSON.parse(s) : fb;
  } catch {
    return fb;
  }
};
export function museumRouter(db) {
  const router = Router();
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  ensureLegendsSeeded(db);
  router.get('/api/news', (req, res) => {
    const {
      season,
      source,
      category,
      limit = 60
    } = req.query;
    const conds = [],
      args = [];
    if (season) {
      conds.push('n.season = ?');
      args.push(Number(season));
    }
    if (source) {
      conds.push('n.source = ?');
      args.push(String(source));
    }
    if (category) {
      conds.push('n.category = ?');
      args.push(String(category));
    }
    const rows = all(`
      SELECT n.*, t.name AS team_name, rw.race_name
      FROM news n
      LEFT JOIN teams t ON t.id = n.team_id
      LEFT JOIN race_weekends rw ON rw.id = n.race_weekend_id
      ${conds.length ? 'WHERE ' + conds.join(' AND ') : ''}
      ORDER BY n.id DESC LIMIT ?
    `, ...args, Math.min(Number(limit), 200));
    res.json(rows.map(r => ({
      ...r,
      source_name: SOURCES[r.source]?.name ?? r.source,
      drivers: parseJson(r.drivers_json, []).map(id => get('SELECT id, name FROM drivers WHERE id = ?', id)).filter(Boolean)
    })));
  });
  router.post('/api/news/weekend/:id', (req, res) => {
    try {
      res.json({
        ok: true,
        published: generateNewsForWeekend(db, parseInt(req.params.id, 10))
      });
    } catch (e) {
      res.status(400).json({
        error: e.message
      });
    }
  });
  router.get('/api/goat', (_req, res) => {
    res.json(computeGoatIndex(db));
  });
  router.get('/api/stats/eras', (_req, res) => res.json(eraComparison(db)));
  router.get('/api/driver/:id/evolution', (req, res) => {
    const id = parseInt(req.params.id, 10);
    const profiles = all('SELECT * FROM driver_profile_history WHERE driver_id = ? ORDER BY season', id);
    const attrs = all('SELECT * FROM driver_attribute_history WHERE driver_id = ? ORDER BY season', id).map(r => ({
      ...r,
      changes: parseJson(r.changes_json, [])
    }));
    const relHistory = all(`
      SELECT rh.*, dr.rel_type, da.name AS driver_a_name, dbb.name AS driver_b_name
      FROM relationship_history rh
      JOIN driver_relationships dr ON dr.id = rh.relationship_id
      JOIN drivers da ON da.id = dr.driver_a_id
      JOIN drivers dbb ON dbb.id = dr.driver_b_id
      WHERE dr.driver_a_id = ? OR dr.driver_b_id = ?
      ORDER BY rh.id DESC LIMIT 30
    `, id, id);
    const perception = get(`
      SELECT fan_popularity, media_pressure, leadership, team_reputation, media_reputation
      FROM driver_profiles WHERE driver_id = ?`, id);
    const perceptionHistory = all(`
      SELECT ph.*, rw.race_name FROM perception_history ph
      LEFT JOIN race_weekends rw ON rw.id = ph.race_weekend_id
      WHERE ph.driver_id = ? ORDER BY ph.id DESC LIMIT 12
    `, id);
    const recentForm = all(`
      SELECT sr.finishing_position fp, sr.grid_position gp, sr.dnf, sr.points,
             rw.race_name, rw.round_number, rw.weather, s.year
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.driver_id = ? AND sr.session_type = 'race'
      ORDER BY s.year DESC, rw.round_number DESC LIMIT 6
    `, id);
    res.json({
      profile_history: profiles,
      attribute_history: attrs,
      relationship_history: relHistory,
      perception,
      perception_history: perceptionHistory,
      recent_form: recentForm,
      legacy: computeLegacy(db, id),
      archetype: driverArchetype(db, id),
      achievements: all('SELECT * FROM achievements WHERE driver_id = ? ORDER BY CASE tier WHEN \'legendary\' THEN 0 WHEN \'gold\' THEN 1 WHEN \'silver\' THEN 2 ELSE 3 END', id)
    });
  });
  router.get('/api/driver/:id/dossier', (req, res) => {
    const id = parseInt(req.params.id, 10);
    const d = get('SELECT id, name, nationality, date_of_birth FROM drivers WHERE id = ?', id);
    if (!d) return res.status(404).json({
      error: 'Driver not found'
    });
    const csp = get('SELECT * FROM career_stats_precomputed WHERE driver_id = ?', id) ?? {};
    const prof = get('SELECT * FROM driver_profiles WHERE driver_id = ?', id) ?? {};
    const cur = get('SELECT year FROM seasons WHERE is_current = 1')?.year;
    const starts = Number(csp.total_race_starts ?? 0);
    const wins = Number(csp.total_wins ?? 0),
      pods = Number(csp.total_podiums ?? 0),
      poles = Number(csp.total_poles ?? 0);
    const fHist = all('SELECT followers, delta, reason, season, round_number FROM follower_history WHERE driver_id = ? ORDER BY id DESC LIMIT 10', id);
    const followerTrend = {
      current: Number(prof.social_followers ?? 0),
      last_change: fHist[0]?.delta ?? 0,
      reason: fHist[0]?.reason ?? null,
      sparkline: [...fHist].reverse().map(r => r.followers)
    };
    const rates = {
      win_pct: starts ? Math.round(1000 * wins / starts) / 10 : 0,
      podium_pct: starts ? Math.round(1000 * pods / starts) / 10 : 0,
      pole_pct: starts ? Math.round(1000 * poles / starts) / 10 : 0,
      points_per_race: starts ? Math.round(100 * Number(csp.total_points ?? 0) / starts) / 100 : 0
    };
    const nextMilestone = (() => {
      const targets = [{
        m: 'wins',
        v: wins,
        steps: [5, 10, 25, 40, 50, 75, 100]
      }, {
        m: 'podiums',
        v: pods,
        steps: [10, 25, 50, 75, 100, 150]
      }, {
        m: 'poles',
        v: poles,
        steps: [5, 10, 25, 50]
      }];
      let best = null;
      for (const t of targets) {
        const nxt = t.steps.find(s => s > t.v);
        if (nxt && (!best || nxt - t.v < best.remaining)) best = {
          metric: t.m,
          target: nxt,
          current: t.v,
          remaining: nxt - t.v
        };
      }
      return best;
    })();
    const seasonPositions = all(`
      SELECT s.year FROM seasons s
      JOIN driver_team_history dth ON dth.season = s.year AND dth.driver_id = ?
      ORDER BY s.year`, id).map(r => {
      const standings = all(`
        SELECT sr.driver_id, SUM(sr.points) pts FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN seasons se ON se.id = rw.season_id
        WHERE se.year = ? AND sr.session_type IN ('race','sprint') GROUP BY sr.driver_id ORDER BY pts DESC`, r.year);
      const pos = standings.findIndex(x => Number(x.driver_id) === id) + 1;
      return {
        year: r.year,
        position: pos || null
      };
    }).filter(x => x.position);
    const rival = get(`
      SELECT dr.tension, dr.chemistry, dr.respect, dr.rel_type,
             CASE WHEN dr.driver_a_id = ? THEN dr.driver_b_id ELSE dr.driver_a_id END AS other_id,
             CASE WHEN dr.driver_a_id = ? THEN dbb.name ELSE da.name END AS other_name
      FROM driver_relationships dr
      JOIN drivers da ON da.id = dr.driver_a_id JOIN drivers dbb ON dbb.id = dr.driver_b_id
      WHERE (dr.driver_a_id = ? OR dr.driver_b_id = ?) AND dr.rel_type IN ('rivalry','conflict')
      ORDER BY dr.tension DESC LIMIT 1`, id, id, id, id);
    const bestCircuit = get(`
      SELECT t.name, t.country, COUNT(*) wins FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN tracks t ON t.id = rw.track_id
      WHERE sr.driver_id = ? AND sr.finishing_position = 1 AND sr.session_type = 'race'
      GROUP BY t.id ORDER BY wins DESC, t.name LIMIT 1`, id);
    const peakSeason = seasonPositions.length ? seasonPositions.reduce((b, s) => s.position < (b?.position ?? 99) ? s : b, null) : null;
    const recent = all(`
      SELECT sr.finishing_position fp, sr.grid_position gp, sr.dnf, rw.race_name FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id JOIN seasons s ON s.id = rw.season_id
      WHERE sr.driver_id = ? AND sr.session_type = 'race' ORDER BY s.year DESC, rw.round_number DESC LIMIT 5`, id);
    const recentPods = recent.filter(r => !r.dnf && r.fp != null && r.fp <= 3).length;
    const recentDnfs = recent.filter(r => r.dnf).length;
    const pop = Number(prof.fan_popularity ?? 50);
    const mood = recentPods >= 3 ? {
      emoji: '🤩',
      label: 'Ecstatic'
    } : recentDnfs >= 2 ? {
      emoji: '😤',
      label: 'Frustrated'
    } : pop >= 80 ? {
      emoji: '😍',
      label: 'Adoring'
    } : pop >= 60 ? {
      emoji: '🙂',
      label: 'Happy'
    } : pop >= 40 ? {
      emoji: '😐',
      label: 'Restless'
    } : {
      emoji: '😟',
      label: 'Impatient'
    };
    const age = d.date_of_birth ? (cur ?? new Date().getFullYear()) - new Date(d.date_of_birth).getFullYear() : 28;
    const youthFactor = Math.max(0.7, Math.min(1.2, (33 - age) / 15 + 0.75));
    const marketValue = Math.round((Number(csp.world_championships ?? 0) * 20 + wins * 0.6 + pods * 0.18 + Number(prof.social_followers ?? 0) / 12_000_000 + rates.points_per_race * 0.9 + 4) * youthFactor * 10) / 10;
    const last = recent[0];
    const socialPost = last ? last.dnf ? `Not the result we wanted today. We go again. 💪 #${d.name.split(' ').pop()}` : last.fp === 1 ? last.gp >= 10 ? `P${last.gp} → P1. ${last.gp - 1} places between the grid and the flag. Saturday gave us a mountain; today we reached the top. ${last.race_name}, I will remember this one. 🏆` : `P1 at the ${last.race_name}. The trophy comes home with us; the work that earned it belongs to everyone in the garage. 🏆` : last.fp <= 3 ? `On the podium! 🥂 Great work by the whole team today. #P${last.fp}` : last.fp <= 10 ? `Points on the board. Onwards and upwards. 📈` : `Tough one today but we keep fighting. Thanks for the support. 🙏` : null;
    const signature = get(`
      SELECT label, detail, tier FROM achievements WHERE driver_id = ?
      ORDER BY CASE tier WHEN 'legendary' THEN 0 WHEN 'gold' THEN 1 WHEN 'silver' THEN 2 ELSE 3 END LIMIT 1`, id);
    const WET = ['light_rain', 'heavy_rain', 'changing', 'extreme'];
    const raceLog = all(`
      SELECT rw.id wid, rw.round_number rnd, rw.track_id, rw.weather, s.year,
             sr.finishing_position fp, sr.grid_position gp, sr.points, sr.dnf
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.driver_id = ? AND sr.session_type = 'race'
      ORDER BY s.year, rw.round_number`, id);
    const roundsPerSeason = {};
    for (const r of all(`SELECT s.year, COUNT(*) n FROM race_weekends rw JOIN seasons s ON s.id = rw.season_id GROUP BY s.year`)) roundsPerSeason[r.year] = r.n;
    const biggestComeback = driverBestComeback(db, id);
    const teammateH2H = (() => {
      const teamByYear = {};
      for (const r of all('SELECT season, team_id FROM driver_team_history WHERE driver_id = ?', id)) teamByYear[r.season] = r.team_id;
      let ahead = 0,
        behind = 0;
      const names = new Set();
      for (const r of raceLog) {
        const teamId = teamByYear[r.year];
        if (!teamId || r.fp == null) continue;
        const mates = all(`
          SELECT sr.finishing_position fp, dth2.driver_id, dr.name
          FROM session_results sr
          JOIN driver_team_history dth2 ON dth2.driver_id = sr.driver_id AND dth2.season = ?
          JOIN drivers dr ON dr.id = sr.driver_id
          WHERE sr.race_weekend_id = ? AND sr.session_type = 'race'
            AND dth2.team_id = ? AND sr.driver_id != ? AND sr.finishing_position IS NOT NULL`, r.year, r.wid, teamId, id);
        for (const m of mates) {
          names.add(m.name);
          if (r.fp < m.fp) ahead++;else if (r.fp > m.fp) behind++;
        }
      }
      const total = ahead + behind;
      if (!total) return null;
      return {
        ahead,
        behind,
        win_pct: Math.round(1000 * ahead / total) / 10,
        teammates: [...names].slice(0, 4)
      };
    })();
    const satSun = (() => {
      let gSum = 0,
        fSum = 0,
        n = 0,
        net = 0;
      for (const r of raceLog) {
        if (r.gp && r.gp > 0 && r.fp && !r.dnf) {
          gSum += r.gp;
          fSum += r.fp;
          net += r.gp - r.fp;
          n++;
        }
      }
      if (!n) return null;
      return {
        avg_grid: Math.round(10 * gSum / n) / 10,
        avg_finish: Math.round(10 * fSum / n) / 10,
        net_positions: net,
        per_race: Math.round(10 * net / n) / 10,
        label: net > n * 0.5 ? 'Sunday driver — gains places in the race' : net < -n * 0.5 ? 'Saturday specialist — qualifies better than he finishes' : 'Holds station — converts grid into result'
      };
    })();
    const wetRecord = (() => {
      const wet = raceLog.filter(r => WET.includes(r.weather));
      if (!wet.length) return null;
      const w = wet.filter(r => r.fp === 1).length;
      const p = wet.filter(r => r.fp != null && r.fp <= 3).length;
      return {
        starts: wet.length,
        wins: w,
        podiums: p,
        win_pct: Math.round(1000 * w / wet.length) / 10
      };
    })();
    const runIn = (() => {
      let races = 0,
        wins = 0,
        pods = 0,
        fSum = 0,
        fN = 0;
      for (const r of raceLog) {
        const tot = roundsPerSeason[r.year] ?? 0;
        if (tot && r.rnd > tot - 3) {
          races++;
          if (r.fp === 1) wins++;
          if (r.fp != null && r.fp <= 3) pods++;
          if (r.fp != null && !r.dnf) {
            fSum += r.fp;
            fN++;
          }
        }
      }
      if (!races) return null;
      return {
        races,
        wins,
        podiums: pods,
        avg_finish: fN ? Math.round(10 * fSum / fN) / 10 : null
      };
    })();
    const streaks = (() => {
      let ptsCur = 0,
        ptsMax = 0,
        podCur = 0,
        podMax = 0;
      for (const r of raceLog) {
        if (r.points > 0) {
          ptsCur++;
          ptsMax = Math.max(ptsMax, ptsCur);
        } else ptsCur = 0;
        if (r.fp != null && r.fp <= 3 && !r.dnf) {
          podCur++;
          podMax = Math.max(podMax, podCur);
        } else podCur = 0;
      }
      return {
        points_streak: ptsMax,
        podium_streak: podMax
      };
    })();
    const supremacy = get(`
      SELECT
        SUM(CASE WHEN grand_slam = 1 THEN 1 ELSE 0 END) grand_slams,
        SUM(CASE WHEN fastest_lap = 1 THEN 1 ELSE 0 END) fastest_laps,
        SUM(CASE WHEN driver_of_day = 1 THEN 1 ELSE 0 END) driver_of_day,
        SUM(CASE WHEN all_laps_led = 1 THEN 1 ELSE 0 END) led_every_lap
      FROM session_results WHERE driver_id = ? AND session_type = 'race'`, id);
    const trackAvgs = all(`
      SELECT t.name, t.country, COUNT(*) races, AVG(sr.finishing_position) avg_fin,
             SUM(CASE WHEN sr.finishing_position = 1 THEN 1 ELSE 0 END) wins
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN tracks t ON t.id = rw.track_id
      WHERE sr.driver_id = ? AND sr.session_type = 'race' AND sr.finishing_position IS NOT NULL
      GROUP BY t.id HAVING races >= 2 ORDER BY avg_fin`, id);
    const circuitMastery = trackAvgs.length ? {
      fortress: {
        ...trackAvgs[0],
        avg_fin: Math.round(10 * trackAvgs[0].avg_fin) / 10
      },
      nemesis: trackAvgs.length > 1 ? {
        ...trackAvgs[trackAvgs.length - 1],
        avg_fin: Math.round(10 * trackAvgs[trackAvgs.length - 1].avg_fin) / 10
      } : null
    } : null;
    const attrPercentile = (() => {
      const mine = get('SELECT * FROM driver_attributes WHERE driver_id = ?', id);
      if (!mine) return null;
      const grid = all('SELECT * FROM driver_attributes');
      const labels = {
        qualifying_pace: 'Qualifying',
        race_pace: 'Race pace',
        overtaking: 'Overtaking',
        racecraft: 'Racecraft',
        wet_weather: 'Wet weather',
        consistency: 'Consistency',
        tyre_management: 'Tyre management',
        defending: 'Defending'
      };
      const ranked = Object.keys(labels).map(k => {
        const v = Number(mine[k] ?? 0);
        const below = grid.filter(g => Number(g[k] ?? 0) <= v).length;
        return {
          attr: labels[k],
          value: v,
          percentile: Math.round(100 * below / grid.length)
        };
      }).sort((a, b) => b.percentile - a.percentile);
      return {
        top: ranked.slice(0, 3),
        weakest: ranked[ranked.length - 1]
      };
    })();
    const rivalLedger = (() => {
      if (!rival) return null;
      let me = 0,
        them = 0;
      const rows = all(`
        SELECT a.race_weekend_id wid, a.finishing_position afp, b.finishing_position bfp
        FROM session_results a
        JOIN session_results b ON b.race_weekend_id = a.race_weekend_id AND b.session_type = 'race'
        WHERE a.driver_id = ? AND b.driver_id = ? AND a.session_type = 'race'
          AND a.finishing_position IS NOT NULL AND b.finishing_position IS NOT NULL`, id, rival.other_id);
      for (const r of rows) {
        if (r.afp < r.bfp) me++;else if (r.afp > r.bfp) them++;
      }
      if (!me && !them) return null;
      return {
        rival: rival.other_name,
        me,
        them,
        races: me + them,
        verdict: me > them ? 'ahead' : me < them ? 'behind' : 'level'
      };
    })();
    const recordsHeld = (() => {
      const held = [];
      const cb = allComebacks(db);
      if (cb.length && cb[0].driver_id === id) held.push(`Biggest championship comeback (${cb[0].deficit} pts, ${cb[0].season})`);
      const topWins = get('SELECT driver_id, total_wins FROM career_stats_precomputed ORDER BY total_wins DESC LIMIT 1');
      if (topWins && Number(topWins.driver_id) === id) held.push(`Most career wins (${topWins.total_wins})`);
      const topTitles = get('SELECT driver_id, world_championships FROM career_stats_precomputed WHERE world_championships > 0 ORDER BY world_championships DESC LIMIT 1');
      if (topTitles && Number(topTitles.driver_id) === id) held.push(`Most world titles (${topTitles.world_championships})`);
      const topPoles = get('SELECT driver_id, total_poles FROM career_stats_precomputed ORDER BY total_poles DESC LIMIT 1');
      if (topPoles && Number(topPoles.driver_id) === id && Number(topPoles.total_poles) > 0) held.push(`Most career poles (${topPoles.total_poles})`);
      return held.length ? held : null;
    })();
    const earnings = (() => {
      const curYear = cur ?? new Date().getFullYear();
      const rows = all('SELECT start_season, end_season, salary_m FROM driver_contracts WHERE driver_id = ?', id);
      let total = 0;
      for (const c of rows) {
        const end = Math.min(Number(c.end_season), curYear);
        const yrs = Math.max(0, end - Number(c.start_season) + 1);
        total += yrs * Number(c.salary_m ?? 0);
      }
      const currentDeal = get(`SELECT salary_m, end_season, t.name team FROM driver_contracts dc JOIN teams t ON t.id = dc.team_id
        WHERE dc.driver_id = ? AND dc.status = 'active' ORDER BY dc.end_season DESC LIMIT 1`, id);
      return total > 0 ? {
        career_m: Math.round(total),
        current: currentDeal
      } : null;
    })();
    const milestoneBoard = (() => {
      const points = Number(csp.total_points ?? 0);
      const targets = [{
        metric: 'wins',
        label: 'Wins',
        v: wins,
        steps: [1, 5, 10, 25, 40, 50, 75, 100]
      }, {
        metric: 'podiums',
        label: 'Podiums',
        v: pods,
        steps: [10, 25, 50, 75, 100, 150, 200]
      }, {
        metric: 'poles',
        label: 'Poles',
        v: poles,
        steps: [1, 5, 10, 25, 50, 75]
      }, {
        metric: 'starts',
        label: 'Starts',
        v: starts,
        steps: [50, 100, 150, 200, 250, 300]
      }, {
        metric: 'points',
        label: 'Points',
        v: Math.round(points),
        steps: [500, 1000, 2000, 3000, 4000, 5000]
      }];
      return targets.map(t => {
        const nxt = t.steps.find(s => s > t.v);
        return nxt ? {
          metric: t.label,
          current: t.v,
          target: nxt,
          remaining: nxt - t.v,
          pct: Math.round(100 * t.v / nxt)
        } : null;
      }).filter(Boolean).sort((a, b) => a.remaining - b.remaining).slice(0, 4);
    })();
    const definingDrives = (() => {
      const withGain = raceLog.filter(r => r.gp && r.gp > 0 && r.fp && !r.dnf).map(r => ({
        ...r,
        gain: r.gp - r.fp
      }));
      const best = withGain.filter(r => r.fp <= 3).sort((a, b) => b.gain - a.gain)[0] ?? withGain.sort((a, b) => b.gain - a.gain)[0];
      const dnfFromFront = raceLog.filter(r => r.dnf && r.gp && r.gp <= 5).sort((a, b) => a.gp - b.gp)[0];
      const track = wid => get('SELECT t.name FROM race_weekends rw JOIN tracks t ON t.id = rw.track_id WHERE rw.id = ?', wid)?.name;
      return {
        best: best && best.gain > 0 ? {
          year: best.year,
          track: track(best.wid),
          grid: best.gp,
          finish: best.fp,
          gained: best.gain
        } : null,
        worst: dnfFromFront ? {
          year: dnfFromFront.year,
          track: track(dnfFromFront.wid),
          grid: dnfFromFront.gp
        } : null
      };
    })();
    const seasonRatings = seasonPositions.map(sp => {
      const rows = all(`
        SELECT sr.finishing_position fp, sr.dnf, sr.points, sr.podium
        FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons se ON se.id = rw.season_id
        WHERE sr.driver_id = ? AND se.year = ? AND sr.session_type = 'race'`, id, sp.year);
      if (!rows.length) return null;
      const wins = rows.filter(r => r.fp === 1).length;
      const pods = rows.filter(r => r.podium || r.fp != null && r.fp <= 3).length;
      const dnfs = rows.filter(r => r.dnf).length;
      const scored = rows.filter(r => r.points > 0).length;
      const posScore = Math.max(0, 10 - (sp.position - 1) * 0.9);
      const rate = (wins * 1.4 + pods * 0.5 + scored * 0.15) / rows.length;
      const dnfPen = dnfs / rows.length * 2.5;
      const rating = Math.max(1, Math.min(10, Math.round((posScore * 0.6 + rate * 4 - dnfPen) * 10) / 10));
      return {
        year: sp.year,
        position: sp.position,
        rating,
        wins,
        podiums: pods
      };
    }).filter(Boolean);
    const fanbase = (() => {
      const seed = id * 2654435761 >>> 0;
      const home = d.nationality || 'International';
      const regions = ['Europe', 'Americas', 'Asia-Pacific', 'Middle East', 'Africa'];
      const shares = [];
      let remaining = 100;
      const homeShare = 34 + seed % 18;
      shares.push({
        region: `${home} & home nation`,
        pct: homeShare
      });
      remaining -= homeShare;
      regions.forEach((rg, i) => {
        const isLast = i === regions.length - 1;
        const noise = (seed >>> i + 1 ^ seed * (i + 3)) >>> 0;
        const s = isLast ? remaining : Math.max(4, Math.min(remaining - 4, 6 + noise % 22));
        remaining -= s;
        if (s > 0) shares.push({
          region: rg,
          pct: s
        });
      });
      const superfans = Math.round(Number(prof.social_followers ?? 0) * (0.06 + seed % 8 / 100) / 1000) / 10;
      const sentiment = pop >= 75 ? 'Adored' : pop >= 55 ? 'Beloved' : pop >= 40 ? 'Respected' : 'Divisive';
      return {
        regions: shares.filter(s => s.pct > 0),
        superfans_k: superfans,
        sentiment
      };
    })();
    const teammateLedger = (() => {
      const teamByYear = {};
      for (const r of all('SELECT season, team_id FROM driver_team_history WHERE driver_id = ?', id)) teamByYear[r.season] = r.team_id;
      const tally = {};
      for (const r of raceLog) {
        const teamId = teamByYear[r.year];
        if (!teamId || r.fp == null) continue;
        const mates = all(`
          SELECT sr.finishing_position fp, sr.driver_id, dr.name
          FROM session_results sr
          JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = ?
          JOIN drivers dr ON dr.id = sr.driver_id
          WHERE sr.race_weekend_id = ? AND sr.session_type = 'race' AND dth.team_id = ?
            AND sr.driver_id != ? AND sr.finishing_position IS NOT NULL`, r.year, r.wid, teamId, id);
        for (const m of mates) {
          const key = Number(m.driver_id);
          if (!tally[key]) tally[key] = {
            id: key,
            name: m.name,
            ahead: 0,
            behind: 0
          };
          if (r.fp < m.fp) tally[key].ahead++;else if (r.fp > m.fp) tally[key].behind++;
        }
      }
      return Object.values(tally).map(t => ({
        ...t,
        races: t.ahead + t.behind
      })).filter(t => t.races > 0).sort((a, b) => b.races - a.races);
    })();
    const trajectory = (() => {
      if (seasonPositions.length < 2) return null;
      const last = seasonPositions[seasonPositions.length - 1].position;
      const prior = seasonPositions.slice(0, -1);
      const priorAvg = prior.reduce((s, x) => s + x.position, 0) / prior.length;
      const delta = priorAvg - last;
      const label = last === 1 && delta >= 0 ? 'At the summit' : delta >= 1.5 ? 'Ascending' : delta <= -1.5 ? 'Slipping back' : 'Holding station';
      return {
        label,
        latest_position: last,
        prior_avg: Math.round(10 * priorAvg) / 10,
        emoji: delta >= 1.5 ? '📈' : delta <= -1.5 ? '📉' : '➡️'
      };
    })();
    res.json({
      follower_trend: followerTrend,
      rates,
      next_milestone: nextMilestone,
      season_positions: seasonPositions,
      top_rival: rival,
      best_circuit: bestCircuit,
      peak_season: peakSeason,
      fan_mood: mood,
      market_value: marketValue,
      social_post: socialPost,
      signature_achievement: signature,
      epithet: prof.epithet,
      biggest_comeback: biggestComeback,
      teammate_h2h: teammateH2H,
      saturday_sunday: satSun,
      wet_record: wetRecord,
      run_in: runIn,
      streaks,
      supremacy,
      circuit_mastery: circuitMastery,
      attribute_percentile: attrPercentile,
      rivalry_ledger: rivalLedger,
      records_held: recordsHeld,
      earnings,
      trajectory,
      milestone_board: milestoneBoard,
      defining_drives: definingDrives,
      season_ratings: seasonRatings,
      fanbase,
      teammate_ledger: teammateLedger
    });
  });
  router.get('/api/driver/:id/social', async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      res.json(driverSocialResponse(db, id, req.query.weekendId));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/social/grid', (_req, res) => {
    try {
      res.json({
        feed: generateGridSocialFeed(db, 30)
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/paddock/power-rankings', (_req, res) => {
    try {
      const cur = get('SELECT id, year FROM seasons WHERE is_current = 1') ?? get('SELECT id, year FROM seasons ORDER BY year DESC LIMIT 1');
      const drivers = all('SELECT DISTINCT driver_id FROM session_results WHERE session_type = \'race\'');
      const ranked = [];
      for (const {
        driver_id
      } of drivers) {
        const last = all(`
          SELECT sr.finishing_position fp, sr.dnf, sr.points, sr.podium, sr.fastest_lap
          FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
          JOIN seasons s ON s.id = rw.season_id
          WHERE sr.driver_id = ? AND sr.session_type = 'race'
          ORDER BY s.year DESC, rw.round_number DESC LIMIT 6`, driver_id);
        if (last.length < 3) continue;
        let score = 0,
          w = last.length;
        last.forEach((r, i) => {
          const weight = (w - i) / w;
          const pts = r.dnf ? -6 : r.fp === 1 ? 26 : r.fp <= 3 ? 18 - r.fp : r.fp <= 10 ? 11 - r.fp : 1;
          score += (pts + (r.fastest_lap ? 2 : 0)) * weight;
        });
        const d = get('SELECT name, nationality FROM drivers WHERE id = ?', driver_id);
        const team = get(`SELECT t.name, t.color_primary FROM driver_team_history dth JOIN teams t ON t.id = dth.team_id WHERE dth.driver_id = ? ORDER BY dth.season DESC LIMIT 1`, driver_id);
        ranked.push({
          driver_id,
          name: d?.name,
          nationality: d?.nationality,
          team: team?.name,
          team_color: team?.color_primary,
          score: Math.round(score * 10) / 10,
          form: last.map(r => r.dnf ? 'DNF' : `P${r.fp}`)
        });
      }
      ranked.sort((a, b) => b.score - a.score);
      ranked.forEach((r, i) => {
        r.rank = i + 1;
      });
      res.json({
        season: cur?.year,
        rankings: ranked.slice(0, 20)
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/paddock/form', (_req, res) => {
    try {
      const drivers = all('SELECT DISTINCT driver_id FROM session_results WHERE session_type = \'race\'');
      const rows = [];
      for (const {
        driver_id
      } of drivers) {
        const last5 = all(`
          SELECT sr.finishing_position fp, sr.dnf, sr.points
          FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
          JOIN seasons s ON s.id = rw.season_id
          WHERE sr.driver_id = ? AND sr.session_type = 'race'
          ORDER BY s.year DESC, rw.round_number DESC LIMIT 5`, driver_id);
        if (last5.length < 3) continue;
        const avgPts = last5.reduce((s, r) => s + Number(r.points), 0) / last5.length;
        const d = get('SELECT name FROM drivers WHERE id = ?', driver_id);
        rows.push({
          driver_id,
          name: d?.name,
          avg_points: Math.round(avgPts * 10) / 10,
          last5: last5.map(r => r.dnf ? 'DNF' : `P${r.fp}`).reverse()
        });
      }
      rows.sort((a, b) => b.avg_points - a.avg_points);
      res.json({
        hot: rows.slice(0, 5),
        cold: rows.slice(-5).reverse()
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/paddock/silly-season', (_req, res) => {
    try {
      const cur = Number((get('SELECT year FROM seasons WHERE is_current = 1') ?? {}).year ?? new Date().getFullYear());
      const deals = all(`
        SELECT dc.driver_id, d.name, t.name team, t.color_primary, dc.end_season, dc.salary_m, dc.role
        FROM driver_contracts dc JOIN drivers d ON d.id = dc.driver_id JOIN teams t ON t.id = dc.team_id
        WHERE dc.status = 'active' ORDER BY dc.end_season, dc.salary_m DESC`);
      const expiring = deals.filter(c => Number(c.end_season) <= cur + 1).map(c => ({
        ...c,
        years_left: Number(c.end_season) - cur,
        status: Number(c.end_season) <= cur ? 'Out of contract' : 'Final year'
      }));
      const highestPaid = [...deals].sort((a, b) => Number(b.salary_m) - Number(a.salary_m)).slice(0, 6);
      res.json({
        season: cur,
        expiring: expiring.slice(0, 10),
        highest_paid: highestPaid
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/negotiation/:driverId', (req, res) => {
    try {
      const data = getOffers(db, parseInt(req.params.driverId, 10));
      if (!data) return res.status(404).json({
        error: 'Driver not found'
      });
      res.json(data);
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/negotiation/:driverId/counter', (req, res) => {
    try {
      const {
        offer,
        ask
      } = req.body ?? {};
      if (!offer || !ask) return res.status(400).json({
        error: 'offer and ask required'
      });
      res.json(evaluateCounter(db, parseInt(req.params.driverId, 10), offer, ask));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/negotiation/:driverId/sign', (req, res) => {
    try {
      const terms = req.body ?? {};
      if (terms.team_id == null) return res.status(400).json({
        error: 'team_id required'
      });
      const out = executeSigning(db, parseInt(req.params.driverId, 10), terms);
      refreshAllTeamStories(db);
      res.json(out);
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/prospects', (_req, res) => {
    try {
      seedProspects(db);
      res.json({
        prospects: listProspects(db)
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/prospects/:id/deal', (req, res) => {
    try {
      const teamId = req.query.team_id ? parseInt(req.query.team_id, 10) : null;
      if (teamId == null) return res.status(400).json({
        error: 'team_id required'
      });
      res.json(getProspectDeal(db, parseInt(req.params.id, 10), teamId));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/prospects/:id/counter', (req, res) => {
    try {
      res.json(evaluateProspectOffer(db, parseInt(req.params.id, 10), req.body ?? {}));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/prospects/:id/promote', (req, res) => {
    try {
      const {
        team_id,
        terms
      } = req.body ?? {};
      if (team_id == null) return res.status(400).json({
        error: 'team_id required'
      });
      const out = promoteProspect(db, parseInt(req.params.id, 10), team_id, terms ?? null);
      refreshAllTeamStories(db);
      res.json(out);
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/expansion', (_req, res) => {
    try {
      seedExpansionCandidates(db);
      res.json({
        candidates: listExpansionCandidates(db)
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/expansion/:id/negotiate', (req, res) => {
    try {
      const fee = (req.body ?? {}).fee;
      if (fee == null) return res.status(400).json({
        error: 'fee required'
      });
      res.json(evaluateExpansionOffer(db, parseInt(req.params.id, 10), fee));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/expansion/:id/admit', (req, res) => {
    try {
      const fee = (req.body ?? {}).fee;
      if (fee == null) return res.status(400).json({
        error: 'fee required'
      });
      const out = admitTeam(db, parseInt(req.params.id, 10), fee);
      refreshAllTeamStories(db);
      res.json(out);
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/fia', (req, res) => {
    try {
      const season = req.query.season ? parseInt(req.query.season, 10) : null;
      const yr = season ?? Number((get('SELECT year FROM seasons WHERE is_current=1') ?? {}).year);
      if (yr && !get('SELECT 1 FROM fia_bulletins WHERE season=?', yr)) generateFiaBulletins(db, yr);
      res.json(listFiaBulletins(db, season));
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/race/:id/telemetry', (req, res) => {
    try {
      const data = buildRaceTelemetry(db, parseInt(req.params.id, 10));
      if (!data) return res.status(404).json({
        error: 'Race not found'
      });
      res.json(data);
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/race/:id/prediction', (req, res) => {
    try {
      const data = predictPodium(db, parseInt(req.params.id, 10));
      if (!data) return res.status(404).json({
        error: 'Race not found'
      });
      res.json(data);
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/perception/replay', (_req, res) => {
    try {
      res.json({
        ok: true,
        ...resetAndReplayPerception(db)
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.post('/api/universe/rebuild', (_req, res) => {
    try {
      const dna = resetAndReplayAttributes(db);
      for (const y of dna.seasons) snapshotProfiles(db, y);
      const perc = resetAndReplayPerception(db);
      const hof = reconcileHallOfFame(db, dna.seasons[dna.seasons.length - 1]);
      const cur = get('SELECT year FROM seasons WHERE is_current = 1');
      let signings = [];
      if (cur) {
        signings = renewContractsForSeason(db, Number(cur.year));
        publishContractNews(db, Number(cur.year), signings);
      }
      for (const y of dna.seasons) generateTeamSeasonNews(db, y);
      const teamsUpdated = refreshAllTeamStories(db);
      const comebackStories = generateComebackNews(db);
      const prospectsSeeded = seedProspects(db);
      seedExpansionCandidates(db);
      try {
        seedSponsors(db);
      } catch (e) {
        console.error('[sponsors-seed]', e.message);
      }
      try {
        seedTeamStaff(db);
        persistDynasties(db);
      } catch (e) {
        console.error('[staff/dynasty]', e.message);
      }
      let fiaTotal = 0;
      for (const y of dna.seasons) fiaTotal += generateFiaBulletins(db, y);
      resetTeamEpithets(db);
      if (cur) generateTeamEpithets(db, Number(cur.year)).catch(e => console.error('[epithets]', e.message));
      res.json({
        ok: true,
        seasons: dna.seasons,
        perception_updates: perc.driver_updates,
        hof_inducted: hof.inducted,
        hof_removed: hof.removed,
        contracts_signed: signings.length,
        team_stories: teamsUpdated,
        comeback_stories: comebackStories,
        prospects_seeded: prospectsSeeded,
        fia_bulletins: fiaTotal
      });
    } catch (e) {
      res.status(500).json({
        error: e.message
      });
    }
  });
  router.get('/api/records/seasons', (_req, res) => {
    const seasonRows = all(`
      SELECT d.id driver_id, d.name driver, s.year,
        SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')) pts,
        COUNT(*) FILTER (WHERE sr.finishing_position=1 AND sr.session_type='race') wins,
        COUNT(*) FILTER (WHERE sr.finishing_position<=3 AND sr.finishing_position IS NOT NULL AND sr.session_type='race') podiums,
        COUNT(*) FILTER (WHERE sr.qualifying_position=1 AND sr.session_type='race') poles,
        COUNT(*) FILTER (WHERE sr.session_type='race') races
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      JOIN drivers d ON d.id = sr.driver_id
      GROUP BY sr.driver_id, s.year HAVING races >= 10
    `);
    const titleFights = [];
    for (const s of all('SELECT id, year FROM seasons WHERE locked = 1')) {
      const top2 = all(`
        SELECT d.name, SUM(sr.points) pts FROM session_results sr JOIN drivers d ON d.id = sr.driver_id
        WHERE sr.session_type IN ('race','sprint')
          AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = ?)
        GROUP BY sr.driver_id ORDER BY pts DESC LIMIT 2`, Number(s.id));
      if (top2.length === 2) titleFights.push({
        year: s.year,
        champion: top2[0].name,
        runner_up: top2[1].name,
        margin: Number(top2[0].pts) - Number(top2[1].pts)
      });
    }
    const tmGaps = all(`
      SELECT s.year, t.name team, MAX(x.pts) - MIN(x.pts) gap,
             GROUP_CONCAT(d.name, ' vs ') pair
      FROM (
        SELECT dth.season sy, dth.team_id tid, dth.driver_id did, COALESCE(SUM(sr.points),0) pts
        FROM driver_team_history dth
        JOIN seasons se ON se.year = dth.season
        LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
          AND sr.session_type IN ('race','sprint')
          AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = se.id)
        GROUP BY dth.season, dth.team_id, dth.driver_id
      ) x
      JOIN seasons s ON s.year = x.sy
      JOIN teams t ON t.id = x.tid
      JOIN drivers d ON d.id = x.did
      GROUP BY x.sy, x.tid HAVING COUNT(*) = 2 AND MAX(x.pts) > 0
      ORDER BY gap DESC LIMIT 10
    `);
    const top = (arr, key, n = 10) => {
      const sorted = [...arr].sort((a, b) => Number(b[key]) - Number(a[key]));
      const byKey = new Map();
      const out = [];
      for (const r of sorted) {
        const k = `${r.driver}|${Number(r[key])}`;
        if (byKey.has(k)) {
          const e = byKey.get(k);
          e.count += 1;
          e.also.push(r.season);
        } else {
          const e = {
            ...r,
            count: 1,
            also: []
          };
          byKey.set(k, e);
          out.push(e);
        }
      }
      return out.slice(0, n).map(e => ({
        ...e,
        note: e.count > 1 ? `also in ${e.also.join(', ')}` : null
      }));
    };
    res.json({
      highest_points: top(seasonRows, 'pts').map(r => ({
        ...r,
        pts: Number(r.pts)
      })),
      most_wins: top(seasonRows, 'wins'),
      most_podiums: top(seasonRows, 'podiums'),
      most_poles: top(seasonRows, 'poles'),
      dominant_championships: [...titleFights].sort((a, b) => b.margin - a.margin).slice(0, 10),
      closest_championships: [...titleFights].sort((a, b) => a.margin - b.margin).slice(0, 10),
      biggest_teammate_gaps: tmGaps
    });
  });
  const dedupFeat = (rows, valueKey, n = 10) => {
    const byKey = new Map();
    const out = [];
    for (const r of rows) {
      const key = `${r.driver}|${r[valueKey]}`;
      if (byKey.has(key)) {
        const e = byKey.get(key);
        e.count += 1;
        e.also.push(`${r.year} ${r.race_name}`);
      } else {
        const e = {
          ...r,
          count: 1,
          also: []
        };
        byKey.set(key, e);
        out.push(e);
      }
    }
    return out.slice(0, n).map(e => ({
      ...e,
      note: e.count > 1 ? `achieved ${e.count}× — also ${e.also.join(', ')}` : null
    }));
  };
  router.get('/api/records/races', (_req, res) => {
    const base = `
      SELECT rw.id wid, rw.race_name, rw.weather, rw.safety_cars, s.year,
             d.name driver, sr.grid_position gp, sr.finishing_position fp,
             (sr.grid_position - sr.finishing_position) gained
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race' AND sr.dnf = 0
        AND sr.grid_position IS NOT NULL AND sr.finishing_position IS NOT NULL`;
    const comebackWins = dedupFeat(all(`${base} AND sr.finishing_position = 1 ORDER BY sr.grid_position DESC LIMIT 60`), 'gp');
    const mostGained = dedupFeat(all(`${base} ORDER BY gained DESC LIMIT 60`), 'gained');
    const dnfRaces = all(`
      SELECT rw.id wid, rw.race_name, s.year, COUNT(*) dnfs
      FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      WHERE sr.session_type = 'race' AND sr.dnf = 1
      GROUP BY rw.id ORDER BY dnfs DESC LIMIT 10`);
    const wetWins = dedupFeat(all(`${base} AND sr.finishing_position = 1
      AND rw.weather IN ('wet','heavy_rain','mixed','changing','extreme') ORDER BY sr.grid_position DESC LIMIT 40`), 'gp');
    const upsets = all(`
      SELECT rw.race_name, s.year, d.name driver, sr.grid_position gp,
        (SELECT COUNT(*) + 1 FROM (
          SELECT sr2.driver_id, SUM(sr2.points) p FROM session_results sr2
          JOIN race_weekends rw2 ON rw2.id = sr2.race_weekend_id
          WHERE rw2.season_id = rw.season_id AND sr2.session_type IN ('race','sprint')
          GROUP BY sr2.driver_id HAVING p > (
            SELECT SUM(sr3.points) FROM session_results sr3
            JOIN race_weekends rw3 ON rw3.id = sr3.race_weekend_id
            WHERE rw3.season_id = rw.season_id AND sr3.driver_id = sr.driver_id
              AND sr3.session_type IN ('race','sprint')))) champ_pos
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.finishing_position = 1 AND sr.session_type = 'race'
      ORDER BY champ_pos DESC LIMIT 8`);
    res.json({
      biggest_comeback_wins: comebackWins,
      most_positions_gained: mostGained,
      most_dnfs: dnfRaces,
      greatest_wet_wins: wetWins,
      biggest_upsets: upsets.filter(u => Number(u.champ_pos) >= 5),
      note: 'Time-based records (winning margin, closest finish, lead changes) are not tracked — Grid26 stores positions, not lap times.'
    });
  });
  router.get('/api/teammates/rivalries', (_req, res) => {
    const rows = all(`
      SELECT sr.driver_id did, dth.team_id tid, t.name team, t.color_primary team_color,
             s.year, rw.id wid, sr.finishing_position fp, sr.classified c,
             sr.qualifying_position qp, sr.points, d.name
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = s.year
      JOIN teams t ON t.id = dth.team_id
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type = 'race'
    `);
    const cells = {};
    for (const r of rows) (cells[`${r.wid}:${r.tid}`] ??= []).push(r);
    const pairs = {};
    for (const cell of Object.values(cells)) {
      if (cell.length !== 2) continue;
      const [a, b] = Number(cell[0].did) < Number(cell[1].did) ? cell : [cell[1], cell[0]];
      const k = `${a.did}-${b.did}`;
      const p = pairs[k] ??= {
        a: {
          id: Number(a.did),
          name: a.name
        },
        b: {
          id: Number(b.did),
          name: b.name
        },
        team: a.team,
        team_color: a.team_color,
        seasons: new Set(),
        races: 0,
        raceA: 0,
        raceB: 0,
        qualiA: 0,
        qualiB: 0,
        ptsA: 0,
        ptsB: 0
      };
      p.seasons.add(a.year);
      p.races++;
      p.ptsA += Number(a.points);
      p.ptsB += Number(b.points);
      const fa = a.c ? a.fp : null,
        fb = b.c ? b.fp : null;
      if (fa != null && (fb == null || fa < fb)) p.raceA++;else if (fb != null && (fa == null || fb < fa)) p.raceB++;
      if (a.qp != null && b.qp != null) a.qp < b.qp ? p.qualiA++ : p.qualiB++;
    }
    const out = Object.values(pairs).filter(p => p.races >= 10).map(p => {
      const share = (x, y) => x + y > 0 ? x / (x + y) : 0.5;
      const composite = share(p.raceA, p.raceB) * 0.45 + share(p.qualiA, p.qualiB) * 0.30 + share(p.ptsA, p.ptsB) * 0.25;
      const dominance = Math.round(Math.abs(composite - 0.5) * 200);
      const closeness = 100 - dominance;
      const rel = get(`
        SELECT tension, chemistry, respect FROM driver_relationships
        WHERE driver_a_id = ? AND driver_b_id = ? ORDER BY tension DESC LIMIT 1`, p.a.id, p.b.id);
      const rivalry_score = Math.round(p.races * 0.8 + closeness * 1.2 + (p.ptsA + p.ptsB) / 40 + Number(rel?.tension ?? 20) * 0.8);
      return {
        ...p,
        seasons: [...p.seasons].sort(),
        dominant: composite >= 0.5 ? p.a.name : p.b.name,
        garage_dominance_score: dominance,
        closeness,
        rivalry_score,
        relationship: rel ?? null
      };
    }).sort((x, y) => y.rivalry_score - x.rivalry_score).slice(0, 10);
    res.json(out);
  });
  router.get('/api/museum', (_req, res) => {
    const goat = computeGoatIndex(db).slice(0, 10);
    const teams = all(`
      SELECT t.id, t.name, t.color_primary team_color,
        COUNT(*) FILTER (WHERE sr.finishing_position=1 AND sr.session_type='race') wins,
        COALESCE(SUM(sr.points) FILTER (WHERE sr.session_type IN ('race','sprint')),0) pts
      FROM teams t
      JOIN driver_team_history dth ON dth.team_id = t.id
      JOIN seasons s ON s.year = dth.season
      LEFT JOIN session_results sr ON sr.driver_id = dth.driver_id
        AND sr.race_weekend_id IN (SELECT id FROM race_weekends WHERE season_id = s.id)
      GROUP BY t.id HAVING pts > 0 ORDER BY wins DESC LIMIT 8
    `);
    res.json({
      greatest_drivers: goat,
      greatest_teams: teams
    });
  });
  router.get('/api/hof/full', (_req, res) => {
    const goat = computeGoatIndex(db);
    const gridGoat = goat.filter(g => g.driver_id != null);
    const attrs = all(`
      SELECT da.*, d.name FROM driver_attributes da JOIN drivers d ON d.id = da.driver_id`);
    const wetWinners = all(`
      SELECT d.id, d.name, COUNT(*) n FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.finishing_position = 1 AND sr.session_type = 'race'
        AND rw.weather IN ('wet','heavy_rain','mixed','changing','extreme')
      GROUP BY d.id ORDER BY n DESC LIMIT 5`);
    const comebackKings = all(`
      SELECT d.id, d.name, COUNT(*) n, MAX(sr.grid_position) best FROM session_results sr
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.finishing_position = 1 AND sr.grid_position >= 10 AND sr.session_type = 'race'
      GROUP BY d.id ORDER BY n DESC LIMIT 5`);
    const heartbreaks = all(`
      WITH sp AS (
        SELECT rw.season_id, s.year, sr.driver_id, SUM(sr.points) pts
        FROM session_results sr JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        WHERE s.locked = 1 AND sr.session_type IN ('race','sprint')
        GROUP BY rw.season_id, sr.driver_id),
      rk AS (SELECT year, driver_id, pts, ROW_NUMBER() OVER (PARTITION BY season_id ORDER BY pts DESC) rn,
                    MAX(pts) OVER (PARTITION BY season_id) top FROM sp)
      SELECT d.id, d.name, rk.year, (rk.top - rk.pts) margin
      FROM rk JOIN drivers d ON d.id = rk.driver_id
      WHERE rk.rn = 2 ORDER BY margin ASC LIMIT 5`);
    const inductees = all(`
      SELECT h.*, d.name, csp.world_championships wc, csp.total_wins wins
      FROM hall_of_fame h JOIN drivers d ON d.id = h.driver_id
      LEFT JOIN career_stats_precomputed csp ON csp.driver_id = d.id
      ORDER BY wc DESC, wins DESC`);
    res.json({
      inductees: inductees.map(i => ({
        ...i,
        legacy: computeLegacy(db, Number(i.driver_id)),
        archetype: driverArchetype(db, Number(i.driver_id))
      })),
      categories: {
        goat_candidates: goat.slice(0, 8),
        qualifying_masters: attrs.sort((a, b) => b.qualifying_pace - a.qualifying_pace).slice(0, 5).map(a => ({
          id: a.driver_id,
          name: a.name,
          rating: a.qualifying_pace
        })),
        rain_masters: wetWinners,
        comeback_kings: comebackKings,
        championship_heartbreaks: heartbreaks,
        legends_of_history: all('SELECT * FROM historical_legends ORDER BY championships DESC, wins DESC')
      },
      induction_criteria: HOF_CRITERIA.map(c => c.label)
    });
  });
  router.post('/api/achievements/scan', (_req, res) => {
    res.json({
      ok: true,
      added: scanAchievements(db)
    });
  });
  router.post('/api/social/writing', (req, res) => {
    if (typeof req.body.enabled !== 'boolean') return res.status(400).json({
      error: 'Choose whether to enable AI writing.'
    });
    if (req.body.enabled && req.body.consent !== 'race-social-groq') return res.status(400).json({
      error: 'Approve sharing the listed race details with Groq first.'
    });
    db.prepare("INSERT OR REPLACE INTO experience_meta(key,value) VALUES('social-groq-consent',?)").run(req.body.enabled ? 'approved' : 'disabled');
    if (req.body.enabled) queueLatestSocial(db);
    res.json({
      enabled: remoteSocialEnabled(db)
    });
  });
  return router;
}
