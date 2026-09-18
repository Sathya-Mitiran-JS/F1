import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import RaceNoteInterpretation from './RaceNoteInterpretation.jsx';
import RaceNoteExamples from './RaceNoteExamples.jsx';
import RaceEventBuilder from './RaceEventBuilder.jsx';
import { applyEventResult } from '../lib/raceEventDraft.js';
async function api(url, body) {
  const r = await fetch('/api' + url, body ? {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  } : undefined);
  const d = await r.json();
  if (!r.ok) throw Error(d.error || 'Unable to save');
  return d;
}
const timeText = s => s == null ? '' : `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`;
export default function SessionEntry({
  weekendId,
  initialStage,
  onBack
}) {
  const [data, setData] = useState(null),
    [stage, setStage] = useState(initialStage || 'qualifying'),
    [drafts, setDrafts] = useState({}),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [notes, setNotes] = useState(''),
    [weather, setWeather] = useState('dry'),
    [laps, setLaps] = useState('');
  useEffect(() => {
    api(`/experience/entry/${weekendId}`).then(d => {
      setData(d);
      setStage(initialStage || (d.qualifying.length ? 'race' : 'qualifying'));
      setNotes(d.weekend.race_notes ?? '');
      setWeather(d.weekend.weather ?? 'dry');
      setLaps(d.weekend.entered_laps ?? '');
      setDrafts({});
    }).catch(e => setMessage(e.message));
  }, [weekendId, initialStage]);
  if (!data) return <div className="card">{message || 'Loading your weekend…'}</div>;
  const w = data.weekend,
    locked = !!(w.result_origin === 'real' || w.season_locked || w.result_locked);
  const buildRows = key => data.roster.map(d => {
    const q = data.qualifying.find(r => r.driver_id === d.id),
      r = (key === 'qualifying' ? data.qualifying : data[key] || []).find(r => r.driver_id === d.id),
      t = data.timing.find(t => t.driver_id === d.id && t.session === key);
    return {
      driver_id: d.id,
      qualifying_position: q?.qualifying_position ?? r?.qualifying_position ?? '',
      grid_position: q?.grid_position ?? r?.grid_position ?? '',
      finishing_position: r?.finishing_position ?? '',
      dnf: !!r?.dnf,
      dnf_reason: r?.dnf_reason ?? '',
      fastest_lap: !!r?.fastest_lap,
      driver_of_day: !!r?.driver_of_day,
      all_laps_led: !!r?.all_laps_led,
      lap_time: timeText(t?.lap_seconds),
      sector1: !!t?.sector1,
      sector2: !!t?.sector2,
      sector3: !!t?.sector3
    };
  }).sort((a, b) => key === 'qualifying' ? data.roster.find(d => d.id === a.driver_id).championship_position - data.roster.find(d => d.id === b.driver_id).championship_position : (Number(a.grid_position) || 999) - (Number(b.grid_position) || 999));
  const rows = drafts[stage] ?? buildRows(stage),
    quali = stage === 'qualifying';
  function update(id, field, value) {
    setDrafts(prev => {
      const rs = prev[stage] ?? buildRows(stage),
        old = rs.find(r => r.driver_id === id)?.[field];
      return {
        ...prev,
        [stage]: rs.map(r => {
          if (r.driver_id === id) {
            const next = {
              ...r,
              [field]: value
            };
            if (field === 'qualifying_position' && (r.grid_position === '' || String(r.grid_position) === String(old))) next.grid_position = value;
            if (field === 'dnf' && value) next.finishing_position = '';
            return next;
          }
          if (['fastest_lap', 'driver_of_day', 'sector1', 'sector2', 'sector3'].includes(field) && value) return {
            ...r,
            [field]: false
          };
          if (['qualifying_position', 'finishing_position'].includes(field) && value !== '' && String(r[field]) === String(value)) return {
            ...r,
            [field]: old ?? '',
            ...(field === 'qualifying_position' && String(r.grid_position) === String(value) ? {
              grid_position: old ?? ''
            } : {})
          };
          return r;
        })
      };
    });
  }
  async function save() {
    setBusy(true);
    setMessage('');
    try {
      const results = rows.map(r => ({
        ...r,
        qualifying_position: r.qualifying_position === '' ? null : Number(r.qualifying_position),
        grid_position: r.grid_position === '' ? null : Number(r.grid_position),
        finishing_position: r.finishing_position === '' ? null : Number(r.finishing_position)
      }));
      if (quali) await api(`/experience/qualifying/${weekendId}`, {
        results
      });else await api('/entry/results', {
        weekend_id: Number(weekendId),
        session_type: stage,
        results,
        race_notes: notes,
        weather,
        ...(laps !== '' ? {
          lap_count: Number(laps)
        } : {})
      });
      const d = await api(`/experience/entry/${weekendId}`);
      setData(d);
      setDrafts(p => {
        const n = {
          ...p
        };
        delete n[stage];
        if (quali) delete n.race;
        return n;
      });
      setMessage(quali ? 'Qualifying saved. Your starting grid is ready for race day.' : 'Played result saved. Standings, predictions and social growth are updated.');
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return <div className="session-entry"><div className="page-header"><div><div className="experience-kicker">YOUR GAME WEEKEND · {w.year} / ROUND {w.round_number}</div><h1>{w.race_name}</h1></div><button className="btn btn--ghost" onClick={onBack}>Change weekend</button></div>
 <div className="session-steps">{['qualifying', 'race', ...(w.is_sprint_weekend ? ['sprint'] : [])].map((key, i) => <button className={stage === key ? 'active' : ''} key={key} onClick={() => {
        setStage(key);
        setMessage('');
      }}><b>0{i + 1}</b><span>{key === 'qualifying' ? 'Enter qualifying' : key === 'race' ? 'Enter race results' : 'Enter sprint'}<small>{key === 'qualifying' ? 'Championship order' : 'Starting-grid order'}</small></span>{(key === 'qualifying' ? data.qualifying : data[key])?.length > 0 && <em>Saved</em>}</button>)}</div>
 <div className="entry-callout">{quali ? 'Enter qualifying now and return for the race later. Grid follows qualifying unless you change it for a penalty.' : 'Your drivers are arranged by their saved starting grid. Enter finish positions; assigning an occupied position swaps the two drivers.'} <strong>Manual race results are marked Played.</strong></div>
 {message && <div role="status" className="entry-status">{message}</div>}
 {quali && data.race.length > 0 && <div className="entry-status">This qualifying session is attached to a recorded race. Its saved grid is shown here; use Advanced entry to correct existing qualifying positions.</div>}{locked && <div className="entry-status">This weekend is locked. Its saved sessions are shown below.</div>}
 {!quali && !data.qualifying.length && <div className="entry-status">Save qualifying first to arrange this race by its starting grid.</div>}{!quali && <div className="race-context"><label>Race length <input className="input-field" aria-label="Race length in laps" type="number" min="1" max="200" value={laps} onChange={e => setLaps(e.target.value)} placeholder="Laps" disabled={locked} /></label><label>Weather <select className="input-field" value={weather} onChange={e => setWeather(e.target.value)} disabled={locked}>{['dry', 'light_rain', 'heavy_rain', 'changing', 'extreme'].map(v => <option key={v} value={v}>{v.replaceAll('_', ' ')}</option>)}</select></label><label className="notes-label">Race notes <textarea className="input-field" value={notes} onChange={e => setNotes(e.target.value)} disabled={locked} placeholder="Safety car on lap 12. Describe the battles, strategy and incidents you raced." /></label></div>}
 {!quali && <RaceEventBuilder key={`${weekendId}-${stage}`} roster={data.roster} rows={rows} raceLaps={laps} notes={notes} disabled={locked || busy} onAdd={(text, result) => {
      setNotes(previous => `${previous.trimEnd()}${previous.trim() ? '\n\n' : ''}${text}`);
      if (result) setDrafts(previous => ({
        ...previous,
        [stage]: applyEventResult(previous[stage] ?? buildRows(stage), result)
      }));
    }} />}
 {!quali && <RaceNoteExamples />}{!quali && <RaceNoteInterpretation weekendId={weekendId} notes={notes} results={rows} laps={laps} />}
 <div className="card entry-grid"><div className="entry-toolbar"><div><h2>{quali ? 'Set the grid' : 'Record the finish'}</h2><p>{rows.length} drivers · lap times are optional · S1 / S2 / S3 mark the fastest sector</p></div><button className="btn btn--primary" disabled={busy || locked || quali && data.race.length > 0 || !quali && stage === 'race' && !data.qualifying.length} onClick={save}>{busy ? 'Saving…' : quali ? 'Save qualifying' : 'Save played result'}</button></div><div className="table-wrap"><table className="grid-table"><thead><tr><th>Driver</th><th>{quali ? 'Qual.' : 'Finish'}</th><th>Grid</th>{!quali && <><th>DNF</th><th>Reason</th><th>FL</th><th>DOTD</th><th>Led all</th></>}<th>{quali ? 'Best qualifying lap' : 'Best race lap'}</th><th>S1</th><th>S2</th><th>S3</th></tr></thead><tbody>{rows.map(r => {
              const d = data.roster.find(d => d.id === r.driver_id);
              return <tr key={r.driver_id} style={{
                '--team-color': d.team_color
              }}><td className="entry-driver"><b>{d.name}</b><small>{d.team} · Championship {d.championship_position === 999 ? 'unranked' : `P${d.championship_position}`}</small></td><td><input className="input-field position-input" aria-label={`${d.name} ${quali ? 'qualifying' : 'finish'} position`} type="number" min="1" max={rows.length} value={quali ? r.qualifying_position : r.finishing_position} disabled={locked || !quali && r.dnf} onChange={e => update(r.driver_id, quali ? 'qualifying_position' : 'finishing_position', e.target.value)} /></td><td>{quali ? <input aria-label={`${d.name} grid`} className="input-field position-input" type="number" min="1" max={rows.length} value={r.grid_position} disabled={locked} onChange={e => update(r.driver_id, 'grid_position', e.target.value)} /> : <span className="grid-pill">{r.grid_position || '—'}</span>}</td>{!quali && <><td><input aria-label={`${d.name} DNF`} type="checkbox" checked={r.dnf} disabled={locked} onChange={e => update(r.driver_id, 'dnf', e.target.checked)} /></td><td><input className="input-field reason-input" aria-label={`${d.name} retirement reason`} value={r.dnf_reason} disabled={locked} onChange={e => update(r.driver_id, 'dnf_reason', e.target.value)} /></td>{['fastest_lap', 'driver_of_day', 'all_laps_led'].map(k => <td key={k}><input aria-label={`${d.name} ${k.replaceAll('_', ' ')}`} type="checkbox" checked={r[k]} disabled={locked} onChange={e => update(r.driver_id, k, e.target.checked)} /></td>)}</>}<td><input className="input-field time-input" aria-label={`${d.name} best ${stage} lap`} placeholder="1:23.456" value={r.lap_time} disabled={locked} onChange={e => update(r.driver_id, 'lap_time', e.target.value)} /></td>{['sector1', 'sector2', 'sector3'].map(k => <td key={k}><input className="sector-check" aria-label={`${d.name} fastest ${k}`} type="checkbox" checked={r[k]} disabled={locked} onChange={e => update(r.driver_id, k, e.target.checked)} /></td>)}</tr>;
            })}</tbody></table></div></div>
 <div className="entry-footer"><Link className="btn btn--ghost" to={`/weekend/${weekendId}`}>Open Season Control →</Link><a className="link" href={`/entry?weekendId=${weekendId}&advanced=1`}>Advanced entry & relationship events</a>{quali && data.qualifying.length > 0 && <button className="btn btn--primary" onClick={() => setStage('race')}>Continue to race results →</button>}</div></div>;
}
