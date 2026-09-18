export const raceEventTypes = [['penalty', 'Time penalty'], ['retirement', 'Crash or mechanical retirement'], ['continued', 'Crash / spin, then continued'], ['winning_gap', 'Winning margin'], ['finish_gap', 'Gap behind the winner']];
export const incidentCauses = [['crash', 'Crash'], ['spin', 'Spin'], ['wing failure', 'Wing failure'], ['engine failure', 'Engine failure'], ['gearbox failure', 'Gearbox failure'], ['brake failure', 'Brake failure'], ['suspension failure', 'Suspension failure'], ['puncture', 'Puncture']];
export function buildRaceEvent({
  type,
  driverId,
  from,
  to,
  seconds,
  lap,
  finalLap,
  cause
}, roster, raceLaps) {
  const driver = roster.find(d => d.id === Number(driverId)),
    max = roster.length;
  if (!driver) return {
    error: 'Choose a driver.'
  };
  const validPosition = p => Number.isInteger(Number(p)) && Number(p) >= 1 && Number(p) <= max;
  if (!raceEventTypes.some(([id]) => id === type)) return {
    error: 'Choose an event type.'
  };
  if (!['winning_gap'].includes(type) && !validPosition(from)) return {
    error: 'Choose a position.'
  };
  if (['penalty', 'continued'].includes(type) && (!validPosition(to) || Number(to) <= Number(from))) return {
    error: 'The position after the incident must be lower in the order, for example P2 to P5.'
  };
  if (['penalty', 'winning_gap', 'finish_gap'].includes(type) && (!Number.isFinite(Number(seconds)) || Number(seconds) <= 0 || Number(seconds) > 3600)) return {
    error: 'Enter a time greater than 0 and no more than 3,600 seconds.'
  };
  if (type === 'finish_gap' && Number(from) === 1) return {
    error: 'Choose P2 or lower for a gap behind the winner.'
  };
  if (['retirement', 'continued'].includes(type)) {
    if (!incidentCauses.some(([id]) => id === cause)) return {
      error: 'Choose an incident cause.'
    };
    if (type === 'retirement' && finalLap) {
      if (!Number.isInteger(Number(raceLaps)) || Number(raceLaps) < 1 || Number(raceLaps) > 200) return {
        error: 'Enter the race length above so the final lap has an exact number.'
      };
    } else if (!Number.isInteger(Number(lap)) || Number(lap) < 1 || Number(lap) > 200 || Number(raceLaps) > 0 && Number(lap) > Number(raceLaps)) return {
      error: 'Enter a valid incident lap within the race length.'
    };
  }
  const n = driver.name,
    p = Number(from),
    q = Number(to),
    s = Number(seconds),
    when = finalLap && type === 'retirement' ? 'the final lap' : `lap ${Number(lap)}`;
  let text,
    result = null,
    hint;
  if (type === 'penalty') {
    text = `${n} crossed the line P${p} but was classified P${q} after a ${s}-second penalty.`;
    result = {
      driverId: driver.id,
      finish: q,
      dnf: false
    };
    hint = `Set ${n}'s official result to P${q}.`;
  }
  if (type === 'retirement') {
    text = ['crash', 'spin'].includes(cause) ? `${n} ${cause === 'spin' ? 'spun' : 'crashed'} on ${when} while running P${p} and retired.` : `${n} retired on ${when} while running P${p} due to a ${cause}.`;
    result = {
      driverId: driver.id,
      finish: '',
      dnf: true,
      reason: cause === 'crash' ? 'Crash' : cause === 'spin' ? 'Spin' : cause
    };
    hint = `Mark ${n} DNF and record the cause.`;
  }
  if (type === 'continued') {
    text = `${n} ${cause === 'spin' ? 'spun' : 'crashed'} on ${when} while running P${p}${!['crash', 'spin'].includes(cause) ? ` due to a ${cause}` : ''}, dropped to P${q}, and continued.`;
    hint = 'Keep DNF off and enter the eventual finishing position in the table.';
  }
  if (type === 'winning_gap') {
    text = `${n} finished P1 on track, ${s} seconds ahead of P2.`;
    hint = 'On-track gap at the flag, before penalties. Add a separate penalty event if the official result changed.';
  }
  if (type === 'finish_gap') {
    text = `${n} finished P${p} on track, ${s} seconds behind P1.`;
    hint = 'On-track gap at the flag, before penalties. Keep the official finish in the results table.';
  }
  return {
    text,
    result,
    hint
  };
}
export function applyEventResult(rows, result) {
  if (!result) return rows;
  const current = rows.find(r => r.driver_id === result.driverId);
  if (!current) return rows;
  return rows.map(r => r.driver_id === result.driverId ? {
    ...r,
    dnf: result.dnf,
    finishing_position: result.finish,
    ...(result.reason ? {
      dnf_reason: result.reason
    } : {})
  } : !result.dnf && String(r.finishing_position) === String(result.finish) ? {
    ...r,
    finishing_position: current.finishing_position ?? ''
  } : r);
}
