const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function assignToAcademy(db, prospectId, teamId) {
  const p = get(db, 'SELECT id, name, promoted FROM prospects WHERE id = ?', Number(prospectId));
  if (!p) throw new Error('Prospect not found');
  if (p.promoted) throw new Error('Prospect already on the grid');
  const t = get(db, `SELECT t.id, t.name, COALESCE(ta.status,'active') status FROM teams t
    LEFT JOIN team_attributes ta ON ta.team_id = t.id WHERE t.id = ?`, Number(teamId));
  if (!t) throw new Error('Team not found');
  if (t.status === 'eliminated') throw new Error('Cannot join a defunct team’s academy');
  db.prepare('UPDATE prospects SET academy_team_id = ? WHERE id = ?').run(Number(teamId), Number(prospectId));
  db.prepare(`INSERT INTO news (season, source, category, headline, summary, importance, team_id)
    VALUES ((SELECT year FROM seasons WHERE is_current=1),?,?,?,?,?,?)`).run('motorsport', 'driver_spotlight', `${p.name} joins the ${t.name} junior academy`, `${t.name} have added feeder-series talent ${p.name} to their driver development programme. A seat on the grid could follow if the progress comes.`, 2, Number(teamId));
  return {
    ok: true,
    prospect: p.name,
    team: t.name
  };
}
const STAT_COLS = ['qualifying_pace', 'race_pace', 'overtaking', 'consistency', 'wet_weather', 'aggression'];
export function developProspects(db, season) {
  const year = Number(season);
  if (get(db, 'SELECT 1 FROM prospect_dev_done WHERE season = ?', year)) return {
    season: year,
    skipped: true
  };
  const prospects = all(db, 'SELECT * FROM prospects WHERE promoted = 0 AND academy_team_id IS NOT NULL');
  const upd = db.prepare(`UPDATE prospects SET qualifying_pace=?, race_pace=?, overtaking=?, consistency=?,
    wet_weather=?, aggression=?, potential=?, development_stage=development_stage+1, age=age+1 WHERE id=?`);
  let developed = 0;
  for (const p of prospects) {
    const eng = Number(get(db, 'SELECT engineering FROM team_attributes WHERE team_id = ?', p.academy_team_id)?.engineering ?? 70);
    const factor = 0.7 + eng / 200;
    const seed = hash(Number(p.id) * 97 + year);
    const potential = Number(p.potential);
    const vals = {};
    STAT_COLS.forEach((col, i) => {
      const cur = Number(p[col]);
      const headroom = potential - cur;
      const jitter = hash(seed + i) % 3;
      const gain = headroom > 0 ? Math.round(headroom * 0.12 * factor) + jitter : 0;
      vals[col] = clamp(cur + gain, 40, Math.min(99, potential + 2));
    });
    const newPotential = clamp(potential + (seed % 5 === 0 ? 1 : 0), potential, 99);
    upd.run(vals.qualifying_pace, vals.race_pace, vals.overtaking, vals.consistency, vals.wet_weather, vals.aggression, newPotential, Number(p.id));
    developed++;
  }
  db.prepare('INSERT OR IGNORE INTO prospect_dev_done (season) VALUES (?)').run(year);
  return {
    season: year,
    developed
  };
}
