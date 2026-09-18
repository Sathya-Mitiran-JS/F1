import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, ReferenceLine } from 'recharts';
const MAX_LINES = 10;
const CustomDot = ({
  cx,
  cy,
  payload,
  dataKey
}) => {
  const pos = payload[dataKey];
  if (pos == null) return null;
  return <circle cx={cx} cy={cy} r={3} fill="currentColor" stroke="none" />;
};
export default function RacePositionChart({
  data,
  drivers
}) {
  if (!data?.length || !drivers?.length) return null;
  const completedRounds = data.filter(r => r.has_results);
  if (!completedRounds.length) return <p className="muted" style={{
    padding: 16
  }}>No race results yet.</p>;
  const last = data[data.length - 1];
  const sorted = [...drivers].sort((a, b) => (last[b.id] ?? 0) - (last[a.id] ?? 0));
  const shown = sorted.slice(0, MAX_LINES);
  const CustomTooltip = ({
    active,
    payload,
    label
  }) => {
    if (!active || !payload?.length) return null;
    const round = data.find(r => r.round === label);
    const entries = payload.filter(p => p.value != null).sort((a, b) => a.value - b.value);
    return <div style={{
      background: '#1a1a1a',
      border: '1px solid #333',
      borderRadius: 4,
      padding: '8px 12px',
      fontSize: 11
    }}>
        <div style={{
        color: '#aaa',
        marginBottom: 4
      }}>R{label}{round?.race_name ? ` — ${round.race_name}` : ''}</div>
        {entries.map(p => <div key={p.dataKey} style={{
        color: p.stroke
      }}>
            {p.name}: P{p.value}
          </div>)}
      </div>;
  };
  return <ResponsiveContainer width="100%" height={340}>
      <LineChart data={completedRounds} margin={{
      top: 8,
      right: 16,
      bottom: 8,
      left: 0
    }}>
        <XAxis dataKey="round" tick={{
        fill: '#888',
        fontSize: 11
      }} axisLine={{
        stroke: '#333'
      }} tickLine={false} tickFormatter={v => `R${v}`} />
        <YAxis reversed domain={[1, 20]} tick={{
        fill: '#888',
        fontSize: 11
      }} axisLine={false} tickLine={false} width={32} tickFormatter={v => `P${v}`} ticks={[1, 3, 5, 10, 15, 20]} />
        <ReferenceLine y={3} stroke="#444" strokeDasharray="3 3" />
        <ReferenceLine y={10} stroke="#333" strokeDasharray="3 3" />
        <Tooltip content={<CustomTooltip />} />
        <Legend wrapperStyle={{
        fontSize: 11,
        paddingTop: 8
      }} formatter={value => <span style={{
        color: '#ccc'
      }}>{value}</span>} />
        {shown.map(d => <Line key={d.id} type="monotone" dataKey={`pos_${d.id}`} name={d.short_name || d.name.split(' ').pop()} stroke={d.team_color || '#888'} strokeWidth={2} dot={{
        r: 4,
        fill: d.team_color || '#888',
        strokeWidth: 0
      }} activeDot={{
        r: 5
      }} connectNulls={false} />)}
      </LineChart>
    </ResponsiveContainer>;
}
