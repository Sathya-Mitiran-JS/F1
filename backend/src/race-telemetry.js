import { weekendInfo, raceRows, qualifyingRows, many } from './experience.js';
import { extractWinningPass, anchorWinningPass } from './reconstruction-events.js';
import { extractRaceNoteEvents } from './race-note-events.js';
const round = v => Math.round(v * 1000) / 1000;
export function buildEstimatedTelemetry(db, id) {
  const w = weekendInfo(db, id);
  if (!w) return null;
  const results = raceRows(db, id),
    quali = qualifyingRows(db, id);
  if (!results.length) return {
    available: false,
    drivers: [],
    lap_count: 0,
    message: 'Record the race to build its lap reconstruction.'
  };
  const timing = many(db, 'SELECT * FROM session_timing WHERE weekend_id=?', id),
    getTime = (did, session) => timing.find(t => t.driver_id === did && t.session === session);
  const length = w.circuit_length_km || 5.2,
    notes = w.race_notes ?? '',
    lapMention = notes.match(/(?:race (?:length|distance)|total|race of)\s*[:=]?\s*(\d+)\s*laps/i);
  const lapCount = Math.max(1, Math.min(200, w.entered_laps || Number(lapMention?.[1]) || Math.round(305 / length)));
  const speed = /monaco/i.test(w.race_name) ? 158 : /italian|monza/i.test(w.race_name) ? 252 : /saudi|jeddah/i.test(w.race_name) ? 237 : 211,
    benchmark = length / speed * 3600;
  const safety = [...notes.matchAll(/(?:safety car|\bsc\b)(?:[^.\n]{0,28}?)lap\s*(\d+)/ig)].map(m => Number(m[1])).filter(l => l > 0 && l <= lapCount);
  const field = results.map((r, i) => {
    const qt = getTime(r.driver_id, 'qualifying'),
      rt = getTime(r.driver_id, 'race'),
      q = quali.find(d => d.driver_id === r.driver_id);
    return {
      driver_id: r.driver_id,
      name: r.name,
      team: r.team,
      team_color: r.team_color,
      grid: r.grid_position ?? q?.position ?? i + 1,
      finish: r.finishing_position,
      dnf: !!r.dnf,
      dnf_reason: r.dnf_reason,
      fastest_lap: !!r.fastest_lap,
      qualifying_time: qt?.lap_seconds ?? round(benchmark + ((q?.position ?? r.qualifying_position ?? i + 1) - 1) * .087),
      qualifying_source: qt?.lap_seconds ? 'entered' : 'estimated',
      race_best: rt?.lap_seconds ?? round(benchmark + 2.1 + (r.finishing_position ?? results.length) * .073),
      race_source: rt?.lap_seconds ? 'entered' : 'estimated',
      sectors: [1, 2, 3].map(s => ({
        sector: s,
        fastest: !!rt?.[`sector${s}`],
        source: rt?.[`sector${s}`] ? 'entered' : 'estimated'
      })),
      laps: []
    };
  });
  const incidentData = extractRaceNoteEvents({
    notes,
    report: w.narrative ?? '',
    drivers: field,
    lapCount
  });
  for (const d of field) {
    d.position_changes = incidentData.events.filter(e => e.driver_id === d.driver_id && e.kind === 'position_change');
    d.finish_gap = incidentData.events.find(e => e.driver_id === d.driver_id && e.kind === 'finish_gap') ?? null;
    d.retirement = incidentData.events.find(e => e.driver_id === d.driver_id && e.kind === 'retirement') ?? null;
    d.penalty_notice = incidentData.events.find(e => e.driver_id === d.driver_id && e.kind === 'penalty_notice') ?? null;
    d.penalty = incidentData.events.find(e => e.driver_id === d.driver_id && e.kind === 'penalty') ?? null;
  }
  let finishOrder = field.filter(d => !d.dnf).sort((a, b) => a.finish - b.finish);
  const penaltyDrivers = finishOrder.filter(d => d.penalty).sort((a, b) => a.penalty.on_track_finish - b.penalty.on_track_finish),
    claims = new Set();
  for (const d of penaltyDrivers) {
    if (claims.has(d.penalty.on_track_finish) || d.penalty.on_track_finish > finishOrder.length) {
      incidentData.flags.push(`The on-track finishing position for ${d.name} conflicts with another position or the number of finishers; check the notes.`);
      incidentData.events = incidentData.events.filter(e => e !== d.penalty);
      d.penalty = null;
      continue;
    }
    claims.add(d.penalty.on_track_finish);
  }
  const fixed = penaltyDrivers.filter(d => d.penalty),
    remaining = finishOrder.filter(d => !d.penalty);
  finishOrder = Array.from({
    length: finishOrder.length
  }, (_, i) => fixed.find(d => d.penalty.on_track_finish === i + 1) ?? remaining.shift());
  for (const [i, d] of finishOrder.entries()) d.on_track_finish = d.penalty_notice ? null : fixed.length ? i + 1 : d.finish;
  const anchors = extractWinningPass({
      notes,
      report: w.narrative ?? '',
      drivers: field.map(d => ({
        ...d,
        finish: d.on_track_finish ?? d.finish
      })),
      lapCount
    }),
    winningPass = anchors.event;
  const marked = field.find(d => d.fastest_lap);
  if (marked && marked.race_source === 'estimated') marked.race_best = round(Math.min(...field.map(d => d.race_best)) - .125);
  const flags = [...anchors.flags, ...incidentData.flags];
  if (marked && field.some(d => d.driver_id !== marked.driver_id && d.race_best < marked.race_best)) flags.push('An entered lap is quicker than the selected fastest-lap driver. Check the recorded times or fastest-lap selection.');
  for (const d of field) {
    d.sectors = d.sectors.map((s, i) => ({
      ...s,
      seconds: round(d.race_best * [.31, .37, .32][i])
    }));
    d.sectors[2].seconds = round(d.race_best - d.sectors[0].seconds - d.sectors[1].seconds);
    if (d.dnf && !d.retirement?.lap) flags.push(`${d.name}: retirement lap not recorded. No retirement lap or position has been invented.`);
  }
  for (let lap = 0; lap <= lapCount; lap++) {
    const progress = lap / lapCount;
    const active = field.filter(d => !d.dnf || lap === 0 || d.retirement?.lap != null && lap < d.retirement.lap);
    const projected = [...active].sort((a, b) => {
      if (lap === 0) return a.grid - b.grid;
      if (lap === lapCount) return (a.on_track_finish ?? a.finish) - (b.on_track_finish ?? b.finish);
      const trajectory = d => {
        if (d.dnf) {
          const end = Math.max(1, d.retirement.lap - 1),
            p = Math.min(1, lap / end),
            target = d.retirement.position ?? d.grid;
          return d.grid + (target - d.grid) * p + Math.sin(lap * .57 + d.driver_id) * Math.sin(Math.PI * p) * .8;
        }
        if (winningPass && lap < winningPass.lap && [winningPass.ahead, winningPass.behind].includes(d.driver_id)) {
          const p = lap / Math.max(1, winningPass.lap - 1),
            target = d.driver_id === winningPass.ahead ? 2 : 1;
          return d.grid + (target - d.grid) * p + Math.sin(lap * .57 + d.driver_id) * Math.sin(Math.PI * p) * .8;
        }
        if (d.position_changes.length) {
          const points = [{
            lap: 0,
            position: d.grid
          }, ...d.position_changes.flatMap(e => [{
            lap: Math.max(0, e.lap - 1),
            position: e.from_position
          }, {
            lap: e.lap,
            position: e.to_position
          }]), {
            lap: lapCount,
            position: d.on_track_finish ?? d.finish
          }].sort((a, b) => a.lap - b.lap);
          const right = points.find(x => x.lap >= lap) ?? points.at(-1),
            left = points.filter(x => x.lap < lap).at(-1) ?? points[0];
          return left.position + (right.position - left.position) * (lap - left.lap) / Math.max(1, right.lap - left.lap);
        }
        return d.grid + ((d.on_track_finish ?? d.finish) - d.grid) * progress + Math.sin(lap * .57 + d.driver_id) * Math.sin(Math.PI * progress) * 1.6;
      };
      return trajectory(a) - trajectory(b) || a.driver_id - b.driver_id;
    });
    let order = anchorWinningPass(projected, winningPass, lap, lapCount);
    const retiring = order.filter(d => lap > 0 && d.retirement?.lap === lap + 1 && d.retirement.position);
    for (const d of retiring.sort((a, b) => a.retirement.position - b.retirement.position)) {
      order = order.filter(x => x !== d);
      order.splice(Math.min(d.retirement.position - 1, order.length), 0, d);
    }
    const crashAnchors = order.flatMap(d => d.position_changes.flatMap(e => lap === e.lap ? [{
      d,
      position: e.to_position
    }] : lap === e.lap - 1 && lap > 0 ? [{
      d,
      position: e.from_position
    }] : []));
    for (const a of crashAnchors.sort((a, b) => a.position - b.position)) {
      order = order.filter(d => d !== a.d);
      order.splice(Math.min(a.position - 1, order.length), 0, a.d);
    }
    order.forEach((d, index) => {
      const end = d.dnf ? (d.retirement?.lap ?? 1) - 1 : lapCount,
        bestLap = Math.max(1, Math.floor(end * .86) - d.driver_id % 3),
        pitLap = Math.max(2, Math.floor(lapCount * (.38 + d.driver_id % 4 * .025))),
        pit = lap === pitLap && lapCount > 5,
        sc = safety.some(s => lap >= s && lap < s + 3);
      const seconds = lap === bestLap ? d.race_best : d.race_best + 1.1 + 2.2 * (1 - progress) + Math.abs(Math.sin(lap * .7 + d.driver_id)) * .38 + (pit ? 21 : 0) + (sc ? 24 : 0);
      const incidentAnchor = retiring.includes(d);
      const positionSource = crashAnchors.some(a => a.d === d) ? 'race notes; crash position anchor (within-lap timing unknown)' : lap === 0 ? 'saved grid' : incidentAnchor ? `${d.retirement.source}; position before retirement, approach timing estimated` : lap === lapCount ? fixed.length ? 'on-track order reconstructed from penalty notes' : 'saved result' : winningPass && [winningPass.lap - 1, winningPass.lap].includes(lap) && [winningPass.ahead, winningPass.behind].includes(d.driver_id) ? winningPass.source : 'estimated';
      d.laps.push({
        lap,
        position: lap === 0 ? d.grid : lap === lapCount ? d.on_track_finish : index + 1,
        gap: round(index * (.48 + lap * .043)),
        lap_time: lap ? round(seconds) : null,
        compound: lap < pitLap ? 'medium' : 'hard',
        pit,
        sc,
        estimated: true,
        position_source: positionSource
      });
    });
  }
  const gapEvents = incidentData.events.filter(e => e.kind === 'finish_gap');
  if (gapEvents.length) {
    const anchors = new Map([[1, 0]]);
    for (const e of gapEvents) anchors.set(e.direction === 'ahead of' ? 2 : e.on_track_finish, e.seconds);
    const sorted = [...anchors].sort((a, b) => a[0] - b[0]),
      interval = .48 + lapCount * .043;
    for (const d of field) {
      if (d.dnf || !d.on_track_finish) continue;
      const pos = d.on_track_finish,
        left = sorted.filter(a => a[0] <= pos).at(-1),
        right = sorted.find(a => a[0] >= pos);
      const gap = anchors.get(pos) ?? (right ? left[1] + (right[1] - left[1]) * (pos - left[0]) / (right[0] - left[0]) : left[1] + (pos - left[0]) * interval);
      const end = d.laps.at(-1);
      end.gap = round(gap);
      end.gap_source = anchors.has(pos) ? 'race notes; on-track finish before penalties' : 'estimated around recorded finish gaps';
      for (const s of d.laps) {
        if (s.lap === lapCount) continue;
        const rank = s.position,
          l = sorted.filter(a => a[0] <= rank).at(-1),
          r = sorted.find(a => a[0] >= rank);
        const target = anchors.get(rank) ?? (r ? l[1] + (r[1] - l[1]) * (rank - l[0]) / (r[0] - l[0]) : l[1] + (rank - l[0]) * interval),
          weight = Math.pow(s.lap / lapCount, 2);
        s.gap = round(s.gap * (1 - weight) + target * weight);
        s.gap_source = 'estimated approach to recorded finish gap';
      }
    }
  }
  const events = incidentData.events.map(e => ({
    ...e,
    label: e.summary ?? (e.kind === 'penalty_notice' ? `${e.name}: ${e.seconds ? e.seconds + 's ' : ''}penalty · classified P${e.classified_finish ?? '?'} · on-track finish unknown` : e.kind === 'retirement' ? `${e.name}: ${e.final_lap ? 'final-lap ' : ''}DNF${e.position ? ` after reaching P${e.position}` : ''}${e.cause ? ` · ${e.cause}` : ''}` : `${e.name}: P${e.on_track_finish} on track → P${e.classified_finish} classified${e.seconds ? ` · ${e.seconds}s penalty` : ''}`)
  }));
  if (winningPass) events.unshift({
    ...winningPass,
    id: 'winning-pass',
    label: `${field.find(d => d.driver_id === winningPass.ahead).name} passes ${field.find(d => d.driver_id === winningPass.behind).name} for the on-track win`,
    kind: 'winning_pass'
  });
  return {
    available: true,
    estimated: true,
    source: 'Estimated reconstruction',
    reconstruction_version: 5,
    lap_count: lapCount,
    lap_count_source: w.entered_laps ? 'entered' : lapMention ? 'race notes' : 'full-distance track estimate',
    track: w.circuit_name ?? w.track_name,
    drivers: field,
    safety_cars: safety,
    notes,
    flags,
    events,
    report_reviewed: !!w.narrative,
    explanation: 'The trace shows completed laps and the on-track finishing order. Recorded retirement laps end the trace before the incomplete lap; the event marker shows the retirement and last-known position. Penalties change the classification, not the on-track trace. Race notes take priority over the report. Unrecorded movements, the timing of a position reached before retirement, intermediate gaps, tyres and unsupplied times are estimates. Supplied finish gaps anchor the gap chart before penalties; they do not establish total race time or individual lap times. Crash-and-continue notes anchor the positions immediately before and after the incident; within-lap timing remains unknown. An unrecorded retirement lap remains unknown. If only a penalty is recorded, its on-track finish remains unknown and the approach is estimated.'
  };
}
