import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from 'recharts';
const MAX_DRIVERS = 12;
const SRC = [{
  key: 'winPts',
  label: 'Wins',
  color: '#E4C24A'
}, {
  key: 'podPts',
  label: 'P2–P3',
  color: '#5B87CF'
}, {
  key: 'minPts',
  label: 'P4–P10',
  color: '#31517F'
}];
function SrcTooltip({
  active,
  payload,
  label
}) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((s, p) => s + (p.value || 0), 0);
  return <div style={{
    background: '#1a1a1a',
    border: '1px solid #333',
    borderRadius: 4,
    padding: '8px 10px',
    fontSize: 12
  }}>
      <div style={{
      fontWeight: 700,
      marginBottom: 3
    }}>{label} — {Math.round(total)} pts</div>
      {payload.map(p => <div key={p.dataKey} style={{
      color: '#ccc',
      display: 'flex',
      justifyContent: 'space-between',
      gap: 14
    }}>
          <span>
            <span style={{
          display: 'inline-block',
          width: 8,
          height: 8,
          borderRadius: 2,
          background: p.fill,
          marginRight: 6
        }} />
            {p.name}
          </span>
          <span>{Math.round(p.value)}</span>
        </div>)}
    </div>;
}
export default function PointsSourcesChart({
  data,
  drivers
}) {
  if (!data?.length || !drivers?.length) return null;
  const rounds = data.filter(r => r.has_results);
  if (!rounds.length) return null;
  const agg = {};
  for (const d of drivers) agg[d.id] = {
    winPts: 0,
    podPts: 0,
    minPts: 0,
    total: 0
  };
  let prev = null;
  for (const r of rounds) {
    for (const d of drivers) {
      const gained = (r[d.id] ?? 0) - (prev ? prev[d.id] ?? 0 : 0);
      if (gained <= 0) continue;
      const pos = r[`pos_${d.id}`];
      const a = agg[d.id];
      if (pos === 1) a.winPts += gained;else if (pos != null && pos <= 3) a.podPts += gained;else a.minPts += gained;
      a.total += gained;
    }
    prev = r;
  }
  const rows = drivers.map(d => ({
    name: d.short_name || d.name.split(' ').pop(),
    ...agg[d.id]
  })).filter(r => r.total > 0).sort((a, b) => b.total - a.total).slice(0, MAX_DRIVERS);
  if (!rows.length) return <p className="muted">No points scored yet.</p>;
  const height = rows.length * 34 + 60;
  return <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{
      top: 4,
      right: 48,
      bottom: 4,
      left: 8
    }} barSize={16}>
        <XAxis type="number" tick={{
        fill: '#888',
        fontSize: 11
      }} axisLine={{
        stroke: '#333'
      }} tickLine={false} />
        <YAxis type="category" dataKey="name" width={92} tick={{
        fill: '#ccc',
        fontSize: 11
      }} axisLine={false} tickLine={false} />
        <Tooltip content={<SrcTooltip />} cursor={{
        fill: 'rgba(255,255,255,0.04)'
      }} />
        <Legend wrapperStyle={{
        fontSize: 11,
        paddingTop: 6
      }} formatter={value => <span style={{
        color: '#ccc'
      }}>{value}</span>} />
        {SRC.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} stackId="pts" fill={s.color} isAnimationActive={false} stroke="#111" strokeWidth={1} radius={i === 0 ? [2, 0, 0, 2] : 0} />)}
      </BarChart>
    </ResponsiveContainer>;
}
