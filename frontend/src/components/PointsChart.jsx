import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
const MAX_LINES = 10;
export default function PointsChart({
  data,
  drivers
}) {
  if (!data?.length || !drivers?.length) return null;
  const last = data[data.length - 1];
  const sorted = [...drivers].sort((a, b) => (last[b.id] ?? 0) - (last[a.id] ?? 0));
  const shown = sorted.slice(0, MAX_LINES);
  return <ResponsiveContainer width="100%" height={320}>
      <LineChart data={data} margin={{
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
        <YAxis tick={{
        fill: '#888',
        fontSize: 11
      }} axisLine={false} tickLine={false} width={36} />
        <Tooltip contentStyle={{
        background: '#1a1a1a',
        border: '1px solid #333',
        borderRadius: 4
      }} labelStyle={{
        color: '#aaa',
        fontSize: 11
      }} itemStyle={{
        fontSize: 12
      }} labelFormatter={(v, payload) => {
        const rn = payload?.[0]?.payload?.race_name;
        return rn ? `R${v} — ${rn}` : `Round ${v}`;
      }} />
        <Legend wrapperStyle={{
        fontSize: 11,
        paddingTop: 8
      }} formatter={value => <span style={{
        color: '#ccc'
      }}>{value}</span>} />
        {shown.map(d => <Line key={d.id} type="monotone" dataKey={d.id} name={d.short_name || d.name.split(' ').pop()} stroke={d.team_color || '#888'} strokeWidth={2} dot={false} activeDot={{
        r: 4
      }} />)}
      </LineChart>
    </ResponsiveContainer>;
}
