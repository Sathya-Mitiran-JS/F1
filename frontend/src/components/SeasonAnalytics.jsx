import { useEffect, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, AreaChart, Area, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
const tooltip = {
  background: '#15213B',
  border: '1px solid #526482',
  borderRadius: 8
};
export default function SeasonAnalytics({
  year,
  through,
  stats = false
}) {
  const [data, setData] = useState(null),
    [view, setView] = useState(stats ? 'racecraft' : 'momentum');
  useEffect(() => {
    if (!year) return;
    setData(null);
    fetch(`/api/experience/season/${year}${through ? `?through=${through}` : ''}`).then(r => r.json()).then(setData).catch(() => {});
  }, [year, through]);
  if (!data?.drivers?.length) return null;
  const leaders = data.drivers.slice(0, 6),
    form = [...data.drivers].sort((a, b) => b.form - a.form).slice(0, 10),
    gain = [...data.drivers].sort((a, b) => b.gains - a.gains).slice(0, 10);
  const selected = view === 'form' ? form : gain;
  return <section className="season-analytics card"><div className="entry-toolbar"><div><div className="experience-kicker">CHAMPIONSHIP PULSE · {year}</div><h2>{stats ? 'Beyond the points table' : 'Follow the fight'}</h2><p>{data.rounds.length} completed rounds{through ? ` · through R${through}` : ''}</p></div><div className="telemetry-modes">{[['momentum', 'Title trajectory'], ['form', 'Last five races'], ['racecraft', 'Places gained'], ['matrix', 'Finish fingerprint']].map(([id, label]) => <button key={id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>{label}</button>)}</div></div>
 {view === 'momentum' ? <div className="chart-surface"><ResponsiveContainer width="100%" height={300}><AreaChart data={data.points} margin={{
          top: 10,
          right: 16,
          left: 0,
          bottom: 0
        }}><defs>{leaders.map((d, i) => <linearGradient id={`pulse-${year}-${stats}-${d.id}`} key={d.id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={d.team_color} stopOpacity={i === 0 ? .25 : .06} /><stop offset="100%" stopColor={d.team_color} stopOpacity={0} /></linearGradient>)}</defs><CartesianGrid vertical={false} stroke="#ffffff12" /><XAxis dataKey="round" tick={{
            fill: '#9DACC7'
          }} tickFormatter={r => `R${r}`} /><YAxis tick={{
            fill: '#9DACC7'
          }} /><Tooltip contentStyle={tooltip} labelFormatter={r => `After round ${r}`} />{leaders.map((d, i) => <Area key={d.id} type="monotone" dataKey={d.name} stroke={d.team_color} strokeDasharray={i % 2 ? '5 2' : ''} strokeWidth={i === 0 ? 3 : 2} fill={`url(#pulse-${year}-${stats}-${d.id})`} isAnimationActive={false} />)}</AreaChart></ResponsiveContainer><div className="driver-chips">{leaders.map(d => <span key={d.id} style={{
          color: d.team_color
        }}>● {d.name} · {d.points}</span>)}</div></div> : view === 'matrix' ? <div className="table-wrap"><table className="finish-matrix"><thead><tr><th>Driver</th>{data.rounds.map(r => <th key={r.id} title={r.race_name}>R{r.round_number}</th>)}</tr></thead><tbody>{data.drivers.map(d => <tr key={d.id}><th style={{
              borderLeft: `4px solid ${d.team_color}`
            }}>{d.name}</th>{d.results.map((p, i) => <td key={i} title={`${d.name}: ${p == null ? 'did not enter' : p === 'DNF' ? 'retired' : `P${p}`}`} style={{
              background: p === 1 ? d.team_color : p > 0 && p <= 3 ? `${d.team_color}77` : p > 0 && p <= 10 ? `${d.team_color}33` : '#18263D',
              color: p === 1 ? '#071020' : '#E5EDFF'
            }}>{p ?? '—'}</td>)}</tr>)}</tbody></table></div> : <div className="chart-surface"><ResponsiveContainer width="100%" height={340}><BarChart data={selected} layout="vertical" margin={{
          left: 15,
          right: 30,
          top: 5,
          bottom: 5
        }}><CartesianGrid horizontal={false} stroke="#ffffff12" /><XAxis type="number" tick={{
            fill: '#9DACC7'
          }} /><YAxis type="category" dataKey="name" width={145} tick={{
            fill: '#C8D5EB',
            fontSize: 12
          }} /><Tooltip contentStyle={tooltip} /><Bar dataKey={view === 'form' ? 'form' : 'gains'} name={view === 'form' ? 'Points in last five GPs' : 'Net places gained'} radius={[0, 5, 5, 0]}>{selected.map(d => <Cell key={d.id} fill={d.team_color} />)}</Bar></BarChart></ResponsiveContainer><p className="chart-caption">{view === 'form' ? 'Grand Prix points in each driver’s last five appearances. Sprint points remain in championship totals.' : 'Starting grid minus classified finishing position. Retirements are excluded; this is net position gain, not a count of on-track overtakes.'}</p></div>}
 {stats && <div className="table-wrap"><table className="grid-table"><thead><tr><th>Driver</th><th>Avg grid</th><th>Avg finish</th><th>Points finishes</th><th>Pole → win</th><th>5+ place comebacks</th><th>Last 5 GP points</th></tr></thead><tbody>{data.drivers.map(d => <tr key={d.id}><td style={{
              borderLeft: `3px solid ${d.team_color}`
            }}>{d.name}</td><td>{d.avg_grid?.toFixed(1) ?? '—'}</td><td>{d.avg_finish?.toFixed(1) ?? '—'}</td><td>{d.points_rate.toFixed(0)}%</td><td>{d.pole_conversion == null ? '—' : `${d.pole_conversion.toFixed(0)}%`}</td><td>{d.comebacks}</td><td>{d.form}</td></tr>)}</tbody></table></div>}
 </section>;
}
