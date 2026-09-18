import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
const MAX_LINES = 10;
export default function BumpChart({
  data,
  drivers
}) {
  if (!data?.length || !drivers?.length) return null;
  const rounds = data.filter(r => r.has_results);
  if (!rounds.length) return null;
  const bumpData = rounds.map(r => {
    const order = [...drivers].sort((a, b) => (r[b.id] ?? 0) - (r[a.id] ?? 0) || a.name.localeCompare(b.name));
    const row = {
      round: r.round,
      race_name: r.race_name
    };
    order.forEach((d, i) => {
      row[`rank_${d.id}`] = i + 1;
    });
    return row;
  });
  const last = rounds[rounds.length - 1];
  const shown = [...drivers].sort((a, b) => (last[b.id] ?? 0) - (last[a.id] ?? 0)).slice(0, MAX_LINES);
  const maxRankShown = Math.min(drivers.length, 14);
  return <ResponsiveContainer width="100%" height={360}>
      <LineChart data={bumpData} margin={{
      top: 16,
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
        <YAxis reversed domain={[1, maxRankShown]} allowDataOverflow ticks={Array.from({
        length: maxRankShown
      }, (_, i) => i + 1)} interval={0} tick={{
        fill: '#888',
        fontSize: 10
      }} axisLine={false} tickLine={false} width={34} tickFormatter={v => `P${v}`} />
        <Tooltip contentStyle={{
        background: '#1a1a1a',
        border: '1px solid #333',
        borderRadius: 4
      }} labelStyle={{
        color: '#aaa',
        fontSize: 11
      }} itemStyle={{
        fontSize: 12
      }} formatter={v => `P${v}`} labelFormatter={(v, payload) => {
        const rn = payload?.[0]?.payload?.race_name;
        return rn ? `R${v} — ${rn}` : `Round ${v}`;
      }} itemSorter={item => item.value} />
        <Legend wrapperStyle={{
        fontSize: 11,
        paddingTop: 8
      }} formatter={value => <span style={{
        color: '#ccc'
      }}>{value}</span>} />
        {shown.map(d => <Line key={d.id} type="monotone" dataKey={`rank_${d.id}`} name={d.short_name || d.name.split(' ').pop()} stroke={d.team_color || '#888'} strokeWidth={2} dot={{
        r: 2.5,
        strokeWidth: 0,
        fill: d.team_color || '#888'
      }} activeDot={{
        r: 4
      }} />)}
      </LineChart>
    </ResponsiveContainer>;
}
