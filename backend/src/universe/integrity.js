import { marketValue } from './negotiations.js';
const all = (db, q, ...p) => db.prepare(q).all(...p);
const get = (db, q, ...p) => db.prepare(q).get(...p);
export function auditIntegrity(db) {
  const anomalies = [];
  const add = (kind, detail) => anomalies.push({
    kind,
    detail
  });
  const byDriver = {};
  for (const r of all(db, `SELECT dc.id, dc.driver_id, d.name, dc.start_season s, dc.end_season e, dc.status, dc.salary_m
    FROM driver_contracts dc JOIN drivers d ON d.id = dc.driver_id WHERE dc.status = 'active' ORDER BY dc.driver_id, dc.start_season`)) {
    (byDriver[r.driver_id] ??= []).push(r);
  }
  for (const did in byDriver) {
    const cs = byDriver[did];
    for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < cs.length; j++) {
        if (cs[i].s <= cs[j].e && cs[j].s <= cs[i].e) add('contract_overlap', `${cs[i].name}: #${cs[i].id}[${cs[i].s}-${cs[i].e}] ∩ #${cs[j].id}[${cs[j].s}-${cs[j].e}]`);
      }
    }
    const cap = Math.max(marketValue(db, Number(did)) * 5, 20);
    for (const c of cs) if (c.salary_m != null && c.salary_m > cap) add('runaway_salary', `${c.name}: $${c.salary_m}M > cap $${Math.round(cap)}M (#${c.id})`);
  }
  for (const r of all(db, `SELECT d.name, COUNT(*) n FROM driver_contracts dc JOIN drivers d ON d.id = dc.driver_id
    WHERE dc.status = 'active' GROUP BY dc.driver_id HAVING n > 1`)) add('multiple_active_contracts', `${r.name}: ${r.n} active`);
  const cur = get(db, 'SELECT year FROM seasons WHERE is_current = 1')?.year;
  if (cur != null) {
    for (const r of all(db, `SELECT t.id, t.name, COUNT(dth.driver_id) n
      FROM teams t LEFT JOIN team_attributes ta ON ta.team_id = t.id
      LEFT JOIN driver_team_history dth ON dth.team_id = t.id AND dth.season = ?
      WHERE COALESCE(ta.status,'active') != 'eliminated' AND t.is_historical_only=0
      AND (t.founded_year IS NULL OR t.founded_year <= ?)
      GROUP BY t.id HAVING n != 2`, cur, cur)) add('roster_size', `${r.name}: ${r.n} driver(s) in ${cur}`);
    for (const r of all(db, `SELECT d.name, COUNT(DISTINCT dth.team_id) n FROM driver_team_history dth
      JOIN drivers d ON d.id = dth.driver_id WHERE dth.season = ? GROUP BY dth.driver_id HAVING n > 1`, cur)) add('double_seat', `${r.name}: ${r.n} teams in ${cur}`);
    for (const r of all(db, `SELECT dth.season yr, t.name, COUNT(*) n FROM driver_team_history dth
      JOIN teams t ON t.id = dth.team_id LEFT JOIN team_attributes ta ON ta.team_id = t.id
      WHERE dth.season >= ? AND COALESCE(ta.status,'active') != 'eliminated' GROUP BY dth.season, t.id HAVING n > 2`, cur)) add('roster_overfull', `${r.name}: ${r.n} drivers in ${r.yr}`);
  }
  if (anomalies.length) {
    console.warn(`[integrity] ${anomalies.length} anomaly(ies) found:`);
    for (const a of anomalies.slice(0, 25)) console.warn(`  · ${a.kind}: ${a.detail}`);
  } else {
    console.log('[integrity] clean — no contract/roster anomalies.');
  }
  return {
    ok: anomalies.length === 0,
    count: anomalies.length,
    anomalies
  };
}
