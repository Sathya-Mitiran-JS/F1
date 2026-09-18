import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
function DonutTooltip({
  active,
  payload
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return <div style={{
    background: '#1a1a1a',
    border: '1px solid #333',
    borderRadius: 4,
    padding: '8px 10px',
    fontSize: 12
  }}>
      <span style={{
      fontWeight: 700
    }}>{d.name}</span> — {d.value} win{d.value !== 1 ? 's' : ''} ({d.pct}%)
    </div>;
}
export default function WinShareDonut({
  data,
  drivers,
  metric = 'wins'
}) {
  if (!data?.length || !drivers?.length) return null;
  const rounds = data.filter(r => r.has_results);
  if (!rounds.length) return null;
  const counts = {};
  for (const r of rounds) {
    for (const d of drivers) {
      const pos = r[`pos_${d.id}`];
      const hit = metric === 'wins' ? pos === 1 : pos != null && pos <= 3;
      if (hit) counts[d.id] = (counts[d.id] ?? 0) + 1;
    }
  }
  const total = Object.values(counts).reduce((s, v) => s + v, 0);
  if (!total) return <p className="muted">No results yet.</p>;
  const teamSeen = {};
  const slices = drivers.filter(d => counts[d.id]).map(d => {
    const n = teamSeen[d.team] = (teamSeen[d.team] ?? 0) + 1;
    return {
      name: d.short_name || d.name.split(' ').pop(),
      value: counts[d.id],
      pct: Math.round(counts[d.id] * 100 / total),
      color: d.team_color || '#888',
      opacity: n === 1 ? 1 : 0.55
    };
  }).sort((a, b) => b.value - a.value);
  return <div style={{
    position: 'relative'
  }}>
      <ResponsiveContainer width="100%" height={360}>
        <PieChart>
          <Pie data={slices} dataKey="value" nameKey="name" innerRadius={78} outerRadius={120} paddingAngle={2} stroke="#111" strokeWidth={2} isAnimationActive={false} label={({
          name,
          value,
          x,
          y,
          textAnchor
        }) => <text x={x} y={y} textAnchor={textAnchor} fill="#c8cdd8" fontSize={11}>
                {name} ({value})
              </text>} labelLine={{
          stroke: '#444'
        }}>
            {slices.map((s, i) => <Cell key={i} fill={s.color} fillOpacity={s.opacity} />)}
          </Pie>
          <Tooltip content={<DonutTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      <div style={{
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      textAlign: 'center',
      pointerEvents: 'none'
    }}>
        <div style={{
        fontSize: 26,
        fontWeight: 700
      }}>{total}</div>
        <div style={{
        fontSize: 10,
        color: 'var(--text-2)',
        textTransform: 'uppercase',
        letterSpacing: 1
      }}>
          {metric === 'wins' ? 'race wins' : 'podium spots'}
        </div>
      </div>
    </div>;
}
