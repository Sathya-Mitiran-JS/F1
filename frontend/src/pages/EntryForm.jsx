import SessionEntry from '../components/SessionEntry.jsx';
import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getEntrySeasons, getEntryTracks, getDrivers, getDriverStandings, createEntryWeekend, getEntryResults, getEntryWeekendById, saveEntryResults, getEntryRelationshipEvents } from '../lib/api.js';
async function sortByStandings(driverList, year) {
  try {
    const standings = await getDriverStandings(year);
    const posMap = Object.fromEntries(standings.map((s, i) => [s.id, i]));
    return [...driverList].sort((a, b) => (posMap[a.id] ?? 999) - (posMap[b.id] ?? 999));
  } catch {
    return driverList;
  }
}
export default function EntryForm() {
  const [searchParams] = useSearchParams();
  const preloadId = searchParams.get('weekendId');
  const [seasons, setSeasons] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [year, setYear] = useState('2026');
  const [trackId, setTrackId] = useState('');
  const [roundNum, setRoundNum] = useState('');
  const [raceName, setRaceName] = useState('');
  const [raceDate, setRaceDate] = useState('');
  const [isSprint, setIsSprint] = useState(false);
  const [weekend, setWeekend] = useState(null);
  const [sessionType, setSessionType] = useState('race');
  const [rows, setRows] = useState([]);
  const [raceNotes, setRaceNotes] = useState('');
  const [weather, setWeather] = useState('dry');
  const [relEvents, setRelEvents] = useState([]);
  const [toast, setToast] = useState(null);
  const [saving, setSaving] = useState(false);
  const addRelEvent = () => setRelEvents(evs => [...evs, {
    driver_a_id: '',
    driver_b_id: '',
    rel_type: 'rivalry',
    description: ''
  }]);
  const updateRelEvent = (i, field, val) => setRelEvents(evs => evs.map((e, idx) => idx === i ? {
    ...e,
    [field]: val
  } : e));
  const removeRelEvent = i => setRelEvents(evs => evs.filter((_, idx) => idx !== i));
  useEffect(() => {
    Promise.all([getEntrySeasons(), getEntryTracks(), getDrivers()]).then(([s, t, d]) => {
      setSeasons(s);
      setTracks(t);
      setDrivers(d);
      if (s.length) setYear(String(s[0].year));
      if (preloadId) {
        getEntryWeekendById(parseInt(preloadId, 10)).then(async w => {
          setWeekend(w);
          setRaceNotes(w.race_notes ?? '');
          getEntryRelationshipEvents(w.id).then(evs => setRelEvents(evs.map(e => ({
            driver_a_id: String(e.driver_a_id),
            driver_b_id: String(e.driver_b_id),
            rel_type: e.rel_type,
            description: e.description ?? ''
          })))).catch(() => {});
          const existing = await getEntryResults(w.id);
          if (existing.length > 0) {
            setRows(existing.map(r => ({
              driver_id: r.driver_id,
              qualifying_position: r.qualifying_position ?? '',
              grid_position: r.grid_position ?? '',
              finishing_position: r.finishing_position ?? '',
              dnf: !!r.dnf,
              dnf_reason: r.dnf_reason ?? '',
              fastest_lap: !!r.fastest_lap,
              driver_of_day: !!r.driver_of_day,
              all_laps_led: !!r.all_laps_led
            })));
          } else {
            const withTeam = d.filter(dr => dr.team != null);
            const driversInSeason = withTeam.length > 0 ? withTeam : d;
            const sorted = await sortByStandings(driversInSeason, w.season_year || w.year);
            setRows(sorted.map(dr => ({
              driver_id: dr.id,
              qualifying_position: '',
              grid_position: '',
              finishing_position: '',
              dnf: false,
              dnf_reason: '',
              fastest_lap: false,
              driver_of_day: false,
              all_laps_led: false
            })));
          }
        }).catch(console.error);
      }
    }).catch(console.error);
  }, [preloadId]);
  const handleCreateWeekend = async e => {
    e.preventDefault();
    if (!trackId || !roundNum) return;
    try {
      const w = await createEntryWeekend({
        season_year: parseInt(year, 10),
        track_id: parseInt(trackId, 10),
        round_number: parseInt(roundNum, 10),
        race_name: raceName || null,
        race_date: raceDate || null,
        is_sprint_weekend: isSprint
      });
      setWeekend(w);
      setRaceNotes(w.race_notes ?? '');
      getEntryRelationshipEvents(w.id).then(evs => setRelEvents(evs.map(e => ({
        driver_a_id: String(e.driver_a_id),
        driver_b_id: String(e.driver_b_id),
        rel_type: e.rel_type,
        description: e.description ?? ''
      })))).catch(() => {});
      const existing = await getEntryResults(w.id);
      if (existing.length > 0) {
        setRows(existing.map(r => ({
          driver_id: r.driver_id,
          qualifying_position: r.qualifying_position ?? '',
          grid_position: r.grid_position ?? '',
          finishing_position: r.finishing_position ?? '',
          dnf: !!r.dnf,
          dnf_reason: r.dnf_reason ?? '',
          fastest_lap: !!r.fastest_lap,
          driver_of_day: !!r.driver_of_day,
          all_laps_led: !!r.all_laps_led
        })));
      } else {
        const withTeam = drivers.filter(d => d.team != null);
        const driversInSeason = withTeam.length > 0 ? withTeam : drivers;
        const sorted = await sortByStandings(driversInSeason, parseInt(year, 10));
        setRows(sorted.map(d => ({
          driver_id: d.id,
          qualifying_position: '',
          grid_position: '',
          finishing_position: '',
          dnf: false,
          dnf_reason: '',
          fastest_lap: false,
          driver_of_day: false,
          all_laps_led: false
        })));
      }
    } catch (e) {
      showToast(`Error: ${e.message}`);
    }
  };
  const showToast = msg => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };
  const updateRow = useCallback((idx, field, value) => {
    setRows(prev => prev.map((r, i) => i === idx ? {
      ...r,
      [field]: value
    } : r));
  }, []);
  const handleSave = async () => {
    if (!weekend) return;
    setSaving(true);
    try {
      const results = rows.filter(r => r.finishing_position !== '' || r.dnf).map(r => ({
        driver_id: r.driver_id,
        qualifying_position: r.qualifying_position !== '' ? parseInt(r.qualifying_position, 10) : null,
        grid_position: r.grid_position !== '' ? parseInt(r.grid_position, 10) : null,
        finishing_position: r.finishing_position !== '' ? parseInt(r.finishing_position, 10) : null,
        dnf: r.dnf,
        dnf_reason: r.dnf_reason || null,
        fastest_lap: r.fastest_lap,
        driver_of_day: r.driver_of_day,
        all_laps_led: r.all_laps_led
      }));
      const relationship_events = relEvents.filter(e => e.driver_a_id && e.driver_b_id && e.driver_a_id !== e.driver_b_id).map(e => ({
        driver_a_id: Number(e.driver_a_id),
        driver_b_id: Number(e.driver_b_id),
        rel_type: e.rel_type,
        description: e.description || null
      }));
      await saveEntryResults({
        weekend_id: weekend.id,
        session_type: sessionType,
        results,
        race_notes: raceNotes,
        weather,
        relationship_events
      });
      const relMsg = relationship_events.length ? ` · ${relationship_events.length} relationship event${relationship_events.length > 1 ? 's' : ''}` : '';
      showToast(`Saved ${results.length} results!${weather !== 'dry' ? ` (${weather.replace('_', ' ')} race)` : ''}${relMsg}`);
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };
  if (weekend && searchParams.get('advanced') !== '1') return <SessionEntry weekendId={weekend.id} initialStage={searchParams.get('stage')} onBack={() => {
    setWeekend(null);
    setRows([]);
  }} />;
  const driverMap = Object.fromEntries(drivers.map(d => [d.id, d]));
  return <div>
      {toast && <div className="toast toast--active">{toast}</div>}

      <div className="page-header">
        <h1 className="page-title">Manual Entry</h1>
        {weekend && <button className="btn btn--ghost" onClick={() => {
        setWeekend(null);
        setRows([]);
      }}>
            ← Back
          </button>}
      </div>

      {!weekend ? <div className="card">
          <h2 className="section-title">Select Race Weekend</h2>
          <form onSubmit={handleCreateWeekend} style={{
        display: 'grid',
        gap: 12,
        maxWidth: 480
      }}>
            <div className="form-group">
              <label className="form-label">Season year</label>
              <select className="input-field" value={year} onChange={e => setYear(e.target.value)}>
                {seasons.map(s => <option key={s.id} value={s.year}>{s.year}{s.locked ? ' (historical)' : ''}</option>)}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Round number</label>
              <input className="input-field" type="number" min="1" max="30" value={roundNum} onChange={e => setRoundNum(e.target.value)} placeholder="e.g. 9" required />
            </div>

            <div className="form-group">
              <label className="form-label">Track / Circuit</label>
              <select className="input-field" value={trackId} onChange={e => setTrackId(e.target.value)} required>
                <option value="">Select track…</option>
                {tracks.map(t => <option key={t.id} value={t.id}>{t.name} ({t.city}, {t.country})</option>)}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Race name (optional)</label>
              <input className="input-field" value={raceName} onChange={e => setRaceName(e.target.value)} placeholder="e.g. British Grand Prix" />
            </div>

            <div className="form-group">
              <label className="form-label">Race date (optional)</label>
              <input className="input-field" type="date" value={raceDate} onChange={e => setRaceDate(e.target.value)} />
            </div>

            <div className="form-group">
              <label style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            cursor: 'pointer'
          }}>
                <input type="checkbox" checked={isSprint} onChange={e => setIsSprint(e.target.checked)} />
                <span>Sprint weekend</span>
              </label>
            </div>

            <button type="submit" className="btn btn--primary">Continue →</button>
          </form>
        </div> : <div>
          <div className="card" style={{
        marginBottom: 12
      }}>
            <strong>{weekend.race_name || `Round ${weekend.round_number}`}</strong>
            <span className="muted"> · Weekend ID {weekend.id}</span>
          </div>

          {weekend.is_sprint_weekend ? <div className="tabs">
              <button className={`tab${sessionType === 'race' ? ' active' : ''}`} onClick={() => setSessionType('race')}>Race</button>
              <button className={`tab${sessionType === 'sprint' ? ' active' : ''}`} onClick={() => setSessionType('sprint')}>Sprint</button>
            </div> : null}

          <div className="card" style={{
        marginBottom: 12
      }}>
            <div className="form-group" style={{
          marginBottom: 12
        }}>
              <label className="form-label">Race Weather <span className="muted" style={{
              fontWeight: 400
            }}>(persisted — feeds stats, highlights, narratives &amp; reputations)</span></label>
              <div style={{
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap'
          }}>
                {[['dry', '☀️ Dry'], ['light_rain', '🌦 Light rain'], ['heavy_rain', '🌧 Heavy rain'], ['changing', '🌤 Changing'], ['extreme', '⛈ Extreme']].map(([val, label]) => <button key={val} type="button" className={`btn ${weather === val ? 'btn--primary' : 'btn--ghost'}`} style={{
              fontSize: 12,
              padding: '5px 12px'
            }} onClick={() => setWeather(val)}>{label}</button>)}
              </div>
            </div>
            <div className="form-group" style={{
          margin: 0
        }}>
              <label className="form-label">Race Notes <span className="muted" style={{
              fontWeight: 400
            }}>(optional — used for highlights &amp; narrative)</span></label>
              <textarea className="input-field" style={{
            width: '100%',
            minHeight: 80,
            resize: 'vertical',
            fontFamily: 'inherit',
            fontSize: '0.85rem'
          }} value={raceNotes} onChange={e => setRaceNotes(e.target.value)} placeholder="e.g. Safety car on lap 12 after Albon crash. Verstappen ran wide at T1 early on. Norris made a brilliant 3-stop to cut through the field from P24…" />
            </div>
            <div className="form-group" style={{
          margin: '12px 0 0'
        }}>
              <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8
          }}>
                <span className="form-label" style={{
              margin: 0
            }}>
                  Relationship Events <span className="muted" style={{
                fontWeight: 400
              }}>(each one stacks its effect on the pair's chemistry/tension and makes paddock news)</span>
                </span>
                <button type="button" className="btn btn--ghost" style={{
              fontSize: 12,
              padding: '4px 10px'
            }} onClick={addRelEvent}>+ Add event</button>
              </div>
              {relEvents.map((ev, i) => <div key={i} style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr auto',
            gap: 8,
            marginTop: 8,
            alignItems: 'start'
          }}>
                  <select className="input-field" value={ev.driver_a_id} onChange={e => updateRelEvent(i, 'driver_a_id', e.target.value)}>
                    <option value="">Driver A…</option>
                    {drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <select className="input-field" value={ev.driver_b_id} onChange={e => updateRelEvent(i, 'driver_b_id', e.target.value)}>
                    <option value="">Driver B…</option>
                    {drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <select className="input-field" value={ev.rel_type} onChange={e => updateRelEvent(i, 'rel_type', e.target.value)}>
                    <option value="rivalry">Rivalry sparked</option>
                    <option value="conflict">Open conflict</option>
                    <option value="friendship">Friendship formed</option>
                    <option value="mentor">Mentorship</option>
                    <option value="respectful_competitor">Mutual respect</option>
                  </select>
                  <button type="button" className="btn btn--ghost" style={{
              color: 'var(--danger,#e74c3c)',
              padding: '4px 10px'
            }} onClick={() => removeRelEvent(i)}>✕</button>
                  <input className="input-field" style={{
              gridColumn: '1 / -2'
            }} placeholder='Reason — e.g. "Piastri accused Norris of blocking during qualifying"' value={ev.description} onChange={e => updateRelEvent(i, 'description', e.target.value)} />
                </div>)}
              {relEvents.length === 0 && <p className="muted" style={{
            fontSize: 11,
            marginTop: 6
          }}>No relationship events. Click "+ Add event" to spark a rivalry, feud, friendship or mentorship — add the same one multiple times to intensify it.</p>}
            </div>
          </div>

          <div className="card">
            <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12
        }}>
              <h2 className="section-title" style={{
            margin: 0
          }}>
                {sessionType === 'sprint' ? 'Sprint' : 'Race'} Results
              </h2>
              <button className="btn btn--primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save Results'}
              </button>
            </div>

            <div style={{
          overflowX: 'auto'
        }}>
              <table className="grid-table entry-table">
                <thead>
                  <tr>
                    <th>Driver</th>
                    <th className="num">Quali</th>
                    <th className="num">Grid</th>
                    <th className="num">Fin</th>
                    <th>DNF</th>
                    <th>Reason</th>
                    <th>FL</th>
                    <th>DOTD</th>
                    <th title="Led all laps">Led All</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, idx) => {
                const d = driverMap[r.driver_id];
                return <tr key={r.driver_id}>
                        <td>
                          <span className="driver-num">#{d?.number ?? '?'}</span> {d?.name ?? r.driver_id}
                        </td>
                        <td className="num">
                          <input className="input-field input-field--sm" type="number" min="1" max="24" value={r.qualifying_position} onChange={e => {
                      const val = e.target.value;
                      setRows(prev => prev.map((row, i) => {
                        if (i !== idx) return row;
                        const gridShouldFollow = row.grid_position === '' || row.grid_position === row.qualifying_position;
                        return {
                          ...row,
                          qualifying_position: val,
                          grid_position: gridShouldFollow ? val : row.grid_position
                        };
                      }));
                    }} />
                        </td>
                        <td className="num">
                          <input className="input-field input-field--sm" type="number" min="1" max="24" value={r.grid_position} onChange={e => updateRow(idx, 'grid_position', e.target.value)} />
                        </td>
                        <td className="num">
                          <input className="input-field input-field--sm" type="number" min="1" max="24" value={r.finishing_position} disabled={r.dnf} onChange={e => updateRow(idx, 'finishing_position', e.target.value)} />
                        </td>
                        <td>
                          <input type="checkbox" checked={r.dnf} onChange={e => {
                      updateRow(idx, 'dnf', e.target.checked);
                      if (e.target.checked) updateRow(idx, 'finishing_position', '');
                    }} />
                        </td>
                        <td>
                          <input className="input-field" style={{
                      width: 120,
                      padding: '2px 6px',
                      fontSize: '0.78rem'
                    }} value={r.dnf_reason} onChange={e => updateRow(idx, 'dnf_reason', e.target.value)} placeholder={r.dnf ? 'Reason' : 'Note'} />
                        </td>
                        <td>
                          <input type="checkbox" checked={r.fastest_lap} onChange={e => updateRow(idx, 'fastest_lap', e.target.checked)} />
                        </td>
                        <td>
                          <input type="checkbox" checked={r.driver_of_day} onChange={e => updateRow(idx, 'driver_of_day', e.target.checked)} />
                        </td>
                        <td>
                          <input type="checkbox" checked={r.all_laps_led} onChange={e => updateRow(idx, 'all_laps_led', e.target.checked)} />
                        </td>
                      </tr>;
              })}
                </tbody>
              </table>
            </div>
          </div>
        </div>}
    </div>;
}
