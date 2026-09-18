import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDrivers } from '../lib/api.js';
import TeamBadge from '../components/TeamBadge.jsx';
function RecordTable({
  rows,
  field,
  label,
  valueFormatter
}) {
  return <div className="card">
      <h2 className="section-title">{label}</h2>
      <table className="grid-table">
        <thead>
          <tr>
            <th className="num">Rank</th>
            <th>Driver</th>
            <th>Team</th>
            <th className="num">{label.split(' ').pop()}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d, i) => <tr key={d.id} className={i === 0 ? 'row-gold' : i === 1 ? 'row-silver' : i === 2 ? 'row-bronze' : ''}>
              <td className="num">
                {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}
              </td>
              <td>
                <Link to={`/driver/${d.id}`} className="link">
                  {d.number != null && <span className="driver-num">#{d.number} </span>}
                  {d.name}
                </Link>
              </td>
              <td>
                {d.team ? <TeamBadge color={d.team_color} name={d.team} size="sm" /> : <span className="muted">—</span>}
              </td>
              <td className="num pts">
                {valueFormatter ? valueFormatter(d[field]) : d[field] ?? '—'}
              </td>
            </tr>)}
        </tbody>
      </table>
    </div>;
}
export default function AllTimeRecords() {
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('wins');
  useEffect(() => {
    getDrivers().then(setDrivers).catch(console.error).finally(() => setLoading(false));
  }, []);
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  const enriched = drivers.map(d => {
    const starts = d.total_race_starts ?? 0;
    return {
      ...d,
      win_rate: starts >= 3 ? (d.total_wins ?? 0) * 100 / starts : null,
      podium_rate: starts >= 3 ? (d.total_podiums ?? 0) * 100 / starts : null,
      points_per_start: starts >= 3 ? (d.total_points ?? 0) / starts : null,
      dnf_rate: starts >= 10 ? (d.total_dnfs ?? 0) * 100 / starts : null
    };
  });
  const TABLES = {
    wins: {
      label: 'All-Time Wins',
      field: 'total_wins'
    },
    podiums: {
      label: 'All-Time Podiums',
      field: 'total_podiums'
    },
    poles: {
      label: 'All-Time Poles',
      field: 'total_poles'
    },
    points: {
      label: 'All-Time Points',
      field: 'total_points',
      fmt: v => v?.toFixed(0)
    },
    starts: {
      label: 'All-Time Race Starts',
      field: 'total_race_starts'
    },
    fastest_laps: {
      label: 'All-Time Fastest Laps',
      field: 'total_fastest_laps'
    },
    championships: {
      label: 'World Championships',
      field: 'world_championships'
    },
    win_rate: {
      label: 'Best Win %',
      field: 'win_rate',
      fmt: v => `${v.toFixed(1)}%`,
      note: 'min 3 starts'
    },
    podium_rate: {
      label: 'Best Podium %',
      field: 'podium_rate',
      fmt: v => `${v.toFixed(1)}%`,
      note: 'min 3 starts'
    },
    pts_per_start: {
      label: 'Points per Start',
      field: 'points_per_start',
      fmt: v => v.toFixed(2),
      note: 'min 3 starts'
    },
    avg_finish: {
      label: 'Best Avg Finish',
      field: 'average_finish',
      fmt: v => `P${v.toFixed(2)}`,
      asc: true,
      note: 'Grid26 races only'
    },
    best_finish: {
      label: 'Best Career Finish',
      field: 'best_finish',
      fmt: v => `P${v}`,
      asc: true
    },
    dotd: {
      label: 'Driver of the Day',
      field: 'driver_of_day_count'
    },
    dnf_rate: {
      label: 'Highest DNF %',
      field: 'dnf_rate',
      fmt: v => `${v.toFixed(1)}%`,
      note: 'min 10 starts'
    },
    dnfs: {
      label: 'Most DNFs',
      field: 'total_dnfs'
    }
  };
  const current = TABLES[tab];
  const sorted = ({
    field,
    asc
  }) => enriched.filter(d => d[field] != null && (asc || d[field] > 0)).sort((a, b) => asc ? a[field] - b[field] : b[field] - a[field]);
  return <div>
      <div className="page-header">
        <h1 className="page-title">All-Time Records</h1>
        <p className="muted">Includes pre-2026 historical career stats</p>
      </div>

      <div className="tabs" style={{
      flexWrap: 'wrap'
    }}>
        {Object.entries(TABLES).map(([key, {
        label
      }]) => <button key={key} className={`tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>
            {label.replace('All-Time ', '').replace('World ', '')}
          </button>)}
      </div>

      {current.note && <p className="muted" style={{
      fontSize: 11,
      marginBottom: 8
    }}>{current.note}</p>}
      <RecordTable rows={sorted(current)} field={current.field} label={current.label} valueFormatter={current.fmt} />
    </div>;
}
