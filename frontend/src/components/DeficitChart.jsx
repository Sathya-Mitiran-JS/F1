export default function DeficitChart({
  rows,
  racesRemaining,
  hasSprints = false
}) {
  if (!rows.length) return null;
  const leader = rows[0];
  const maxPerRace = 26;
  const maxRemaining = racesRemaining * maxPerRace;
  const behind = rows.slice(1).filter(r => Number(r.points) > 0 || rows.indexOf(r) < 12);
  const maxGap = Math.max(1, ...behind.map(r => Number(leader.points) - Number(r.points)));
  return <div className="ladder">
      <div className="ladder-row ladder-row--leader">
        <span className="ladder-pos">1</span>
        <span className="ladder-move" />
        <span className="ladder-name"><b>{leader.name}</b></span>
        <div className="ladder-track">
          <span className="deficit-leader-tag" style={{
          borderColor: leader.team_color
        }}>
            LEADER · {Number(leader.points)} pts
          </span>
        </div>
        <span className="ladder-val" />
      </div>

      {behind.map((r, i) => {
      const gap = Number(leader.points) - Number(r.points);
      const alive = gap <= maxRemaining;
      const pct = gap / maxGap * 100;
      return <div key={r.id} className="ladder-row" style={{
        opacity: alive ? 1 : 0.38
      }}>
            <span className="ladder-pos">{i + 2}</span>
            <span className="ladder-move" />
            <span className="ladder-name">{r.name}{!alive && ' ✝'}</span>
            <div className="ladder-track" title={`${r.name} — ${gap} pts behind ${leader.name}${alive ? '' : ' · mathematically eliminated'}`}>
              <div className="ladder-fill" style={{
            width: `${pct}%`,
            background: r.team_color ?? 'var(--blue)'
          }} />
            </div>
            <span className="ladder-val">−{gap}</span>
          </div>;
    })}
      <div className="chart-footnote">
        {racesRemaining} round{racesRemaining === 1 ? '' : 's'} left · max {maxRemaining} pts still available{hasSprints ? ' (plus sprint points)' : ''} · ✝ dimmed = title mathematically out of reach
      </div>
    </div>;
}
