import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDrivers } from '../lib/api.js';
import TeamBadge from '../components/TeamBadge.jsx';
export default function DriversPage() {
  const [drivers, setDrivers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getDrivers().then(setDrivers).catch(console.error).finally(() => setLoading(false));
  }, []);
  const filtered = drivers.filter(d => d.name.toLowerCase().includes(search.toLowerCase()) || (d.team || '').toLowerCase().includes(search.toLowerCase()));
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  return <div>
      <div className="page-header">
        <h1 className="page-title">Drivers</h1>
        <input className="input-field" style={{
        width: 220
      }} placeholder="Search drivers…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <table className="grid-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Driver</th>
            <th>Team</th>
            <th>Nat</th>
            <th className="num">Starts</th>
            <th className="num">W</th>
            <th className="num">Pod</th>
            <th className="num">WC</th>
            <th className="num">Pts</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map(d => <tr key={d.id}>
              <td className="driver-num">{d.number ?? '—'}</td>
              <td>
                <Link to={`/driver/${d.id}`} className="link">
                  {d.name}
                </Link>
              </td>
              <td>
                {d.team ? <TeamBadge color={d.team_color} name={d.team} size="sm" /> : <span className="muted">—</span>}
              </td>
              <td className="muted">{d.nationality || '—'}</td>
              <td className="num">{d.total_race_starts ?? 0}</td>
              <td className="num">{d.total_wins ?? 0}</td>
              <td className="num">{d.total_podiums ?? 0}</td>
              <td className="num">{d.world_championships ?? 0}</td>
              <td className="num pts">{d.total_points ?? 0}</td>
            </tr>)}
        </tbody>
      </table>
    </div>;
}
