import { Link } from 'react-router-dom';
import TeamBadge from './TeamBadge.jsx';
function PosChange({
  delta
}) {
  if (delta === null || delta === undefined || delta === 0) return null;
  const up = delta > 0;
  return <span className={`pos-change pos-change--${up ? 'up' : 'down'}`} style={{
    marginLeft: 4
  }}>
      {up ? '▲' : '▼'}{Math.abs(delta)}
    </span>;
}
export default function StandingsTable({
  rows,
  type = 'driver',
  year
}) {
  if (!rows?.length) return <p className="muted">No data.</p>;
  if (type === 'driver') {
    return <table className="grid-table">
        <thead>
          <tr>
            <th style={{
            width: 44
          }}>Pos</th>
            <th>Driver</th>
            <th>Team</th>
            <th className="num">Pts</th>
            <th className="num">W</th>
            <th className="num">Pod</th>
            <th className="num">FL</th>
            <th className="num">DNF</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => <tr key={r.id}>
              <td>
                <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4
            }}>
                  <span className={`pos-chip${r.position <= 3 ? ` pos-chip--${r.position}` : ''}`}>
                    {r.position}
                  </span>
                  <PosChange delta={r.position_change} />
                </div>
              </td>
              <td>
                <Link to={`/driver/${r.id}${year ? `?year=${year}` : ''}`} className="link" style={{
              textDecoration: 'none',
              fontWeight: 600
            }}>
                  {r.number != null && <span className="driver-num" style={{
                marginRight: 6
              }}>#{r.number}</span>}
                  {r.name}
                </Link>
              </td>
              <td><TeamBadge color={r.team_color} name={r.team} size="sm" /></td>
              <td className="num pts" style={{
            color: 'var(--text-0)',
            fontSize: 14
          }}>{r.points}</td>
              <td className="num">{r.wins}</td>
              <td className="num">{r.podiums}</td>
              <td className="num">{r.fastest_laps ?? 0}</td>
              <td className="num">{r.dnfs}</td>
            </tr>)}
        </tbody>
      </table>;
  }
  return <table className="grid-table">
      <thead>
        <tr>
          <th style={{
          width: 44
        }}>Pos</th>
          <th>Team</th>
          <th className="num">Pts</th>
          <th className="num">W</th>
          <th className="num">Pod</th>
          <th className="num">DNF</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => <tr key={r.id}>
            <td>
              <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4
          }}>
                <span className={`pos-chip${r.position <= 3 ? ` pos-chip--${r.position}` : ''}`}>
                  {r.position}
                </span>
                <PosChange delta={r.position_change} />
              </div>
            </td>
            <td>
              <Link to={`/team/${r.id}`} className="link" style={{
            textDecoration: 'none'
          }}>
                <TeamBadge color={r.color_primary} name={r.name} size="sm" />
              </Link>
            </td>
            <td className="num pts" style={{
          color: 'var(--text-0)',
          fontSize: 14
        }}>{r.points}</td>
            <td className="num">{r.wins}</td>
            <td className="num">{r.podiums}</td>
            <td className="num">{r.dnfs}</td>
          </tr>)}
      </tbody>
    </table>;
}
