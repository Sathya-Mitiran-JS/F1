import { Link } from 'react-router-dom';
import TeamBadge from './TeamBadge.jsx';
function posChange(grid, finish) {
  if (grid == null || finish == null) return null;
  return grid - finish;
}
function PosChangeCell({
  grid,
  finish
}) {
  const delta = posChange(grid, finish);
  if (delta === null || delta === 0) return <span className="muted">—</span>;
  const cls = delta > 0 ? 'pos-change--up' : 'pos-change--down';
  return <span className={`pos-change ${cls}`}>{delta > 0 ? '▲' : '▼'}{Math.abs(delta)}</span>;
}
export default function RaceResultTable({
  results
}) {
  if (!results?.length) return <p className="muted">No results.</p>;
  return <table className="grid-table">
      <thead>
        <tr>
          <th className="num">Pos</th>
          <th>Driver</th>
          <th>Team</th>
          <th className="num">Quali</th>
          <th className="num">Grid</th>
          <th className="num">+/-</th>
          <th className="num">Pts</th>
          <th>Notes</th>
        </tr>
      </thead>
      <tbody>
        {results.map(r => {
        const finPos = r.finishing_position ?? r.position;
        const driverName = r.driver_name ?? r.driver;
        const teamName = r.team_name ?? r.team;
        return <tr key={r.driver_id} className={r.dnf ? 'row-dnf' : ''}>
              <td className="num">
                {finPos ?? (r.dnf ? <span className="badge badge--dnf">DNF</span> : '—')}
              </td>
              <td>
                <Link to={`/driver/${r.driver_id}`} className="link">
                  {r.number && <span className="driver-num">#{r.number} </span>}
                  {driverName}
                </Link>
              </td>
              <td>
                <TeamBadge color={r.team_color} name={teamName} size="sm" />
              </td>
              <td className="num">{r.qualifying_position ?? '—'}</td>
              <td className="num">{r.grid_position ?? '—'}</td>
              <td className="num">
                <PosChangeCell grid={r.grid_position} finish={finPos} />
              </td>
              <td className="num pts">{r.points > 0 ? r.points : '—'}</td>
              <td>
                {r.fastest_lap ? <span className="badge badge--fl">FL</span> : null}
                {r.driver_of_day ? <span className="badge badge--dotd">DOTD</span> : null}
                {r.dnf && r.dnf_reason ? <span className="badge badge--dnf">{r.dnf_reason}</span> : null}
              </td>
            </tr>;
      })}
      </tbody>
    </table>;
}
