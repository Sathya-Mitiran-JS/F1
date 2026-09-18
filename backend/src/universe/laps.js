function mulberry32(a) {
  return function () {
    a |= 0;
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function strHash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < String(str).length; i++) {
    h ^= String(str).charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DRY_COMPOUNDS = ['soft', 'medium', 'hard'];
const WET_COMPOUNDS = ['inter', 'wet'];
export function generateLapData(db, weekendId) {
  const w = get(db, `SELECT rw.id, rw.weather, rw.sim_details, t.circuit_length_km len, t.name track
    FROM race_weekends rw JOIN tracks t ON t.id = rw.track_id WHERE rw.id = ?`, Number(weekendId));
  if (!w) return {
    ok: false
  };
  const results = all(db, `SELECT driver_id, grid_position gp, finishing_position fp, dnf, fastest_lap fl
    FROM session_results WHERE race_weekend_id = ? AND session_type = 'race'`, Number(weekendId));
  if (results.length < 2) return {
    ok: false,
    reason: 'no race'
  };
  db.prepare('DELETE FROM lap_data WHERE race_weekend_id = ?').run(Number(weekendId));
  const rand = mulberry32(strHash(w.track || 'circuit') ^ Number(weekendId) * 2654435761);
  const field = results.length;
  const trackLen = Number(w.len) || 5.0;
  const lapCount = clamp(Math.round(305 / trackLen), 44, 70);
  const wet = w.weather === 'wet';
  const mixed = w.weather === 'mixed';
  const baseLap = 78 + trackLen * 3;
  const compounds = wet ? WET_COMPOUNDS : DRY_COMPOUNDS;
  const plan = results.map(r => {
    const startPos = r.gp ?? r.fp ?? Math.ceil(field / 2);
    const endPos = r.dnf ? clamp(field - Math.floor(rand() * 4), 1, field) : r.fp ?? field;
    const dnfLap = r.dnf ? clamp(3 + Math.floor(rand() * (lapCount - 6)), 3, lapCount - 1) : null;
    const nStops = (mixed ? 2 : 0) + (lapCount > 55 ? 2 : 1) - (rand() < 0.3 ? 1 : 0);
    const stops = clamp(nStops, 1, 3);
    const pitLaps = [];
    for (let s = 1; s <= stops; s++) pitLaps.push(clamp(Math.round(lapCount * s / (stops + 1) + (rand() * 6 - 3)), 2, lapCount - 2));
    const stints = [];
    let startC = wet ? 'wet' : rand() < 0.5 ? 'soft' : 'medium';
    stints.push(startC);
    for (let s = 0; s < stops; s++) stints.push(compounds[Math.floor(rand() * compounds.length)]);
    return {
      ...r,
      startPos,
      endPos,
      dnfLap,
      pitLaps,
      stints
    };
  });
  const scWindows = [];
  const scChance = wet ? 0.5 : mixed ? 0.35 : 0.28;
  for (let k = 0; k < 2; k++) {
    if (rand() < scChance - k * 0.15) {
      const startLap = clamp(4 + Math.floor(rand() * (lapCount - 10)), 4, lapCount - 5);
      scWindows.push({
        start: startLap,
        end: startLap + 2 + Math.floor(rand() * 2),
        type: rand() < 0.5 ? 'SC' : 'VSC'
      });
    }
  }
  const scActive = lap => scWindows.find(s => lap >= s.start && lap <= s.end) || null;
  const ins = db.prepare(`INSERT INTO lap_data
    (race_weekend_id, driver_id, lap_number, position, gap_to_leader_seconds, tire_compound, tire_age, pit_stop, sector1_time, sector2_time, sector3_time)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  const ease = x => x * x * (3 - 2 * x);
  let began = false;
  try {
    db.exec('BEGIN');
    began = true;
  } catch {
    began = false;
  }
  try {
    for (let lap = 1; lap <= lapCount; lap++) {
      const prog = ease(lap / lapCount);
      const amp = (1 - prog) * (field * 0.35);
      const sc = scActive(lap);
      const active = plan.filter(p => p.dnfLap == null || lap <= p.dnfLap);
      const scored = active.map(p => {
        const noise = (rand() - 0.5) * amp;
        const score = p.startPos + (p.endPos - p.startPos) * prog + noise;
        return {
          p,
          score
        };
      }).sort((a, b) => a.score - b.score);
      let cumGap = 0;
      scored.forEach((s, i) => {
        const pos = i + 1;
        const perGap = sc ? 0.25 + rand() * 0.3 : 0.4 + rand() * 1.5;
        cumGap = pos === 1 ? 0 : cumGap + perGap;
        const {
          pitLaps,
          stints
        } = s.p;
        const stintsBefore = pitLaps.filter(pl => pl < lap).length;
        const lastPit = pitLaps.filter(pl => pl < lap).sort((a, b) => b - a)[0] ?? 0;
        const compound = stints[Math.min(stintsBefore, stints.length - 1)];
        const tireAge = lap - lastPit;
        const isPit = pitLaps.includes(lap) ? 1 : 0;
        const deg = (compound === 'soft' ? 0.09 : compound === 'medium' ? 0.05 : 0.03) * tireAge;
        const scPenalty = sc ? sc.type === 'SC' ? baseLap * 0.35 : baseLap * 0.18 : 0;
        const lapTime = baseLap + deg + scPenalty + (pos - 1) * 0.15 + (rand() - 0.5) * 0.8 + (isPit ? 22 : 0);
        const s1 = lapTime * 0.32,
          s2 = lapTime * 0.40,
          s3 = lapTime * 0.28;
        ins.run(Number(weekendId), s.p.driver_id, lap, pos, Math.round(cumGap * 100) / 100, compound, tireAge, isPit, Math.round(s1 * 1000) / 1000, Math.round(s2 * 1000) / 1000, Math.round(s3 * 1000) / 1000);
      });
    }
    if (began) db.exec('COMMIT');
  } catch (e) {
    if (began) db.exec('ROLLBACK');
    throw e;
  }
  const notes = [];
  for (const p of plan) {
    const gained = p.gp != null && p.fp != null && !p.dnf ? p.gp - p.fp : 0;
    const name = get(db, 'SELECT name FROM drivers WHERE id = ?', p.driver_id)?.name;
    if (gained >= 4 && p.pitLaps.length) notes.push(`${name} made an aggressive ${p.pitLaps.length}-stop work, gaining ${gained} places (first stop lap ${p.pitLaps[0]})`);
    if (gained <= -4) notes.push(`${name} slid ${-gained} places as the strategy fell the wrong way`);
  }
  for (const s of scWindows) notes.push(`${s.type} deployed laps ${s.start}-${s.end}`);
  let sd = {};
  try {
    sd = w.sim_details ? JSON.parse(w.sim_details) : {};
  } catch {}
  sd.strategy_notes = [...new Set([...(sd.strategy_notes ?? []), ...notes])].slice(0, 8);
  sd.safety_car_laps = scWindows;
  sd.lap_count = lapCount;
  db.prepare('UPDATE race_weekends SET sim_details = ?, safety_cars = ? WHERE id = ?').run(JSON.stringify(sd), scWindows.length, Number(weekendId));
  return {
    ok: true,
    laps: lapCount,
    drivers: field,
    safety_cars: scWindows.length,
    rows: lapCount * field
  };
}
export function getLapData(db, weekendId) {
  const rows = all(db, `SELECT ld.*, d.name driver FROM lap_data ld JOIN drivers d ON d.id = ld.driver_id
    WHERE ld.race_weekend_id = ? ORDER BY ld.lap_number, ld.position`, Number(weekendId));
  if (!rows.length) return {
    weekend_id: Number(weekendId),
    available: false,
    laps: []
  };
  const byDriver = {};
  for (const r of rows) (byDriver[r.driver_id] ??= {
    driver_id: r.driver_id,
    name: r.driver,
    laps: []
  }).laps.push({
    lap: r.lap_number,
    position: r.position,
    gap: r.gap_to_leader_seconds,
    compound: r.tire_compound,
    tire_age: r.tire_age,
    pit: !!r.pit_stop
  });
  const lapCount = Math.max(...rows.map(r => r.lap_number));
  return {
    weekend_id: Number(weekendId),
    available: true,
    lap_count: lapCount,
    drivers: Object.values(byDriver)
  };
}
