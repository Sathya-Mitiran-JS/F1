import { teamStrength } from './negotiations.js';
function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
const WET = ['light_rain', 'heavy_rain', 'changing', 'extreme'];
export function predictPodium(db, weekendId) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const all = (q, ...p) => db.prepare(q).all(...p);
  const w = get(`SELECT rw.id, rw.round_number, rw.race_name, rw.weather, rw.track_id, s.id season_id, s.year, t.name track
    FROM race_weekends rw JOIN seasons s ON s.id=rw.season_id JOIN tracks t ON t.id=rw.track_id WHERE rw.id=?`, Number(weekendId));
  if (!w) return null;
  const wet = WET.includes(w.weather);
  const grid = all('SELECT driver_id, team_id FROM driver_team_history WHERE season=?', w.year);
  if (!grid.length) return null;
  const scored = [];
  for (const g of grid) {
    const d = get('SELECT name FROM drivers WHERE id=?', g.driver_id);
    const team = get('SELECT name, color_primary color FROM teams WHERE id=?', g.team_id);
    const attr = get('SELECT qualifying_pace q, race_pace r, wet_weather ww, consistency c, overtaking o FROM driver_attributes WHERE driver_id=?', g.driver_id) ?? {};
    const car = teamStrength(db, g.team_id).strength;
    const form = all(`SELECT sr.finishing_position fp, sr.dnf FROM session_results sr
      JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id
      WHERE sr.driver_id=? AND sr.session_type='race'
        AND (s.year < ? OR (s.year=? AND rw.round_number < ?))
      ORDER BY s.year DESC, rw.round_number DESC LIMIT 4`, g.driver_id, w.year, w.year, w.round_number);
    const fins = form.filter(f => !f.dnf && f.fp != null).map(f => f.fp);
    const formScore = fins.length ? Math.max(0, 100 - (fins.reduce((a, b) => a + b, 0) / fins.length - 1) * 9) : 55;
    const hist = all(`SELECT AVG(sr.finishing_position) af FROM session_results sr
      JOIN race_weekends rw ON rw.id=sr.race_weekend_id
      WHERE sr.driver_id=? AND rw.track_id=? AND sr.session_type='race' AND sr.finishing_position IS NOT NULL`, g.driver_id, w.track_id)[0];
    const affinity = hist?.af != null ? Math.max(0, 100 - (Number(hist.af) - 1) * 9) : null;
    const pace = wet ? Number(attr.r ?? 60) * 0.4 + Number(attr.ww ?? 60) * 0.45 + Number(attr.q ?? 60) * 0.15 : Number(attr.r ?? 60) * 0.55 + Number(attr.q ?? 60) * 0.35 + Number(attr.o ?? 60) * 0.10;
    let score = car * 0.42 + pace * 0.30 + formScore * 0.16 + (affinity != null ? affinity * 0.12 : pace * 0.12);
    const noise = (hash(w.id * 131 + g.driver_id) % 100 / 100 - 0.5) * (wet ? 12 : 6);
    score += noise;
    scored.push({
      driver_id: g.driver_id,
      driver: d?.name,
      team: team?.name,
      color: team?.color,
      score,
      car,
      wet_edge: wet && Number(attr.ww ?? 0) >= 82,
      affinity
    });
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 8);
  const spread = 7.5;
  const exps = top.map(s => Math.exp(s.score / spread));
  const sum = exps.reduce((a, b) => a + b, 0);
  top.forEach((s, i) => {
    s.podium_pct = Math.round(1000 * exps[i] / sum) / 10;
  });
  const note = (s, i) => {
    if (i === 0) return s.wet_edge ? 'Rain specialist with the car to match — the one to beat.' : `${s.car >= 82 ? 'Fastest car' : 'In-form'} and the pace to convert. The tip for pole-to-flag.`;
    if (i === 1) return 'Right in the mix — a strong shout for the top step if the leader slips.';
    return s.wet_edge ? 'A wildcard if the heavens open.' : 'Completes the projected rostrum.';
  };
  const podium = top.slice(0, 3).map((s, i) => ({
    position: i + 1,
    driver: s.driver,
    driver_id: s.driver_id,
    team: s.team,
    color: s.color,
    podium_pct: s.podium_pct,
    note: note(s, i)
  }));
  const darkHorse = top.slice(3).sort((a, b) => b.wet_edge - a.wet_edge || b.podium_pct - a.podium_pct)[0];
  const ran = all(`SELECT d.name, sr.finishing_position fp FROM session_results sr JOIN drivers d ON d.id=sr.driver_id
    WHERE sr.race_weekend_id=? AND sr.session_type='race' AND sr.finishing_position<=3 AND sr.dnf=0
    ORDER BY sr.finishing_position`, Number(weekendId));
  return {
    race: {
      name: w.race_name,
      track: w.track,
      round: w.round_number,
      year: w.year,
      weather: w.weather || 'dry'
    },
    predicted: podium,
    dark_horse: darkHorse ? {
      driver: darkHorse.driver,
      driver_id: darkHorse.driver_id,
      team: darkHorse.team,
      color: darkHorse.color,
      podium_pct: darkHorse.podium_pct
    } : null,
    actual: ran.length ? ran.map(r => ({
      name: r.name,
      position: r.fp
    })) : null
  };
}
