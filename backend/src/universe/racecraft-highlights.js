import { standings } from '../history.js';
import { raceContext } from './race-reaction-context.js';
export function refreshRacecraftHighlights(db, wid) {
  const w = db.prepare('SELECT rw.*,s.year FROM race_weekends rw JOIN seasons s ON s.id=rw.season_id WHERE rw.id=?').get(Number(wid));
  if (!w) return;
  if (w.year >= 2025) db.prepare("DELETE FROM race_highlights WHERE race_weekend_id=? AND category='max_points'").run(Number(wid));
  db.prepare("DELETE FROM race_highlights WHERE race_weekend_id=? AND category LIKE 'racecraft_%'").run(Number(wid));
  const rows = db.prepare("SELECT driver_id FROM session_results WHERE race_weekend_id=? AND session_type='race'").all(Number(wid)).map(r => raceContext(db, r.driver_id, wid)).filter(Boolean);
  if (!rows.length) return;
  for (const h of db.prepare("SELECT * FROM race_highlights WHERE race_weekend_id=? AND category IN ('race_win','podium_result')").all(Number(wid))) {
    const r = rows.find(r => r.driver_id === h.driver_id);
    if (!r) continue;
    const detail = h.category === 'race_win' ? h.detail.replace(/\b\d+(?:\.\d+)? points scored/, r.points + ' points scored') : h.detail.replace(/^\d+(?:\.\d+)? pts/, r.points + ' pts');
    db.prepare('UPDATE race_highlights SET detail=?,numeric_value=? WHERE id=?').run(detail, r.points, h.id);
  }
  const leaderCards = db.prepare("SELECT id FROM race_highlights WHERE race_weekend_id=? AND category='championship_lead'").all(Number(wid));
  if (leaderCards.length) {
    const [leader, second] = standings(db, w.year, false, w.round_number);
    if (leader && second) {
      const gap = leader.points - second.points;
      for (const h of leaderCards) db.prepare('UPDATE race_highlights SET driver_id=?,headline=?,detail=?,numeric_value=? WHERE id=?').run(leader.id, gap ? leader.name + ' leads the championship by ' + gap + ' points' : leader.name + ' holds the championship lead on countback', 'After ' + w.race_name + ': ' + leader.name + ' ' + leader.points + 'pts · ' + second.name + ' ' + second.points + 'pts.', gap, h.id);
    }
  }
  const ins = db.prepare('INSERT INTO race_highlights(race_weekend_id,driver_id,category,headline,detail,numeric_value,importance) VALUES(?,?,?,?,?,?,?)');
  const put = (r, key, title, detail, value = null) => ins.run(Number(wid), r.driver_id, 'racecraft_' + key, title, detail, value, {
    last_corner: 5,
    recovery: 4,
    victory: 4,
    pole_lost: 3,
    lost_ground: 3,
    retirement: 3,
    notebook: 3,
    cutoff: 2
  }[key] ?? 2);
  const winner = rows.find(r => r.fp === 1 && !r.dnf);
  if (winner) {
    const p = winner.performance;
    if (p.lateWin) put(winner, 'last_corner', 'The win waited until the last corner', p.notes.find(s => /final|last/i.test(s)) ?? p.notes[0], 1);else put(winner, 'victory', p.gain >= 5 ? `${winner.name}: the grid was only the starting point` : `${winner.name} takes the result everyone came for`, `P${winner.gp ?? '?'} → P1 at ${w.race_name}. ${winner.points} race points earned${winner.fastest_lap ? '; fastest lap also recorded' : ''}.`, winner.points);
  }
  const climber = [...rows].filter(r => !r.dnf && r.performance.gain >= 5).sort((a, b) => b.performance.gain - a.performance.gain)[0];
  if (climber) put(climber, 'recovery', `${climber.name} rewrites the starting order`, `P${climber.gp} → on-track P${climber.performance.onTrackFinish}: ${climber.performance.gain} places recovered. ${climber.performance.penalty ? `Classified P${climber.fp} after a penalty. ` : ''}${climber.points > 0 ? `${climber.points} points earned.` : 'No points in the final classification.'} This is net position gain, not a measured overtake count.`, climber.performance.gain);
  const pole = rows.find(r => r.qp === 1);
  if (pole && pole !== winner) put(pole, 'pole_lost', `${pole.name}: Saturday's advantage, Sunday's unfinished business`, pole.dnf ? `Pole became a retirement${pole.dnf_reason ? `: ${pole.dnf_reason}` : '. No cause has been recorded'}. ${pole.performance.mechanical ? 'Reliability ended the opportunity.' : 'The chance from the front did not reach the flag.'}` : `Qualified P1, finished P${pole.fp}. ${pole.points} points banked, with the win going elsewhere.`, pole.points);
  const slider = [...rows].filter(r => !r.dnf && r.performance.gain <= -5).sort((a, b) => a.performance.gain - b.performance.gain)[0];
  if (slider) put(slider, 'lost_ground', `${slider.name}'s race moved in the wrong direction`, `Started P${slider.gp}, on-track P${slider.performance.onTrackFinish}: ${-slider.performance.gain} places lost. ${slider.performance.penalty ? `Classified P${slider.fp} after a penalty. ` : ''}${slider.performance.notes[0] ?? 'The result establishes the drop; the cause needs the race notes or recorded telemetry.'}`, slider.performance.gain);
  const firstPoint = rows.find(r => r.fp === 10 && !r.dnf);
  if (firstPoint) put(firstPoint, 'cutoff', `${firstPoint.name} takes the last paying place`, `P10 earns ${firstPoint.points} point${firstPoint.points === 1 ? '' : 's'} at ${w.race_name}${firstPoint.gp ? `, from P${firstPoint.gp} on the grid` : ''}. One place makes the difference between a score and an empty column.`, firstPoint.points);
  const retirement = rows.find(r => r.performance.heartbreak) || rows.find(r => r.performance.mechanical) || rows.find(r => r.dnf);
  if (retirement) {
    const p = retirement.performance,
      e = p.retirement;
    put(retirement, 'retirement', e?.final_lap ? `${retirement.name}: heartbreak on the final lap` : p.mechanical ? `${retirement.name}: the machinery ended the story` : `Retirement for ${retirement.name}`, `Started P${retirement.gp ?? '?'}${e?.position ? `, reached P${e.position}` : ''}. ${e?.final_lap ? 'Retired on the final lap.' : e?.lap ? `Retired on lap ${e.lap}.` : 'Retirement lap not recorded.'} ${e?.cause ?? retirement.dnf_reason ?? 'Cause not recorded'}. ${p.mechanical ? 'A mechanical failure ended the drive.' : ''}`, 0);
  }
  for (const r of rows.filter(r => r.performance.penalty)) {
    const e = r.performance.penalty;
    put(r, 'penalty', `${r.name}: a second ending after the flag`, `P${e.on_track_finish} on track → P${e.classified_finish} in the classification${e.seconds ? ` after a ${e.seconds}s penalty` : ''}. ${r.points} points earned. The demotion is separate from the on-track finishing order.`, e.classified_finish - e.on_track_finish);
  }
  const note = rows.find(r => r.performance.notes.length && !r.performance.lateWin);
  if (note) put(note, 'notebook', `The detail behind ${note.name}'s result`, note.performance.notes[0]);
}
