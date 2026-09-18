function strHash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
export function buildRaceTelemetry(db, weekendId) {
  const get = (q, ...p) => db.prepare(q).get(...p);
  const all = (q, ...p) => db.prepare(q).all(...p);
  const w = get(`SELECT rw.id, rw.round_number, rw.weather, rw.race_name, s.year, t.name track, t.country, t.circuit_length_km len
    FROM race_weekends rw JOIN seasons s ON s.id=rw.season_id JOIN tracks t ON t.id=rw.track_id WHERE rw.id=?`, Number(weekendId));
  if (!w) return null;
  const rows = all(`SELECT sr.driver_id, d.name, sr.finishing_position fp, sr.grid_position gp, sr.qualifying_position qp,
      sr.dnf, sr.dnf_reason, sr.fastest_lap, sr.driver_of_day, t.color_primary color
    FROM session_results sr JOIN drivers d ON d.id=sr.driver_id
    JOIN driver_team_history dth ON dth.driver_id=d.id AND dth.season=?
    JOIN teams t ON t.id=dth.team_id
    WHERE sr.race_weekend_id=? AND sr.session_type='race'`, w.year, Number(weekendId));
  if (!rows.length) return null;
  const finishers = rows.filter(r => !r.dnf && r.fp != null).sort((a, b) => a.fp - b.fp);
  const winner = finishers[0] ?? null;
  const pole = rows.slice().sort((a, b) => (a.gp ?? 99) - (b.gp ?? 99))[0] ?? null;
  const flHolder = rows.find(r => r.fastest_lap) ?? null;
  const dnfs = rows.filter(r => r.dnf);
  const withGain = finishers.filter(r => r.gp).map(r => ({
    ...r,
    gain: r.gp - r.fp
  }));
  const biggestMover = withGain.slice().sort((a, b) => b.gain - a.gain)[0] ?? null;
  const biggestLoser = withGain.slice().sort((a, b) => a.gain - b.gain)[0] ?? null;
  const short = n => (n || '').split(' ').pop();
  const sectors = [{
    id: 'S1',
    name: 'Sector 1 · Launch & Turn 1',
    owner: pole?.name,
    color: pole?.color,
    note: pole ? `${short(pole.name)} converted pole position and controlled the run to the first corner.` : 'A clean getaway off the line.'
  }, {
    id: 'S2',
    name: 'Sector 2 · The Technical Middle',
    owner: biggestMover && biggestMover.gain > 0 ? biggestMover.name : winner?.name,
    color: biggestMover && biggestMover.gain > 0 ? biggestMover.color : winner?.color,
    note: biggestMover && biggestMover.gain > 0 ? `${short(biggestMover.name)} did the damage through the middle sector, carving up ${biggestMover.gain} place${biggestMover.gain > 1 ? 's' : ''} from P${biggestMover.gp}.` : `${winner ? short(winner.name) : 'The leader'} managed the tyres and held the gap.`
  }, {
    id: 'S3',
    name: 'Sector 3 · The Run to the Line',
    owner: (flHolder ?? winner)?.name,
    color: (flHolder ?? winner)?.color,
    note: flHolder ? `${short(flHolder.name)} lit up the final sector for the fastest lap of the race.` : 'A flat-out sprint to the flag.'
  }];
  const lapCount = get(`SELECT MAX(lap_number) n FROM lap_data WHERE race_weekend_id = ?`, Number(weekendId))?.n || null;
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const lastLapOf = did => get(`SELECT MAX(lap_number) n FROM lap_data WHERE race_weekend_id = ? AND driver_id = ?`, Number(weekendId), did)?.n;
  const flLapOf = did => get(`SELECT lap_number l FROM lap_data WHERE race_weekend_id = ? AND driver_id = ? ORDER BY (sector1_time+sector2_time+sector3_time) ASC LIMIT 1`, Number(weekendId), did)?.l;
  const realT = (lap, fallback) => lapCount && lap != null ? clamp01(lap / lapCount) : fallback;
  const moments = [];
  moments.push({
    t: realT(1, 0.02),
    type: 'start',
    label: `Lights out — ${pole ? short(pole.name) : 'the field'} leads away`,
    driver: pole?.name,
    color: pole?.color
  });
  if (biggestMover && biggestMover.gain > 1) moments.push({
    t: 0.30,
    type: 'overtake',
    label: `${short(biggestMover.name)} on the charge (P${biggestMover.gp}→P${biggestMover.fp})`,
    driver: biggestMover.name,
    color: biggestMover.color
  });
  dnfs.slice(0, 3).forEach((d, i) => moments.push({
    t: realT(lastLapOf(d.driver_id), 0.45 + i * 0.12),
    type: 'dnf',
    label: `${short(d.name)} out — ${(d.dnf_reason || 'retired').toLowerCase()}`,
    driver: d.name,
    color: d.color
  }));
  if (flHolder) moments.push({
    t: realT(flLapOf(flHolder.driver_id), 0.72),
    type: 'fastest_lap',
    label: `${short(flHolder.name)} — fastest lap`,
    driver: flHolder.name,
    color: flHolder.color
  });
  if (biggestLoser && biggestLoser.gain < -1) moments.push({
    t: 0.6,
    type: 'drop',
    label: `${short(biggestLoser.name)} tumbling (P${biggestLoser.gp}→P${biggestLoser.fp})`,
    driver: biggestLoser.name,
    color: biggestLoser.color
  });
  if (winner) moments.push({
    t: 0.98,
    type: 'flag',
    label: `${short(winner.name)} takes the win`,
    driver: winner.name,
    color: winner.color
  });
  moments.sort((a, b) => a.t - b.t);
  return {
    track: {
      name: w.track,
      country: w.country,
      length_km: w.len,
      seed: strHash(w.track || 'circuit')
    },
    race_name: w.race_name,
    year: w.year,
    round: w.round_number,
    weather: w.weather,
    headline: {
      winner: winner ? {
        name: winner.name,
        color: winner.color
      } : null,
      pole: pole ? {
        name: pole.name,
        color: pole.color,
        grid: pole.gp
      } : null,
      fastest_lap: flHolder ? {
        name: flHolder.name,
        color: flHolder.color
      } : null,
      driver_of_day: (rows.find(r => r.driver_of_day) ?? {}).name ?? null
    },
    sectors,
    moments,
    movers: {
      gainer: biggestMover && biggestMover.gain > 0 ? {
        name: biggestMover.name,
        from: biggestMover.gp,
        to: biggestMover.fp,
        gain: biggestMover.gain,
        color: biggestMover.color
      } : null,
      loser: biggestLoser && biggestLoser.gain < 0 ? {
        name: biggestLoser.name,
        from: biggestLoser.gp,
        to: biggestLoser.fp,
        drop: -biggestLoser.gain,
        color: biggestLoser.color
      } : null
    },
    dnfs: dnfs.map(d => ({
      name: d.name,
      reason: d.dnf_reason || 'Retired',
      color: d.color
    }))
  };
}
