import { ScatterChart, Scatter, XAxis, YAxis, ZAxis, Tooltip, Cell, ReferenceLine, ResponsiveContainer, LabelList } from 'recharts';
const MIN_RACES = 5;
function PaceTooltip({
  active,
  payload
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const delta = d.avgGrid - d.avgFinish;
  return <div style={{
    background: '#1a1a1a',
    border: '1px solid #333',
    borderRadius: 4,
    padding: '8px 10px',
    fontSize: 12
  }}>
      <div style={{
      fontWeight: 700,
      marginBottom: 2
    }}>{d.name}</div>
      <div style={{
      color: '#aaa'
    }}>Avg grid: P{d.avgGrid.toFixed(1)}</div>
      <div style={{
      color: '#aaa'
    }}>Avg finish: P{d.avgFinish.toFixed(1)}</div>
      <div style={{
      color: delta > 0 ? '#7ec97e' : '#e06c75'
    }}>
        {delta > 0 ? `Gains ${delta.toFixed(1)} places/race` : delta < 0 ? `Loses ${(-delta).toFixed(1)} places/race` : 'Holds position'}
      </div>
    </div>;
}
export default function PaceScatter({
  data,
  drivers
}) {
  if (!data?.length || !drivers?.length) return null;
  const rounds = data.filter(r => r.has_results);
  if (!rounds.length) return null;
  const dots = drivers.map(d => {
    let gSum = 0,
      fSum = 0,
      n = 0;
    for (const r of rounds) {
      const g = r[`grid_${d.id}`],
        f = r[`pos_${d.id}`];
      if (g != null && f != null) {
        gSum += g;
        fSum += f;
        n++;
      }
    }
    if (n < MIN_RACES) return null;
    return {
      name: d.short_name || d.name.split(' ').pop(),
      color: d.team_color || '#888',
      avgGrid: gSum / n,
      avgFinish: fSum / n,
      races: n
    };
  }).filter(Boolean);
  if (!dots.length) return <p className="muted">Not enough grid data yet.</p>;
  const maxAxis = Math.ceil(Math.max(...dots.map(d => Math.max(d.avgGrid, d.avgFinish)))) + 1;
  return <ResponsiveContainer width="100%" height={420}>
      <ScatterChart margin={{
      top: 16,
      right: 24,
      bottom: 16,
      left: 8
    }}>
        <XAxis type="number" dataKey="avgGrid" name="Avg grid" domain={[0, maxAxis]} tick={{
        fill: '#888',
        fontSize: 11
      }} axisLine={{
        stroke: '#333'
      }} tickLine={false} tickFormatter={v => `P${v}`} label={{
        value: 'Average grid position →',
        position: 'insideBottom',
        offset: -8,
        fill: '#888',
        fontSize: 11
      }} />
        <YAxis type="number" dataKey="avgFinish" name="Avg finish" domain={[0, maxAxis]} reversed tick={{
        fill: '#888',
        fontSize: 11
      }} axisLine={false} tickLine={false} width={42} tickFormatter={v => `P${v}`} label={{
        value: '← Average finish',
        angle: -90,
        position: 'insideLeft',
        fill: '#888',
        fontSize: 11
      }} />
        <ZAxis range={[90, 90]} />
        {}
        <ReferenceLine segment={[{
        x: 0,
        y: 0
      }, {
        x: maxAxis,
        y: maxAxis
      }]} stroke="#444" strokeDasharray="4 4" />
        <Tooltip content={<PaceTooltip />} cursor={{
        strokeDasharray: '3 3',
        stroke: '#555'
      }} />
        <Scatter data={dots} isAnimationActive={false}>
          <LabelList dataKey="name" position="top" fill="#c8cdd8" fontSize={10} stroke="none" />
          {dots.map((d, i) => <Cell key={i} fill={d.color} stroke="#111" strokeWidth={1} />)}
        </Scatter>
      </ScatterChart>
    </ResponsiveContainer>;
}
