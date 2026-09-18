import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
export default function SeasonHistory({
  year
}) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [tab, setTab] = useState('drivers'),
    [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    fetch(`/api/history/season/${year}`).then(r => {
      if (!r.ok) throw Error('Season history is unavailable.');
      return r.json();
    }).then(d => {
      if (active) setData(d);
    }).catch(e => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
    };
  }, [year]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return null;
  const real = data.origin === 'real',
    leader = data.drivers[0],
    team = data.constructors[0],
    rows = data[tab] ?? [];
  return <section className="season-history">
  <div className="archive-scope-note"><i />{real ? 'Complete real-world season. Final classifications and sprint points are included.' : data.origin === 'mixed' ? 'Rounds 1–13 are real history. Everything after the 2026 Italian Grand Prix belongs to your game career.' : 'This season is part of your game career. The real-world historical cutoff stays at Monza 2026.'}{real && <a href={data.source} target="_blank" rel="noreferrer">Official results ↗</a>}</div>
  <div className="season-summary"><div><span>{real ? 'WORLD CHAMPION' : 'DRIVERS’ LEADER'}</span><strong>{leader?.name ?? 'Awaiting results'}</strong><small>{leader?.points ?? 0} points · {leader?.wins ?? 0} Grand Prix wins</small></div><div><span>{real ? 'CONSTRUCTORS’ CHAMPION' : 'CONSTRUCTORS’ LEADER'}</span><strong>{team?.name ?? 'Awaiting results'}</strong><small>{team?.points ?? 0} points</small></div><div className="season-summary-count"><span>SEASON COVERAGE</span><strong>{data.counts.total} <small>rounds</small></strong><small>{data.counts.real ?? 0} real · {data.counts.played ?? 0} played · {data.counts.simulated ?? 0} simulated · {data.counts.total - (data.counts.real ?? 0) - (data.counts.played ?? 0) - (data.counts.simulated ?? 0)} remaining</small></div></div>
  <details className="season-standings"><summary>Championship standings <span>Drivers & constructors · race + sprint points</span></summary><div className="archive-segment">{['drivers', 'constructors'].map(k => <button key={k} className={tab === k ? 'selected' : ''} onClick={() => setTab(k)}>{k === 'drivers' ? 'Drivers' : 'Constructors'}</button>)}</div><div className="record-table-wrap"><table className="record-table"><thead><tr><th>Pos.</th><th>{tab === 'drivers' ? 'Driver' : 'Constructor'}</th>{tab === 'drivers' && <th>Team at latest appearance</th>}<th>GP wins</th><th>Points</th></tr></thead><tbody>{(expanded ? rows : rows.slice(0, 10)).map(r => <tr key={r.id}><td>{r.position}</td><td><Link to={`/${tab === 'drivers' ? 'driver' : 'team'}/${r.id}`}>{r.name}</Link></td>{tab === 'drivers' && <td>{r.team}</td>}<td>{r.wins}</td><td>{r.points}</td></tr>)}</tbody></table></div>{rows.length > 10 && <button className="btn btn--ghost" onClick={() => setExpanded(!expanded)}>{expanded ? 'Show top 10' : `Show all ${rows.length}`}</button>}</details>
 </section>;
}
