import { BarChart, Bar, XAxis, YAxis, Tooltip, Cell, ResponsiveContainer } from 'recharts';
const MAX_SLOTS = 4;
const SLOT_OPACITY = [1, 0.55, 0.32, 0.2];
function SplitTooltip({
  active,
  payload
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return <div style={{
    background: '#1a1a1a',
    border: '1px solid #333',
    borderRadius: 4,
    padding: '8px 10px'
  }}>
      <div style={{
      color: '#aaa',
      fontSize: 11,
      marginBottom: 4
    }}>
        {row.team} — {row.total} pts
      </div>
      {row.split.map((s, i) => <div key={i} style={{
      fontSize: 12,
      color: '#ddd',
      display: 'flex',
      gap: 8,
      justifyContent: 'space-between'
    }}>
          <span>
            <span style={{
          display: 'inline-block',
          width: 8,
          height: 8,
          borderRadius: 2,
          background: row.color,
          opacity: SLOT_OPACITY[i] ?? 0.2,
          marginRight: 6
        }} />
            {s.name}
          </span>
          <span>{s.pts}</span>
        </div>)}
    </div>;
}
export default function TeamSplitChart({
  data,
  drivers
}) {
  if (!data?.length || !drivers?.length) return null;
  const rounds = data.filter(r => r.has_results);
  if (!rounds.length) return null;
  const last = rounds[rounds.length - 1];
  const byTeam = {};
  for (const d of drivers) {
    if (!d.team) continue;
    byTeam[d.team] ??= {
      team: d.team,
      color: d.team_color || '#888',
      split: []
    };
    byTeam[d.team].split.push({
      name: d.short_name || d.name.split(' ').pop(),
      pts: last[d.id] ?? 0
    });
  }
  const rows = Object.values(byTeam).map(t => {
    const split = [...t.split].sort((a, b) => b.pts - a.pts).slice(0, MAX_SLOTS);
    const row = {
      team: t.team,
      color: t.color,
      split,
      total: split.reduce((s, x) => s + x.pts, 0)
    };
    split.forEach((s, i) => {
      row[`d${i}`] = s.pts;
    });
    return row;
  }).sort((a, b) => b.total - a.total);
  const height = rows.length * 36 + 30;
  return <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{
      top: 4,
      right: 48,
      bottom: 4,
      left: 8
    }} barSize={18}>
        <XAxis type="number" tick={{
        fill: '#888',
        fontSize: 11
      }} axisLine={{
        stroke: '#333'
      }} tickLine={false} />
        <YAxis type="category" dataKey="team" width={110} tick={{
        fill: '#ccc',
        fontSize: 11
      }} axisLine={false} tickLine={false} />
        <Tooltip content={<SplitTooltip />} cursor={{
        fill: 'rgba(255,255,255,0.04)'
      }} />
        {Array.from({
        length: MAX_SLOTS
      }, (_, slot) => <Bar key={slot} dataKey={`d${slot}`} stackId="pts" isAnimationActive={false} radius={slot === 0 ? [2, 0, 0, 2] : 0}>
            {rows.map((r, i) => <Cell key={i} fill={r.color} fillOpacity={SLOT_OPACITY[slot] ?? 0.2} stroke="#111" strokeWidth={1} />)}
          </Bar>)}
      </BarChart>
    </ResponsiveContainer>;
}
