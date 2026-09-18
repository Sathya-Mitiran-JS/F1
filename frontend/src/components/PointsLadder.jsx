import { Link } from 'react-router-dom';
export default function PointsLadder({
  rows,
  type = 'driver'
}) {
  const shown = rows.filter(r => r.points > 0 || rows.indexOf(r) < 12);
  const max = Math.max(1, ...shown.map(r => Number(r.points)));
  return <div className="ladder">
      {shown.map((r, i) => {
      const pct = Number(r.points) / max * 100;
      const moved = r.position_change ?? 0;
      return <div key={r.id} className="ladder-row">
            <span className="ladder-pos">{i + 1}</span>
            <span className="ladder-move">
              {moved > 0 ? <span style={{
            color: 'var(--green)'
          }}>▲</span> : moved < 0 ? <span style={{
            color: 'var(--red)'
          }}>▼</span> : ''}
            </span>
            <span className="ladder-name">
              {type === 'driver' ? <Link className="link" to={`/driver/${r.id}`}>{r.name}</Link> : r.name}
            </span>
            <div className="ladder-track" title={`${r.name} — ${r.points} pts · ${r.wins} wins · ${r.podiums} podiums`}>
              <div className="ladder-fill" style={{
            width: `${pct}%`,
            background: r.team_color ?? r.color_primary ?? 'var(--blue)'
          }} />
              {}
              {r.wins > 0 && (pct > 72 ? <span className="ladder-pips ladder-pips--inside" style={{
            left: `calc(${pct}% - 8px)`
          }}>
                  {'●'.repeat(Math.min(r.wins, 12))}{r.wins > 12 ? '…' : ''}
                </span> : <span className="ladder-pips" style={{
            left: `calc(${pct}% + 8px)`
          }}>
                  {'●'.repeat(Math.min(r.wins, 12))}{r.wins > 12 ? '…' : ''}
                </span>)}
            </div>
            <span className="ladder-val">{Number(r.points)}</span>
          </div>;
    })}
      <div className="chart-footnote">Bar length = points · pips after the bar = race wins · ▲▼ = places moved since the previous round</div>
    </div>;
}
