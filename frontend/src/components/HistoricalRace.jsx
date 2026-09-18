import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
export default function HistoricalRace({
  id
}) {
  const [data, setData] = useState(null),
    [tab, setTab] = useState('race'),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    fetch(`/api/history/race/${id}`).then(r => {
      if (!r.ok) throw Error('Unable to load classification.');
      return r.json();
    }).then(d => {
      if (active) setData(d);
    }).catch(e => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
    };
  }, [id]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <div className="loading">Loading official results…</div>;
  const w = data.weekend,
    rows = data.results.filter(r => r.session_type === tab),
    winner = data.results.find(r => r.session_type === 'race' && r.finishing_position === 1),
    pole = data.results.find(r => r.session_type === 'race' && r.pole_position),
    fastest = data.results.find(r => r.session_type === 'race' && r.fastest_lap);
  return <div className="archive-page"><Link to={`/season/${w.year}`} className="archive-back">← {w.year} season</Link><div className="archive-eyebrow">ROUND {String(w.round_number).padStart(2, '0')} <span className="origin-tag origin-real">REAL HISTORY</span></div><header className="archive-hero"><div><h1>{w.race_name}</h1><p>{w.circuit_name} · {w.race_date}</p></div><a className="btn btn--ghost" href={w.source_url} target="_blank" rel="noreferrer">Official season results ↗</a></header><div className="season-summary"><div><span>RACE WINNER</span><strong>{winner?.driver}</strong><small>{winner?.team}</small></div><div><span>POLE POSITION</span><strong>{pole?.driver ?? 'Not recorded'}</strong><small>Official pole credit</small></div><div><span>FASTEST LAP</span><strong>{fastest?.driver ?? 'Not awarded'}</strong><small>{w.year >= 2025 ? 'No bonus point under 2025+ rules' : 'Points as officially awarded'}</small></div></div><div className="archive-toolbar"><div className="archive-segment">{['race', ...(data.results.some(r => r.session_type === 'sprint') ? ['sprint'] : [])].map(k => <button key={k} className={tab === k ? 'selected' : ''} onClick={() => setTab(k)}>{k === 'race' ? 'Grand Prix' : 'Sprint'}</button>)}</div><span className="muted">Final classification · {rows.length} entries</span></div><div className="record-card record-table-wrap"><table className="record-table"><thead><tr><th>Pos.</th><th>Driver</th><th>Team</th><th>Qual.</th><th>Grid</th><th>Laps</th><th>Time / status</th><th>Points</th></tr></thead><tbody>{rows.map(r => <tr key={r.id} className={r.finishing_position === 1 ? 'record-leader' : ''}><td>{r.position_text ?? '—'}</td><td><Link to={`/driver/${r.driver_id}`}>{r.driver}</Link>{!!r.fastest_lap && <small>Fastest lap</small>}</td><td>{r.team}</td><td>{r.qualifying_position ?? '—'}</td><td>{r.grid_position ?? '—'}</td><td>{r.laps ?? '—'}</td><td>{r.dnf_reason ?? r.gap ?? r.result_time ?? '—'}</td><td>{r.points}</td></tr>)}</tbody></table></div><footer className="archive-sources"><div><strong>A preserved real-world result.</strong><p>DNS and disqualifications remain distinct from classified retirements. Qualifying position, starting grid and official pole credit are recorded separately.</p></div><div>{data.sources.slice(0, 3).map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.label} ↗</a>)}</div></footer></div>;
}
