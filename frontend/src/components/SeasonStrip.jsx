export default function SeasonStrip({
  data,
  drivers
}) {
  const byId = Object.fromEntries(drivers.map(d => [d.id, d]));
  const rounds = data.filter(r => r.has_results);
  if (!rounds.length) return <p className="muted">No completed rounds yet.</p>;
  const code = (name = '') => {
    const last = name.split(' ').pop() ?? '';
    return last.slice(0, 3).toUpperCase();
  };
  const findWinner = r => drivers.find(d => r[`pos_${d.id}`] === 1);
  const findPole = r => drivers.find(d => r[`grid_${d.id}`] === 1);
  let best = {
      name: null,
      len: 0
    },
    cur = {
      id: null,
      len: 0
    };
  for (const r of rounds) {
    const w = findWinner(r);
    if (w && w.id === cur.id) cur.len++;else cur = {
      id: w?.id ?? null,
      len: 1
    };
    if (w && cur.len > best.len) best = {
      name: w.name,
      len: cur.len
    };
  }
  const Row = ({
    label,
    pick
  }) => <div className="strip-row">
      <span className="strip-label">{label}</span>
      <div className="strip-cells">
        {rounds.map(r => {
        const d = pick(r);
        return <div key={r.round} className="strip-cell" style={{
          background: d ? `${d.team_color}26` : 'var(--bg-4)',
          borderColor: d?.team_color ?? 'var(--border)'
        }} title={d ? `R${r.round} ${r.race_name} — ${d.name} (${d.team})` : `R${r.round} ${r.race_name}`}>
              <span className="strip-code" style={{
            color: d?.team_color
          }}>{d ? code(d.name) : '·'}</span>
              <span className="strip-round">R{r.round}</span>
            </div>;
      })}
      </div>
    </div>;
  const winCounts = {};
  for (const r of rounds) {
    const w = findWinner(r);
    if (w) winCounts[w.id] = (winCounts[w.id] ?? 0) + 1;
  }
  const legend = Object.entries(winCounts).map(([id, n]) => ({
    ...byId[id],
    n
  })).sort((a, b) => b.n - a.n);
  return <div>
      <Row label="WIN" pick={findWinner} />
      <Row label="POLE" pick={findPole} />
      <div className="strip-legend">
        {legend.map(d => <span key={d.id} className="strip-legend-item">
            <span className="strip-swatch" style={{
          background: d.team_color
        }} />
            {d.name} <b>×{d.n}</b>
          </span>)}
      </div>
      {best.len >= 3 && <div className="chart-footnote">Longest winning streak: <b>{best.name}</b> — {best.len} in a row</div>}
    </div>;
}
