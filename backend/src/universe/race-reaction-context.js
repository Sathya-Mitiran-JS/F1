import { driverRaceIncidents, isMechanicalReason, extractRaceNoteEvents } from '../race-note-events.js';
const all = (db, q, ...p) => db.prepare(q).all(...p);
const get = (db, q, ...p) => db.prepare(q).get(...p);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const short = name => String(name ?? '').split(' ').at(-1);
export function driverNoteFacts(notes, name) {
  const aliases = [name, name?.split(' ')[0], short(name)].filter(Boolean),
    pattern = new RegExp(`\\b(?:${aliases.map(esc).join('|')})\\b`, 'i');
  return String(notes ?? '').normalize('NFKC').split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => s && pattern.test(s));
}
export function assessPerformance(r) {
  const finish = r.fp ?? r.finishing_position,
    grid = r.gp ?? r.grid_position,
    quali = r.qp ?? r.qualifying_position,
    notes = driverNoteFacts(r.race_notes, r.name);
  const incidents = r.note_events ?? driverRaceIncidents(r),
    retirement = incidents.find(e => e.kind === 'retirement') ?? null,
    penalty = incidents.find(e => e.kind === 'penalty') ?? null,
    penaltyNotice = incidents.find(e => e.kind === 'penalty_notice') ?? null;
  const finishGap = incidents.find(e => e.kind === 'finish_gap') ?? null,
    positionChange = incidents.find(e => e.kind === 'position_change') ?? null;
  const dominantGap = finishGap?.direction === 'ahead of' && finishGap.on_track_finish === 1 && finishGap.seconds >= 20;
  const onTrackFinish = penaltyNotice ? null : penalty?.on_track_finish ?? finish;
  const gain = !r.dnf && grid > 0 && onTrackFinish > 0 ? grid - onTrackFinish : 0;
  const qGain = !r.dnf && quali > 0 && onTrackFinish > 0 ? quali - onTrackFinish : gain;
  const own = new RegExp(`\\b(?:${[r.name, r.name?.split(' ')[0], short(r.name)].filter(Boolean).map(esc).join('|')})\\b\\s+(?:(?:then|also|unfortunately)\\s+)?(?:spun|crashed|locked up|hit the (?:wall|barrier)|caused (?:a |the )?collision|received (?:a )?penalty)`, 'i');
  const reason = r.dnf_reason ?? '';
  const mechanical = !!positionChange?.mechanical || !!r.dnf && (retirement?.mechanical || isMechanicalReason(reason));
  const mistake = !mechanical && (notes.some(s => own.test(s)) || !!r.dnf && /driver error|self.inflicted|spin|hit the wall|crash/i.test(reason));
  const heartbreak = !!r.dnf && !!retirement?.final_lap && retirement?.position <= 3 && retirement?.position > 0;
  const lateWin = !r.dnf && finish === 1 && notes.some(s => /final|last/i.test(s) && /corner|turn|lap/i.test(s) && /win|victory|lead/i.test(s));
  const wet = /rain|wet|mixed|changing|extreme/i.test(r.weather ?? '');
  const poleLost = quali === 1 && (r.dnf || finish > 1);
  const exceptional = !r.dnf && (gain >= 10 || onTrackFinish <= 3 && grid >= 10 || !!r.grand_slam || lateWin || dominantGap || wet && onTrackFinish === 1);
  const poor = gain <= -7 || poleLost && !mechanical && !penalty && !penaltyNotice && (r.dnf || finish >= 6) || mistake;
  const bigPenalty = !!penalty && (penalty.classified_finish - penalty.on_track_finish >= 5 || penalty.on_track_finish === 1 || penalty.on_track_finish <= 3 && penalty.classified_finish > 3);
  const category = r.dnf ? heartbreak && mechanical ? 'last-lap-heartbreak' : mechanical ? 'reliability' : mistake ? 'mistake' : 'retirement' : penalty || penaltyNotice ? 'penalty' : mistake ? 'mistake' : lateWin ? 'last-gasp' : gain >= 8 ? 'comeback' : poleLost && finish >= 6 ? 'pole-collapse' : gain <= -7 ? 'slide' : r.grand_slam ? 'grand-slam' : finish === 1 ? 'win' : finish <= 3 ? 'podium' : (r.points ?? 0) > 0 ? 'points' : gain >= 4 ? 'recovery' : 'outside';
  return {
    finish,
    onTrackFinish,
    grid,
    quali,
    gain,
    qGain,
    notes,
    incidents,
    retirement,
    penalty,
    penaltyNotice,
    finishGap,
    positionChange,
    dominantGap,
    mechanical,
    mistake,
    heartbreak,
    lateWin,
    wet,
    poleLost,
    exceptional,
    poor,
    postCount: exceptional || poor || heartbreak || bigPenalty ? 20 : 10,
    category,
    label: heartbreak ? 'Final-lap heartbreak' : penalty || penaltyNotice ? 'Penalty aftermath' : exceptional ? 'Standout drive' : poor ? 'Under the microscope' : mechanical ? 'Reliability heartbreak' : r.dnf ? 'Retirement' : 'Race reaction'
  };
}
export function followerChange(r, followers) {
  const p = assessPerformance(r),
    parts = [];
  const add = (label, value) => {
    if (value) parts.push({
      label,
      value
    });
  };
  if (r.dnf) {
    add(p.mechanical ? 'Mechanical retirement; sympathy outweighs lost exposure' : p.mistake ? 'Recorded mistake and retirement' : 'Retirement without a confirmed driver error', p.mechanical ? 1500 : p.mistake ? -48000 : -6000);
    if (p.poleLost && !p.mechanical) add('Pole opportunity lost', -18000);
    if (p.retirement?.position > 0) {
      add(`Reached P${p.retirement.position} before retirement`, Math.max(0, p.grid - p.retirement.position) * 8500);
      if (p.heartbreak && p.mechanical) add('Final-lap mechanical heartbreak after a front-running drive', p.retirement.position === 1 ? 160000 : 65000);
    }
  } else {
    add(p.finish === 1 ? 'Grand Prix victory' : p.finish <= 3 ? 'Podium finish' : r.points > 0 ? 'Points finish' : 'Outside the points', p.finish === 1 ? 140000 : p.finish <= 3 ? 65000 : r.points > 0 ? 14000 : -3000);
    if (!p.penaltyNotice) add(`Grid P${p.grid} → ${p.penalty ? 'on-track ' : ''}P${p.onTrackFinish}: ${p.gain >= 0 ? '+' : ''}${p.gain} places`, p.gain * 8500);
    add('Qualifying-to-finish adjustment', (p.qGain - p.gain) * 2500);
    if (p.quali === 1 && !p.penaltyNotice) add(p.onTrackFinish === 1 ? 'Pole converted on track' : 'Pole not converted on track', p.onTrackFinish === 1 ? 24000 : p.onTrackFinish <= 3 ? -8000 : -42000);
    if (p.penaltyNotice) add('Recorded penalty; on-track finish unknown', -10000);
    if (p.penalty) {
      add(`Penalty: P${p.penalty.on_track_finish} on track → P${p.penalty.classified_finish} classified`, -Math.max(0, p.penalty.classified_finish - p.penalty.on_track_finish) * 4500);
      if (p.onTrackFinish === 1) add('First across the line; victory lost to penalty', 70000);
    }
    if (p.dominantGap) add(`Recorded winning margin: ${p.finishGap.seconds}s ahead of P2`, Math.min(100000, p.finishGap.seconds * 1500));
    if (p.exceptional) add(p.lateWin ? 'Final-lap winning move' : p.gain >= 10 ? 'Exceptional comeback' : 'Exceptional racecraft', p.lateWin ? 180000 : p.gain >= 10 ? 220000 : 100000);
    if (p.wet && (p.finish <= 3 || p.gain >= 5)) add('Performance in wet or changing conditions', 30000);
    if (p.mistake) add('Recorded driving mistake', -35000);
  }
  if (r.fastest_lap) add('Fastest-lap recognition (no championship bonus)', 12000);
  if (r.driver_of_day) add('Driver of the Day', 28000);
  const scale = Math.max(.6, Math.min(2, Math.sqrt(Math.max(50000, followers) / 2500000)));
  const raw = Math.round(parts.reduce((n, p) => n + p.value, 0) * scale),
    delta = Math.max(50000, followers + raw) - followers;
  return {
    delta,
    followers: followers + delta,
    reason: parts.map(p => p.label).join(' · '),
    components: parts,
    performance: p
  };
}
export function socialRaceList(db, id) {
  return all(db, `SELECT rw.id weekend_id,rw.race_name,rw.round_number,s.year,sr.finishing_position finish,sr.dnf,rw.result_origin FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id WHERE sr.driver_id=? AND sr.session_type='race' ORDER BY s.year DESC,rw.round_number DESC`, Number(id));
}
export function raceContext(db, id, wid) {
  const r = get(db, `SELECT sr.*,sr.finishing_position fp,sr.grid_position gp,sr.qualifying_position qp,d.name,d.number,d.nationality,rw.id wid,rw.race_name,rw.race_notes,rw.narrative,rw.weather,rw.round_number,s.year,rw.result_origin,COALESCE(t.name,'Independent') team,t.color_primary team_color FROM session_results sr JOIN drivers d ON d.id=sr.driver_id JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id LEFT JOIN driver_team_history h ON h.driver_id=d.id AND h.season=s.year LEFT JOIN teams t ON t.id=COALESCE(sr.team_id,h.team_id) WHERE sr.driver_id=? AND sr.race_weekend_id=? AND sr.session_type='race'`, Number(id), Number(wid));
  if (!r) return null;
  const before = all(db, `SELECT sr.finishing_position fp,sr.dnf,sr.points,rw.race_name,s.year,rw.round_number FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id WHERE sr.driver_id=? AND sr.session_type='race' AND (s.year<? OR (s.year=? AND rw.round_number<?)) ORDER BY s.year DESC,rw.round_number DESC LIMIT 5`, Number(id), r.year, r.year, r.round_number);
  const mate = get(db, `SELECT d.name,sr.finishing_position fp,sr.dnf,sr.points FROM session_results sr JOIN drivers d ON d.id=sr.driver_id JOIN driver_team_history h ON h.driver_id=d.id AND h.season=? WHERE sr.race_weekend_id=? AND sr.session_type='race' AND sr.driver_id!=? AND h.team_id=(SELECT team_id FROM driver_team_history WHERE driver_id=? AND season=?) ORDER BY sr.finishing_position LIMIT 1`, r.year, r.wid, Number(id), Number(id), r.year);
  const audience = get(db, 'SELECT followers,delta,reason FROM follower_history WHERE driver_id=? AND race_weekend_id=?', Number(id), Number(wid));
  const roster = all(db, "SELECT sr.driver_id,d.name,sr.dnf,sr.dnf_reason,sr.finishing_position FROM session_results sr JOIN drivers d ON d.id=sr.driver_id WHERE sr.race_weekend_id=? AND sr.session_type='race'", r.wid);
  const interpretation = extractRaceNoteEvents({
    notes: r.race_notes,
    report: r.narrative,
    drivers: roster
  });
  r.note_events = interpretation.events.filter(e => e.driver_id === r.driver_id);
  r.note_flags = interpretation.flags.filter(f => f.includes(r.name) || f.startsWith('An incident') || f.startsWith('Conflicting finishing gaps'));
  return {
    ...r,
    before,
    mate,
    audience,
    performance: assessPerformance(r)
  };
}
export function earnedSignature(db, id) {
  const d = get(db, 'SELECT name FROM drivers WHERE id=?', Number(id));
  if (!d) return null;
  const rows = all(db, `SELECT sr.*,sr.finishing_position fp,sr.grid_position gp,sr.qualifying_position qp,rw.race_notes,rw.narrative,rw.race_name,rw.weather,s.year FROM session_results sr JOIN race_weekends rw ON rw.id=sr.race_weekend_id JOIN seasons s ON s.id=rw.season_id WHERE sr.driver_id=? AND sr.session_type='race' ORDER BY s.year DESC,rw.round_number DESC LIMIT 40`, Number(id)).map(r => ({
    ...r,
    name: d.name
  }));
  if (!rows.length) return {
    name: 'The Unwritten Chapter',
    blurb: 'The first recorded race will start shaping this driver’s signature.',
    source: 'career results'
  };
  const late = rows.find(r => assessPerformance(r).lateWin),
    best = [...rows].filter(r => !r.dnf && r.gp > 0 && r.fp > 0).sort((a, b) => b.gp - b.fp - (a.gp - a.fp))[0];
  const wins = rows.filter(r => !r.dnf && r.fp === 1).length,
    poles = rows.filter(r => r.qp === 1).length,
    wet = rows.filter(r => assessPerformance(r).wet && !r.dnf && r.fp <= 3).length,
    points = rows.filter(r => r.points > 0).length;
  let name, blurb;
  if (late) {
    name = 'The Last-Corner Thief';
    blurb = `${late.race_name}, ${late.year}: ${driverNoteFacts(late.race_notes, d.name)[0]} A signature earned at the very end.`;
  } else if (best && best.gp - best.fp >= 10) {
    name = 'The Sunday Escape Artist';
    blurb = `P${best.gp} → P${best.fp} at the ${best.race_name}: ${best.gp - best.fp} places recovered when the grid offered very little.`;
  } else if (wet >= 2) {
    name = 'The Rain Reader';
    blurb = `${wet} wet-weather podiums across the last ${rows.length} recorded Grands Prix.`;
  } else if (wins >= 3) {
    name = 'The Trophy Collector';
    blurb = `${wins} wins across the last ${rows.length} recorded races. The result sheet keeps returning to the same name.`;
  } else if (poles >= 2) {
    name = 'The Saturday Spark';
    blurb = `${poles} poles across the last ${rows.length} recorded races: one lap is where this driver keeps making a statement.`;
  } else if (best && best.gp - best.fp >= 5) {
    name = 'The Sunday Climber';
    blurb = `A ${best.gp - best.fp}-place recovery at the ${best.race_name} is the clearest expression of this driver’s race-day edge.`;
  } else if (rows.length >= 5 && points / rows.length >= .7) {
    name = 'The Points Metronome';
    blurb = `Scored in ${points} of the last ${rows.length} races. Repetition can be its own kind of pressure.`;
  } else {
    name = 'The Next-Chapter Racer';
    blurb = `${rows.length} recorded races, ${points} points finishes. The next breakthrough is still being written.`;
  }
  return {
    name,
    blurb,
    source: 'career results',
    attr: 'racecraft',
    value: best ? best.gp - best.fp : 0,
    percentile: null
  };
}
