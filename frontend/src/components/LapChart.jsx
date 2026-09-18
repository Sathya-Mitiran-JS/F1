import { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceDot } from 'recharts';
import { getRaceLaps } from '../lib/api.js';
const PALETTE = ['#e10600', '#00d2be', '#0090ff', '#ff8700', '#9b59b6', '#2ecc71', '#f1c40f', '#e91e63', '#1abc9c', '#e67e22', '#3498db', '#95a5a6', '#c0392b', '#16a085', '#8e44ad', '#d35400', '#27ae60', '#2980b9', '#f39c12', '#7f8c8d', '#c0392b', '#00b894', '#6c5ce7', '#fab1a0', '#fd79a8', '#00cec9', '#a29bfe', '#ffeaa7'];
const COMPOUND_DOT = {
  soft: '🔴',
  medium: '🟡',
  hard: '⚪',
  inter: '🟢',
  wet: '🔵'
};
export default function LapChart({
  raceId
}) {
  const [data, setData] = useState(null);
  const [mode, setMode] = useState('position');
  const [hidden, setHidden] = useState({});
  useEffect(() => {
    getRaceLaps(raceId).then(setData).catch(() => setData({
      available: false
    }));
  }, [raceId]);
  if (!data) return <p className="muted">Loading lap data…</p>;
  if (!data.available) return <p className="muted">No lap data is available yet. Record the race first.</p>;
  const drivers = data.drivers;
  const colorOf = i => drivers[i]?.team_color || PALETTE[i % PALETTE.length];
  const rows = [];
  for (let lap = 1; lap <= data.lap_count; lap++) {
    const row = {
      lap
    };
    drivers.forEach(d => {
      const l = d.laps.find(x => x.lap === lap);
      if (l) row[d.name] = mode === 'position' ? l.position : l.gap;
    });
    rows.push(row);
  }
  return <div>{data.estimated && <p className="telemetry-note">{data.explanation}</p>}{(data.events ?? []).map(e => <p className="entry-status" key={e.id ?? `${e.lap}-${e.ahead}`}>{e.kind === 'finish_gap' ? 'Finish gap' : e.kind.startsWith('penalty') ? 'Penalty' : e.final_lap ? 'Final lap' : e.lap != null ? `Lap ${e.lap}` : 'Lap not recorded'} · {e.label} · {e.source}</p>)}
      <div style={{
      display: 'flex',
      gap: 8,
      marginBottom: 8,
      alignItems: 'center',
      flexWrap: 'wrap'
    }}>
        <div className="tabs" style={{
        margin: 0
      }}>
          <button className={`tab${mode === 'position' ? ' active' : ''}`} onClick={() => setMode('position')}>Position</button>
          <button className={`tab${mode === 'gap' ? ' active' : ''}`} onClick={() => setMode('gap')}>Gap to leader</button>
        </div>
        <span className="muted" style={{
        fontSize: 11
      }}>{data.lap_count} laps · click a name to toggle</span>
      </div>

      <div style={{
      width: '100%',
      height: 460
    }}>
        <ResponsiveContainer>
          <LineChart data={rows} margin={{
          top: 8,
          right: 16,
          bottom: 20,
          left: 0
        }}>
            <CartesianGrid strokeOpacity={0.08} />
            <XAxis dataKey="lap" tick={{
            fontSize: 11,
            fill: '#8a94a6'
          }} label={{
            value: 'Lap',
            position: 'insideBottom',
            offset: -8,
            fill: '#8a94a6',
            fontSize: 11
          }} />
            <YAxis reversed={mode === 'position'} domain={mode === 'position' ? [1, drivers.length] : ['auto', 'auto']} allowDecimals={false} tick={{
            fontSize: 11,
            fill: '#8a94a6'
          }} width={40} label={{
            value: mode === 'position' ? 'Position' : 'Gap (s)',
            angle: -90,
            position: 'insideLeft',
            fill: '#8a94a6',
            fontSize: 11
          }} />
            <Tooltip contentStyle={{
            background: '#11151f',
            border: '1px solid #2a3242',
            borderRadius: 8,
            fontSize: 11
          }} itemStyle={{
            padding: 0
          }} labelStyle={{
            color: '#fff',
            fontWeight: 700
          }} formatter={(v, name) => [mode === 'position' ? `P${v}` : `${Number(v).toFixed(1)}s`, name]} />
            {mode === 'position' && drivers.filter(d => !hidden[d.driver_id] && d.retirement?.lap != null && d.retirement.position).map(d => <ReferenceDot key={`dnf-${d.driver_id}`} x={d.retirement.lap} y={d.retirement.position} r={6} fill={d.team_color ?? '#ff817a'} stroke="#fff" label={{
            value: 'DNF · last-known position',
            position: d.retirement.position === 1 ? 'bottom' : 'top',
            fontSize: 11,
            fill: d.team_color ?? '#ff817a'
          }} />)}
            {drivers.map((d, i) => hidden[d.driver_id] ? null : <Line key={d.driver_id} type={mode === 'position' ? 'stepAfter' : 'linear'} dataKey={d.name} stroke={colorOf(i)} strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {}
      <div style={{
      display: 'flex',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 10
    }}>
        {drivers.map((d, i) => {
        const compounds = [...new Set(d.laps.map(l => l.compound))];
        const pits = d.laps.filter(l => l.pit).length;
        const off = hidden[d.driver_id];
        return <button key={d.driver_id} onClick={() => setHidden(h => ({
          ...h,
          [d.driver_id]: !h[d.driver_id]
        }))} style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          padding: '3px 8px',
          borderRadius: 20,
          cursor: 'pointer',
          background: 'transparent',
          border: `1px solid ${off ? '#333' : colorOf(i)}`,
          color: off ? '#666' : 'var(--text-0)',
          fontSize: 10.5
        }}>
              <span style={{
            width: 8,
            height: 8,
            borderRadius: 8,
            background: off ? '#444' : colorOf(i)
          }} />
              {d.name.split(' ').pop()}
              <span title="tyre compounds used" style={{
            opacity: 0.8
          }}>{compounds.map(c => COMPOUND_DOT[c] ?? '').join('')}</span>
              <span className="muted" style={{
            fontSize: 9
          }}>{pits}⛽</span>
            </button>;
      })}
      </div>
    </div>;
}
