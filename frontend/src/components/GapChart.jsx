import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
const MAX_LINES = 10;
export default function GapChart({
  data,
  drivers
}) {
  if (!data?.length || !drivers?.length) return null;
  const rounds = data.filter(r => r.has_results);
  if (!rounds.length) return null;
  const last = rounds[rounds.length - 1];
  const sorted = [...drivers].sort((a, b) => (last[b.id] ?? 0) - (last[a.id] ?? 0));
  const shown = sorted.slice(0, MAX_LINES);
  const gapData = rounds.map(r => {
    const leaderPts = Math.max(...drivers.map(d => r[d.id] ?? 0));
    const row = {
      round: r.round,
      race_name: r.race_name
    };
    for (const d of shown) row[d.id] = leaderPts - (r[d.id] ?? 0);
    return row;
  });
  return <ResponsiveContainer width="100%" height={340}>
      <LineChart data={gapData} margin={{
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
        <YAxis reversed tick={{
        fill: '#888',
        fontSize: 11
      }} axisLine={false} tickLine={false} width={40} tickFormatter={v => `-${v}`} />
        <Tooltip contentStyle={{
        background: '#1a1a1a',
        border: '1px solid #333',
        borderRadius: 4
      }} labelStyle={{
        color: '#aaa',
        fontSize: 11
      }} itemStyle={{
        fontSize: 12
      }} formatter={v => v === 0 ? 'Leader' : `-${v} pts`} labelFormatter={(v, payload) => {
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
