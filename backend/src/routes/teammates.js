import { Router } from 'express';
export function teammatesRouter(db) {
  const router = Router();
  router.get('/api/teammates', (_req, res) => {
    const rows = db.prepare(`
      SELECT s.year, t.id AS team_id, t.name AS team, t.color_primary AS team_color,
             sr.driver_id, d.name AS driver,
             sr.race_weekend_id, sr.session_type,
             sr.qualifying_position, sr.finishing_position, sr.classified,
             sr.points
      FROM session_results sr
      JOIN race_weekends rw ON rw.id = sr.race_weekend_id
      JOIN seasons s ON s.id = rw.season_id
      JOIN driver_team_history dth ON dth.driver_id = sr.driver_id AND dth.season = s.year
      JOIN teams t ON t.id = dth.team_id
      JOIN drivers d ON d.id = sr.driver_id
      WHERE sr.session_type IN ('race','sprint')
      ORDER BY s.year, rw.round_number
    `).all();
    const groups = {};
    for (const r of rows) {
      const key = `${r.race_weekend_id}:${r.session_type}:${r.team_id}`;
      (groups[key] ??= []).push(r);
    }
    const pairs = {};
    for (const list of Object.values(groups)) {
      if (list.length < 2) continue;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const [x, y] = Number(list[i].driver_id) < Number(list[j].driver_id) ? [list[i], list[j]] : [list[j], list[i]];
          const pk = `${x.driver_id}-${y.driver_id}-${x.team_id}`;
          const p = pairs[pk] ??= {
            team: x.team,
            team_color: x.team_color,
            a: {
              id: Number(x.driver_id),
              name: x.driver
            },
            b: {
              id: Number(y.driver_id),
              name: y.driver
            },
            seasons: new Set(),
            races: 0,
            sprints: 0,
            quali: {
              a: 0,
              b: 0
            },
            race_h2h: {
              a: 0,
              b: 0
            },
            sprint_h2h: {
              a: 0,
              b: 0
            },
            wins: {
              a: 0,
              b: 0
            },
            podiums: {
              a: 0,
              b: 0
            },
            poles: {
              a: 0,
              b: 0
            },
            points: {
              a: 0,
              b: 0
            },
            double_podiums: 0,
            double_points: 0,
            one_twos: 0,
            double_dnfs: 0,
            _gapSum: 0,
            _gapN: 0
          };
          p.seasons.add(x.year);
          const ra = x,
            rb = y;
          p.points.a += ra.points || 0;
          p.points.b += rb.points || 0;
          const fa = ra.classified ? ra.finishing_position : null;
          const fb = rb.classified ? rb.finishing_position : null;
          if (x.session_type === 'race') {
            p.races++;
            if (ra.qualifying_position != null && rb.qualifying_position != null) {
              if (ra.qualifying_position < rb.qualifying_position) p.quali.a++;else if (rb.qualifying_position < ra.qualifying_position) p.quali.b++;
            }
            if (ra.qualifying_position === 1) p.poles.a++;
            if (rb.qualifying_position === 1) p.poles.b++;
            if (fa != null && fb != null) {
              p._gapSum += fa - fb;
              p._gapN++;
            }
            if (fa != null && fb != null) fa < fb ? p.race_h2h.a++ : p.race_h2h.b++;else if (fa != null && fb == null) p.race_h2h.a++;else if (fb != null && fa == null) p.race_h2h.b++;else p.double_dnfs++;
            if (fa === 1) p.wins.a++;
            if (fb === 1) p.wins.b++;
            const podA = fa != null && fa <= 3,
              podB = fb != null && fb <= 3;
            if (podA) p.podiums.a++;
            if (podB) p.podiums.b++;
            if (podA && podB) p.double_podiums++;
            if ((ra.points || 0) > 0 && (rb.points || 0) > 0) p.double_points++;
            if (fa != null && fb != null && Math.min(fa, fb) === 1 && Math.max(fa, fb) === 2) p.one_twos++;
          } else {
            p.sprints++;
            if (fa != null && fb != null) fa < fb ? p.sprint_h2h.a++ : p.sprint_h2h.b++;else if (fa != null && fb == null) p.sprint_h2h.a++;else if (fb != null && fa == null) p.sprint_h2h.b++;
          }
        }
      }
    }
    const champPos = (driverId, year) => {
      const standings = db.prepare(`
        SELECT sr.driver_id, SUM(sr.points) pts
        FROM session_results sr
        JOIN race_weekends rw ON rw.id = sr.race_weekend_id
        JOIN seasons s ON s.id = rw.season_id
        WHERE s.year = ? AND sr.session_type IN ('race','sprint')
        GROUP BY sr.driver_id ORDER BY pts DESC
      `).all(year);
      const idx = standings.findIndex(r => Number(r.driver_id) === driverId);
      return idx >= 0 ? idx + 1 : null;
    };
    const out = Object.values(pairs).map(p => {
      const seasons = [...p.seasons].sort();
      const {
        _gapSum,
        _gapN,
        ...rest
      } = p;
      return {
        ...rest,
        seasons,
        avg_gap: _gapN ? Math.round(_gapSum / _gapN * 100) / 100 : null,
        championship_finishes: seasons.map(y => ({
          season: y,
          a: champPos(p.a.id, y),
          b: champPos(p.b.id, y)
        }))
      };
    }).sort((x, y) => y.races - x.races);
    res.json(out);
  });
  return router;
}
