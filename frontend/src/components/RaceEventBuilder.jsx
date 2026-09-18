import { useState } from 'react';
import { buildRaceEvent, raceEventTypes, incidentCauses } from '../lib/raceEventDraft.js';
import './RaceEventBuilder.css';
export default function RaceEventBuilder({
  roster,
  rows,
  raceLaps,
  notes,
  onAdd,
  disabled
}) {
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState({
      type: 'penalty',
      driverId: '',
      from: '',
      to: '',
      seconds: '',
      lap: '',
      finalLap: false,
      cause: 'crash'
    }),
    [matchResult, setMatchResult] = useState(true),
    [status, setStatus] = useState('');
  const change = (key, value) => {
    setDraft(d => ({
      ...d,
      [key]: value
    }));
    setStatus('');
  };
  const event = buildRaceEvent(draft, roster, raceLaps),
    hasPositions = !['winning_gap'].includes(draft.type),
    hasDrop = ['penalty', 'continued'].includes(draft.type),
    hasTime = ['penalty', 'winning_gap', 'finish_gap'].includes(draft.type),
    hasIncident = ['retirement', 'continued'].includes(draft.type);
  const duplicate = !!event.text && notes.split(/\n+/).some(line => line.trim() === event.text);
  const position = (label, key) => <label>{label}<select className="input-field" value={draft[key]} onChange={e => change(key, e.target.value)}><option value="">Choose position…</option>{roster.map((_, i) => <option key={i + 1} value={i + 1}>P{i + 1}</option>)}</select></label>;
  const add = () => {
    if (disabled || event.error || duplicate) return;
    onAdd(event.text, matchResult ? event.result : null);
    setStatus('Event added to your draft. Save played result when you are ready.');
    setOpen(false);
    setDraft(d => ({
      ...d,
      from: '',
      to: '',
      seconds: '',
      lap: ''
    }));
  };
  return <section className="race-event-builder"><div className="race-event-builder__toolbar"><div><strong>Build a race note</strong><p>Choose what happened. The wording is filled in for you.</p></div><button type="button" className="btn btn--primary" disabled={disabled} aria-expanded={open} onClick={() => {
        setOpen(v => !v);
        setStatus('');
      }}>{open ? 'Close event builder' : '+ Add race event'}</button></div>
 {status && <p className="entry-status" role="status">{status}</p>}
 {open && <div className="card race-event-builder__panel"><fieldset disabled={disabled}><legend>Add a race event</legend><div className="race-event-builder__fields">
 <label>Event type<select className="input-field" value={draft.type} onChange={e => {
              change('type', e.target.value);
              setMatchResult(true);
            }}>{raceEventTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
 <label>Driver<select className="input-field" value={draft.driverId} onChange={e => change('driverId', e.target.value)}><option value="">Choose driver…</option>{roster.map(d => <option key={d.id} value={d.id}>{d.name} · {d.team}</option>)}</select></label>
 {hasPositions && position(draft.type === 'penalty' || draft.type === 'finish_gap' ? 'On-track finishing position' : 'Position before incident', 'from')}
 {hasDrop && position(draft.type === 'penalty' ? 'Official position after penalty' : 'Position after incident', 'to')}
 {hasTime && <label>{draft.type === 'penalty' ? 'Penalty in seconds' : 'Finishing gap in seconds'}<input className="input-field" type="number" onWheel={e => e.currentTarget.blur()} min="0.001" max="3600" step="0.001" inputMode="decimal" placeholder={draft.type === 'penalty' ? 'e.g. 10' : 'e.g. 40.125'} value={draft.seconds} onChange={e => change('seconds', e.target.value)} /></label>}
 {hasIncident && <><label>Cause<select className="input-field" value={draft.cause} onChange={e => change('cause', e.target.value)}>{incidentCauses.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>{draft.type === 'retirement' && <label>When<select className="input-field" value={draft.finalLap ? 'final' : 'lap'} onChange={e => change('finalLap', e.target.value === 'final')}><option value="lap">Specific lap</option><option value="final">Final lap</option></select></label>}{!(draft.finalLap && draft.type === 'retirement') && <label>Incident lap<input className="input-field" type="number" onWheel={e => e.currentTarget.blur()} min="1" max={Number(raceLaps) || 200} step="1" value={draft.lap} onChange={e => change('lap', e.target.value)} placeholder="Lap number" /></label>}</>}
 </div><div className="race-event-builder__preview" aria-live="polite"><div className="experience-kicker">NOTE PREVIEW</div><p>{event.text ?? event.error}</p>{event.hint && <small>{event.hint}</small>}</div>
 {event.result && <label className="race-event-builder__match"><input type="checkbox" checked={matchResult} onChange={e => setMatchResult(e.target.checked)} />Also {event.result.dnf ? 'mark this driver DNF in the results draft' : `set the official result to P${event.result.finish} in the results draft`}</label>}
 {event.result && !event.result.dnf && matchResult && rows.some(r => r.driver_id !== event.result.driverId && String(r.finishing_position) === String(event.result.finish)) && <p className="race-event-builder__hint">That position is occupied. The two finishing positions will swap, just as they do in the results table.</p>}
 {duplicate && <p role="status">This exact event is already in your notes.</p>}
 <div className="race-event-builder__actions"><button type="button" className="btn btn--primary" disabled={!!event.error || duplicate} onClick={add}>Add to notes</button><button type="button" className="btn btn--ghost" onClick={() => setOpen(false)}>Cancel</button><small>Added to your draft. Nothing is saved until you save the race.</small></div>
 </fieldset></div>}
 </section>;
}
