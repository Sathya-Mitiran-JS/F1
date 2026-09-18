import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSeasonRaces, getCurrentYear } from '../lib/api.js';
const FLAG = {
  'Australia': '🇦🇺',
  'China': '🇨🇳',
  'Japan': '🇯🇵',
  'USA': '🇺🇸',
  'United States': '🇺🇸',
  'Canada': '🇨🇦',
  'Monaco': '🇲🇨',
  'Spain': '🇪🇸',
  'Austria': '🇦🇹',
  'Great Britain': '🇬🇧',
  'UK': '🇬🇧',
  'Hungary': '🇭🇺',
  'Belgium': '🇧🇪',
  'Netherlands': '🇳🇱',
  'Italy': '🇮🇹',
  'Azerbaijan': '🇦🇿',
  'Singapore': '🇸🇬',
  'Mexico': '🇲🇽',
  'Brazil': '🇧🇷',
  'Las Vegas': '🇺🇸',
  'Qatar': '🇶🇦',
  'UAE': '🇦🇪',
  'Abu Dhabi': '🇦🇪'
};
export default function Calendar() {
  const [year, setYear] = useState(null);
  const [races, setRaces] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getCurrentYear().then(y => {
      setYear(y);
      return getSeasonRaces(y);
    }).then(setRaces).catch(console.error).finally(() => setLoading(false));
  }, []);
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  return <div>
      <div className="page-header">
        <h1 className="page-title">{year} Calendar</h1>
        <p className="muted">{races.length} rounds</p>
      </div>

      <table className="grid-table">
        <thead>
          <tr>
            <th className="num">Rd</th>
            <th>Race</th>
            <th>Circuit</th>
            <th>Location</th>
            <th>Date</th>
            <th>Winner</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {races.map(r => {
          const flag = FLAG[r.country] ?? '🏁';
          const done = !!r.winner;
          const sim = r.result_origin === 'simulation' && done;
          return <tr key={r.id} className={sim ? 'row-extrapolated' : done ? 'row-completed' : ''}>
                <td className="num">{r.round_number}</td>
                <td>
                  <Link to={done ? `/race/${r.id}` : `/weekend/${r.id}`} className="link">{r.race_name}</Link>
                  {r.is_sprint_weekend ? <span className="badge badge--sprint" style={{
                marginLeft: 6
              }}>S</span> : null}
                </td>
                <td className="muted">{r.circuit_name}</td>
                <td>{flag} {r.city}, {r.country}</td>
                <td className="muted">
                  {r.race_date ? new Date(r.race_date).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric'
              }) : '—'}
                </td>
                <td>
                  {done ? <>{r.winner} <span className={r.result_origin === 'played' ? 'origin-chip played' : 'origin-tag'}>{r.result_origin === 'played' ? 'PLAYED' : r.result_origin === 'real' ? 'REAL' : 'SIMULATED'}</span></> : sim ? <span className="badge badge--extrapolated">SIM</span> : <span className="muted">—</span>}
                </td>
                <td style={{
              display: 'flex',
              gap: 4
            }}>
                  <Link to={done ? `/race/${r.id}` : `/weekend/${r.id}`} className="btn btn--ghost" style={{
                padding: '2px 8px',
                fontSize: '0.75rem'
              }}>
                    →
                  </Link>
                  {done && <Link to={`/entry?weekendId=${r.id}`} className="btn btn--ghost" style={{
                padding: '2px 8px',
                fontSize: '0.75rem'
              }}>
                      ✏
                    </Link>}
                </td>
              </tr>;
        })}
        </tbody>
      </table>
    </div>;
}
