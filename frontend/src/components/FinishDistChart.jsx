import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, Cell } from 'recharts';
const CATEGORIES = [{
  key: 'wins',
  label: 'Win',
  color: '#f4d03f'
}, {
  key: 'podiums',
  label: 'Podium (P2-3)',
  color: '#cd7f32'
}, {
  key: 'points',
  label: 'Points (P4-10)',
  color: '#3498db'
}, {
  key: 'outside',
  label: 'Outside Points',
  color: '#555'
}, {
  key: 'dnf',
  label: 'DNF',
  color: '#c0392b'
}];
export default function FinishDistChart({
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
  const topDrivers = sorted.slice(0, 12);
  const distData = topDrivers.map(d => {
    let wins = 0,
      podiums = 0,
      points = 0,
      outside = 0,
      dnf = 0;
    for (const round of completedRounds) {
      const pos = round[`pos_${d.id}`];
      if (pos === null || pos === undefined) {
        dnf++;
      } else if (pos === 1) {
        wins++;
      } else if (pos <= 3) {
        podiums++;
      } else if (pos <= 10) {
        points++;
      } else {
        outside++;
      }
    }
    return {
      name: d.short_name || d.name.split(' ').pop(),
      wins,
      podiums,
      points,
      outside,
      dnf,
      total: wins + podiums + points + outside + dnf
    };
  }).filter(d => d.total > 0);
  const CustomTooltip = ({
    active,
    payload,
    label
  }) => {
    if (!active || !payload?.length) return null;
    return <div style={{
      background: '#1a1a1a',
      border: '1px solid #333',
      borderRadius: 4,
      padding: '8px 12px',
      fontSize: 11
    }}>
        <div style={{
        color: '#ccc',
        fontWeight: 600,
        marginBottom: 4
      }}>{label}</div>
        {payload.filter(p => p.value > 0).reverse().map(p => <div key={p.name} style={{
        color: p.fill
      }}>
            {p.name}: {p.value}
          </div>)}
      </div>;
  };
  return <ResponsiveContainer width="100%" height={320}>
      <BarChart data={distData} margin={{
      top: 8,
      right: 16,
      bottom: 8,
      left: 0
    }}>
        <XAxis dataKey="name" tick={{
        fill: '#888',
        fontSize: 10
      }} axisLine={{
        stroke: '#333'
      }} tickLine={false} />
        <YAxis tick={{
        fill: '#888',
        fontSize: 11
      }} axisLine={false} tickLine={false} width={24} allowDecimals={false} />
        <Tooltip content={<CustomTooltip />} cursor={{
        fill: '#ffffff08'
      }} />
        <Legend wrapperStyle={{
        fontSize: 11,
        paddingTop: 8
      }} formatter={value => <span style={{
        color: '#ccc'
      }}>{value}</span>} />
        {CATEGORIES.map(cat => <Bar key={cat.key} dataKey={cat.key} name={cat.label} stackId="a" fill={cat.color} />)}
      </BarChart>
    </ResponsiveContainer>;
}
