export default function FormRange({
  data,
  drivers
}) {
  const rounds = data.filter(r => r.has_results);
  const GRID = 24;
  const rows = drivers.map(d => {
    const fins = rounds.map(r => r[`pos_${d.id}`]).filter(p => p != null);
    const dnfs = rounds.filter(r => r[`dnf_${d.id}`] === true).length;
    if (fins.length < 3) return null;
    const best = Math.min(...fins);
    const worst = Math.max(...fins);
    const avg = fins.reduce((a, b) => a + b, 0) / fins.length;
    return {
      ...d,
      best,
      worst,
      avg,
      dnfs,
      n: fins.length
    };
  }).filter(Boolean).sort((a, b) => a.avg - b.avg).slice(0, 16);
  if (!rows.length) return <p className="muted">Not enough completed races yet (3+ finishes needed).</p>;
  const x = p => (p - 1) / (GRID - 1) * 100;
  return <div>
      {}
      <div className="range-scale">
        <span className="range-name" />
        <div className="range-track-head">
          {[1, 5, 10, 15, 20, 24].map(p => <span key={p} className="range-tick" style={{
          left: `${x(p)}%`
        }}>P{p}</span>)}
        </div>
        <span className="range-meta" />
      </div>

      {rows.map(d => <div key={d.id} className="range-row">
          <span className="range-name">{d.name}</span>
          <div className="range-track" title={`${d.name} — best P${d.best}, average P${d.avg.toFixed(1)}, worst P${d.worst} · ${d.n} finishes · ${d.dnfs} DNF${d.dnfs === 1 ? '' : 's'}`}>
            {}
            <span className="range-guide" style={{
          left: `${x(3)}%`
        }} />
            <span className="range-guide" style={{
          left: `${x(10)}%`
        }} />
            <div className="range-bar" style={{
          left: `${x(d.best)}%`,
          width: `${Math.max(x(d.worst) - x(d.best), 1.5)}%`,
          background: `${d.team_color}55`,
          borderColor: d.team_color
        }} />
            <span className="range-avg" style={{
          left: `${x(d.avg)}%`,
          background: d.team_color
        }} />
          </div>
          <span className="range-meta">
            avg <b>P{d.avg.toFixed(1)}</b>{d.dnfs > 0 && <span className="muted"> · {d.dnfs} DNF</span>}
          </span>
        </div>)}
      <div className="chart-footnote">
        Bar spans best → worst finish · dot = season average · guides at P3 (podium) and P10 (points) · sorted by average, min 3 finishes, DNFs excluded from the range
      </div>
    </div>;
}
