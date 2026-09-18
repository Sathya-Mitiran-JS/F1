import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
export default function TeamPointsChart({
  data,
  drivers
}) {
  if (!data?.length || !drivers?.length) return null;
  const rounds = data.filter(r => r.has_results);
  if (!rounds.length) return null;
  const teams = [];
  const seen = new Set();
  for (const d of drivers) {
    if (!d.team || seen.has(d.team)) continue;
    seen.add(d.team);
    teams.push({
      name: d.team,
      color: d.team_color || '#888'
    });
  }
  const teamData = rounds.map(r => {
    const row = {
      round: r.round,
      race_name: r.race_name
    };
    for (const t of teams) row[t.name] = 0;
    for (const d of drivers) {
      if (d.team) row[d.team] += r[d.id] ?? 0;
    }
    return row;
  });
  const last = teamData[teamData.length - 1];
  const sorted = [...teams].sort((a, b) => (last[b.name] ?? 0) - (last[a.name] ?? 0));
  return <ResponsiveContainer width="100%" height={340}>
      <LineChart data={teamData} margin={{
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
      }} axisLine={false} tickLine={false} width={44} />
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
      }} itemSorter={item => -item.value} />
        <Legend wrapperStyle={{
        fontSize: 11,
        paddingTop: 8
      }} formatter={value => <span style={{
        color: '#ccc'
      }}>{value}</span>} />
        {sorted.map(t => <Line key={t.name} type="monotone" dataKey={t.name} name={t.name} stroke={t.color} strokeWidth={2} dot={false} activeDot={{
        r: 4
      }} />)}
      </LineChart>
    </ResponsiveContainer>;
}
