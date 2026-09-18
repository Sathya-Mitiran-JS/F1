import { useEffect, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine, ReferenceDot } from 'recharts';
const fmt = v => v == null ? '—' : `${Math.floor(v / 60)}:${(v % 60).toFixed(3).padStart(6, '0')}`;
export default function RaceTelemetry({
  raceId
}) {
  const [data, setData] = useState(null),
    [mode, setMode] = useState('position'),
    [selected, setSelected] = useState([]),
    [focus, setFocus] = useState(null),
    [lap, setLap] = useState(1);
  useEffect(() => {
    setData(null);
    fetch(`/api/experience/telemetry/${raceId}`).then(r => r.json()).then(d => {
      setData(d);
      setSelected(d.drivers?.slice(0, 5).map(x => x.driver_id) ?? []);
      setFocus(d.drivers?.[0]?.driver_id);
      setLap(d.lap_count || 1);
    }).catch(() => setData({
      available: false
    }));
  }, [raceId]);
  if (!data?.available) return null;
  const driver = data.drivers.find(d => d.driver_id === Number(focus)) ?? data.drivers[0];
  const sample = driver.laps.find(x => x.lap === lap),
    retirement = driver.retirement;
  const retiredNow = driver.dnf && retirement?.lap != null && lap >= retirement.lap;
  const retirementText = retirement?.lap != null ? `DNF on ${retirement.final_lap ? 'the final lap' : 'lap ' + retirement.lap}${retirement.position ? ' · reached P' + retirement.position : ''}${retirement.cause ? ' · ' + retirement.cause : ''}` : 'DNF · retirement lap not recorded';
  const rows = Array.from({
    length: data.lap_count + 1
  }, (_, l) => ({
    lap: l,
    ...Object.fromEntries(data.drivers.map(d => {
      const sample = d.laps.find(x => x.lap === l);
      return [d.name, sample ? mode === 'pace' ? sample.lap_time : mode === 'gap' ? sample.gap : sample.position : null];
    }))
  }));
  return <section className="telemetry-lab card"><div className="entry-toolbar"><div><div className="experience-kicker">RACE RECONSTRUCTION</div><h2>The shape of the race</h2><p>{data.track} · {data.lap_count} laps · {data.lap_count_source}</p></div><span className="estimate-badge">Estimated telemetry</span></div><p className="telemetry-note">{data.explanation}</p>{data.flags.map(f => <p className="entry-status" key={f}>{f}</p>)}

 {(data.events ?? []).map(e => <div className="entry-status" key={e.id ?? `${e.lap}-${e.ahead}`}><strong>{e.kind === 'finish_gap' ? 'Finish gap' : e.kind.startsWith('penalty') ? 'Penalty' : e.final_lap ? 'Final lap' : e.lap != null ? `Lap ${e.lap}` : 'Lap not recorded'} · {e.label}</strong><p>{e.text}</p><small>{e.source}. {e.kind === 'finish_gap' ? 'Recorded gap at the flag, before penalties. Intermediate gaps and individual lap times remain estimates.' : e.kind === 'position_change' ? 'Positions before and after the incident are anchored; within-lap timing remains unknown.' : e.kind === 'penalty_notice' ? 'The on-track finish was not supplied, so no demotion has been invented.' : e.kind === 'penalty' ? 'The line ends at the on-track position; the official result includes the penalty.' : e.kind === 'retirement' ? 'No completed-lap time is assigned to the retirement lap. The approach to the last-known position is estimated.' : 'Other lap detail remains estimated.'}</small> <button className="btn btn--ghost" onClick={() => {
        setLap(e.lap ?? data.lap_count);
        setFocus(e.driver_id ?? e.ahead);
        setSelected([e.driver_id ?? e.ahead, e.behind, ...(e.kind === 'finish_gap' ? data.drivers.filter(d => d.on_track_finish === (e.direction === 'ahead of' ? e.reference_position : 1)).map(d => d.driver_id) : [])].filter(x => x != null));
        setMode(e.kind === 'finish_gap' ? 'gap' : 'position');
      }}>Inspect {e.kind === 'finish_gap' || e.kind.startsWith('penalty') ? 'finish' : e.kind === 'retirement' ? 'retirement' : e.kind === 'position_change' ? 'incident' : 'winning lap'}</button></div>)}
 
 <div className="telemetry-modes">{[['position', 'Position trace'], ['pace', 'Lap-time trace'], ['gap', 'Gap to leader']].map(([key, label]) => <button key={key} className={mode === key ? 'active' : ''} onClick={() => setMode(key)}>{label}</button>)}<button onClick={() => setSelected(data.drivers.map(d => d.driver_id))}>All drivers</button><button onClick={() => setSelected([Number(focus)])}>Focus driver</button></div>
 <div className="chart-surface"><ResponsiveContainer width="100%" height={340}><LineChart data={rows} margin={{
          top: 15,
          right: 20,
          left: 0,
          bottom: 8
        }}><CartesianGrid stroke="#ffffff12" vertical={false} /><XAxis type="number" domain={[0, data.lap_count]} tickCount={9} minTickGap={25} dataKey="lap" tick={{
            fill: '#9DACC7',
            fontSize: 12
          }} /><YAxis reversed={mode === 'position'} domain={mode === 'position' ? [1, data.drivers.length] : ['auto', 'auto']} width={65} tick={{
            fill: '#9DACC7',
            fontSize: 12
          }} tickFormatter={v => mode === 'pace' ? fmt(v) : mode === 'position' ? `P${v}` : `${v}s`} /><Tooltip contentStyle={{
            background: '#15213B',
            border: '1px solid #526482',
            borderRadius: 8
          }} formatter={(v, name) => [mode === 'pace' ? fmt(v) : mode === 'position' ? `P${v}` : `${v}s`, name]} labelFormatter={v => v === 0 ? 'Starting grid' : `Lap ${v}`} />{data.safety_cars.map(l => <ReferenceLine key={l} x={l} stroke="#FFD14E" strokeDasharray="5 5" label={{
            value: 'SC',
            fill: '#FFD14E'
          }} />)}<ReferenceLine x={lap} stroke="#ffffff55" />{mode === 'position' && data.drivers.filter(d => selected.includes(d.driver_id) && d.retirement?.lap != null && d.retirement?.position).map(d => <ReferenceDot key={`dnf-${d.driver_id}`} x={d.retirement.lap} y={d.retirement.position} r={6} fill={d.team_color} stroke="#fff" label={{
            value: `DNF · last known P${d.retirement.position}`,
            position: d.retirement.position === 1 ? 'bottom' : 'top',
            fill: d.team_color,
            fontSize: 11
          }} />)} {data.drivers.filter(d => selected.includes(d.driver_id)).map(d => <Line key={d.driver_id} type={mode === 'position' ? 'stepAfter' : 'linear'} dataKey={d.name} stroke={d.team_color} strokeWidth={d.driver_id === Number(focus) ? 3 : 1.7} strokeDasharray={d.driver_id % 2 ? '' : '6 2'} dot={false} connectNulls={false} isAnimationActive={false} />)}</LineChart></ResponsiveContainer></div>
 <div className="driver-chips">{data.drivers.map(d => <button aria-pressed={selected.includes(d.driver_id)} key={d.driver_id} style={{
        '--team-color': d.team_color
      }} onClick={() => setSelected(s => s.includes(d.driver_id) ? s.filter(id => id !== d.driver_id) : [...s, d.driver_id])}>{d.name.split(' ').pop()}</button>)}</div>
 <div className="telemetry-focus"><div><label>Compare a driver<select aria-label="Telemetry driver" value={focus ?? ''} onChange={e => {
            setFocus(Number(e.target.value));
            setSelected(s => [...new Set([...s, Number(e.target.value)])]);
          }}>{data.drivers.map(d => <option key={d.driver_id} value={d.driver_id}>{d.name}</option>)}</select></label><div className="pace-comparison"><div><span>Qualifying</span><strong>{fmt(driver.qualifying_time)}</strong><small>{driver.qualifying_source}</small></div><div><span>Race best</span><strong>{fmt(driver.race_best)}</strong><small>{driver.race_source}</small></div><div><span>Difference</span><strong>{driver.race_best - driver.qualifying_time >= 0 ? '+' : ''}{(driver.race_best - driver.qualifying_time).toFixed(3)}s</strong><small>race minus qualifying</small></div></div><div className="sector-ribbon">{driver.sectors.map(s => <div key={s.sector} className={s.fastest ? 'purple' : ''}><span>S{s.sector}</span><b>{s.seconds.toFixed(3)}s</b><small>{s.fastest ? 'Fastest sector marked' : 'Estimated split'}</small></div>)}</div></div><div className="lap-inspector"><label>Inspect lap {lap}<input aria-label="Inspect lap" type="range" min="0" max={data.lap_count} value={lap} onChange={e => setLap(Number(e.target.value))} /></label><strong>{driver.name}</strong><p>{retiredNow ? retirementText : sample?.position == null && driver.penalty_notice && lap === data.lap_count ? `On-track finish unknown · classified P${driver.finish}` : sample ? `P${sample.position} · ${fmt(sample.lap_time)}` : driver.dnf ? retirementText : 'No lap recorded'}</p>{retiredNow && <small>Retirement event · incomplete lap · {retirement.source}</small>}{sample && <><small>{sample.position_source}</small><p>Gap to leader: {sample.gap}s <small>· {sample.gap_source ?? 'estimated'}</small></p></>}<p>Grid P{driver.grid} → {driver.dnf ? 'DNF' : driver.penalty_notice ? `classified P${driver.finish} · on-track finish unknown` : `on-track P${driver.on_track_finish ?? driver.finish}`}</p>{driver.penalty && <p><strong>Official classification: P{driver.finish}</strong><br />{driver.penalty.seconds ? `${driver.penalty.seconds}s penalty` : 'Time penalty'} · P{driver.penalty.on_track_finish} across the line</p>}</div></div></section>;
}
