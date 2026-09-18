import { useEffect, useState } from 'react';
import LapChart from './LapChart.jsx';
import { getRaceForum, genRaceForum, getRacePress, genRacePress, applyFia, getFiaFull, getRaceWeekend, getRaceLaps, getRacePitwall, getHighlightReel } from '../lib/api.js';
const COMPOUND = {
  soft: '🔴',
  medium: '🟡',
  hard: '⚪',
  inter: '🟢',
  wet: '🔵'
};
function ScrubMode({
  raceId
}) {
  const [data, setData] = useState(null);
  const [weather, setWeather] = useState(null);
  const [lap, setLap] = useState(1);
  useEffect(() => {
    getRaceLaps(raceId).then(d => {
      setData(d);
      setLap(1);
    }).catch(() => setData({
      available: false
    }));
    getRaceWeekend(raceId).then(w => setWeather(w?.weather)).catch(() => {});
  }, [raceId]);
  if (!data) return <p className="muted">Loading…</p>;
  if (!data.available) return <p className="muted">No lap telemetry for this race.</p>;
  const order = data.drivers.map(d => ({
    name: d.name,
    ...(d.laps.find(l => l.lap === lap) || {})
  })).filter(o => o.position != null).sort((a, b) => a.position - b.position);
  const wet = weather === 'wet',
    mixed = weather === 'mixed';
  const intensity = wet ? 0.9 : mixed ? 0.5 * (0.6 + 0.4 * Math.sin(lap / 4)) : 0;
  return <div>{data.estimated && <p className="telemetry-note">Estimated reconstruction · positions, gaps and pit stops between the saved start and finish are illustrative.</p>}
      {}
      <div style={{
      marginBottom: 10
    }}>
        <div className="muted" style={{
        fontSize: 11
      }}>Weather radar · {wet ? 'WET' : mixed ? 'MIXED' : 'DRY'}</div>
        <div style={{
        height: 12,
        borderRadius: 6,
        background: `linear-gradient(90deg, rgba(0,144,255,${intensity}) 0%, rgba(0,144,255,${intensity * 0.4}) 100%)`,
        border: '1px solid var(--border,#2a3242)'
      }} />
      </div>
      <input type="range" min={1} max={data.lap_count} value={lap} onChange={e => setLap(Number(e.target.value))} style={{
      width: '100%',
      accentColor: 'var(--red)'
    }} />
      <div className="muted" style={{
      fontSize: 11,
      textAlign: 'center',
      marginBottom: 8
    }}>Lap {lap} / {data.lap_count}</div>
      <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
      gap: 4
    }}>
        {order.map(o => <div key={o.name} className="form-row" style={{
        padding: '3px 6px'
      }}>
            <span><b style={{
            minWidth: 20,
            display: 'inline-block'
          }}>P{o.position}</b> {o.name.split(' ').pop()}</span>
            <span className="muted" style={{
          fontSize: 10
        }}>{COMPOUND[o.compound] ?? ''}{o.pit ? ' 🛠️' : ''} +{o.gap?.toFixed?.(1) ?? 0}s</span>
          </div>)}
      </div>
    </div>;
}
export default function RaceBroadcast({
  raceId,
  results = []
}) {
  const [tab, setTab] = useState('laps');
  const [forum, setForum] = useState(null);
  const [press, setPress] = useState(null);
  const [fia, setFia] = useState(null);
  const [pitwall, setPitwall] = useState(null);
  const [reel, setReel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [pressDriver, setPressDriver] = useState('');
  const loadForum = () => getRaceForum(raceId).then(r => setForum(r.threads)).catch(() => setForum([]));
  const loadPress = () => getRacePress(raceId).then(r => setPress(r.conferences)).catch(() => setPress([]));
  useEffect(() => {
    if (tab === 'forum' && !forum) loadForum();
    if (tab === 'press' && !press) loadPress();
    if (tab === 'pitwall' && !pitwall) getRacePitwall(raceId).then(setPitwall).catch(() => setPitwall({
      drivers: [],
      strategy_calls: []
    }));
    if (tab === 'reel' && !reel) getHighlightReel(raceId).then(r => setReel(r.reel)).catch(() => setReel([]));
  }, [tab]);
  const run = async (fn, after) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      after && after(r);
    } catch (e) {
      setMsg('⚠ ' + e.message);
    } finally {
      setBusy(false);
    }
  };
  const candidates = results.filter(r => !r.session_type || r.session_type === 'race').slice(0, 8).map(r => ({
    id: r.driver_id,
    name: r.driver_name ?? r.driver
  }));
  const TABS = [['laps', '📈 Lap Chart'], ['scrub', '🎞️ Scrub'], ['pitwall', '🧑‍🔧 Pit Wall'], ['reel', '⭐ Highlights'], ['forum', '💬 Fan Forum'], ['press', '🎙️ Press'], ['fia', '⚖️ Stewards']];
  return <section className="card" style={{
    marginTop: 16
  }}>
      <h2 className="section-title" style={{
      marginBottom: 6
    }}>Broadcast & Paddock</h2>
      <div className="tabs">
        {TABS.map(([t, l]) => <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{l}</button>)}
      </div>
      {msg && <div style={{
      fontSize: 12,
      color: 'var(--red)',
      marginBottom: 8
    }}>{msg}</div>}

      {tab === 'laps' && <LapChart raceId={raceId} />}

      {tab === 'scrub' && <ScrubMode raceId={raceId} />}

      {tab === 'pitwall' && pitwall && <div>
          {pitwall.strategy_calls?.length > 0 && <div style={{
        marginBottom: 10
      }}>
              <div className="muted" style={{
          fontSize: 11,
          marginBottom: 4
        }}>Strategy calls</div>
              {pitwall.strategy_calls.map((s, i) => <div key={i} style={{
          fontSize: 12,
          padding: '2px 0'
        }}>• {s}</div>)}
            </div>}
          <div className="muted" style={{
        fontSize: 11,
        marginBottom: 4
      }}>Pit-stop log + hindsight verdict</div>
          {pitwall.drivers?.map((d, i) => <div key={i} className="form-row" style={{
        padding: '3px 0'
      }}>
              <span>{d.finish ? `P${d.finish}` : 'DNF'} <b>{d.name}</b></span>
              <span className="muted" style={{
          fontSize: 11
        }}>{d.stops} stop{d.stops !== 1 ? 's' : ''} · <span style={{
            color: d.verdict.includes('paid') ? 'var(--green)' : d.verdict.includes('backfired') ? 'var(--red)' : 'inherit'
          }}>{d.verdict}</span></span>
            </div>)}
        </div>}

      {tab === 'reel' && reel && <div>
          {!reel.length && <p className="muted">No highlights logged for this race.</p>}
          {reel.map((h, i) => <div key={i} style={{
        padding: '6px 0',
        borderBottom: '1px solid var(--border,#222)'
      }}>
              <span className="badge badge--sprint" style={{
          fontSize: 9,
          marginRight: 6
        }}>{'★'.repeat(Math.min(5, h.importance || 1))}</span>
              <span style={{
          fontSize: 12.5
        }}>{h.description || h.headline || h.significance || 'Highlight'}</span>
            </div>)}
        </div>}

      {tab === 'forum' && <div>
          <button className="nego-btn" disabled={busy} onClick={() => run(() => genRaceForum(raceId), loadForum)} style={{
        marginBottom: 10
      }}>
            {busy ? '…' : forum && forum.length ? '↺ Regenerate threads' : '✦ Generate fan reactions'}
          </button>
          {forum && !forum.length && <p className="muted">No forum threads yet — generate them.</p>}
          {forum && forum.map(t => <div key={t.id} className="card" style={{
        marginBottom: 8
      }}>
              <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 8
        }}>
                <b style={{
            fontSize: 13
          }}>{t.title}</b>
                <span className="badge" style={{
            fontSize: 9,
            color: t.sentiment >= 0 ? 'var(--green)' : 'var(--red)'
          }}>
                  {t.sentiment >= 0 ? '▲' : '▼'} {t.sentiment}
                </span>
              </div>
              <p className="muted" style={{
          fontSize: 12,
          lineHeight: 1.5,
          margin: '6px 0 0'
        }}>{t.body}</p>
            </div>)}
        </div>}

      {tab === 'press' && <div>
          <div style={{
        display: 'flex',
        gap: 8,
        marginBottom: 10,
        alignItems: 'center',
        flexWrap: 'wrap'
      }}>
            <select value={pressDriver} onChange={e => setPressDriver(e.target.value)}>
              <option value="">Driver to interview…</option>
              {candidates.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className="nego-btn" disabled={busy || !pressDriver} onClick={() => run(() => genRacePress(raceId, Number(pressDriver)), loadPress)}>
              🎙️ Hold press conference
            </button>
          </div>
          {press && !press.length && <p className="muted">No press conferences yet.</p>}
          {press && press.map(pc => <div key={pc.id} className="card" style={{
        marginBottom: 8
      }}>
              <b style={{
          fontSize: 13
        }}>{pc.driver} {pc.generated_by_ai ? '' : <span className="muted" style={{
            fontSize: 10
          }}>· scripted</span>}</b>
              {pc.qa.map((qa, i) => <div key={i} style={{
          marginTop: 8
        }}>
                  <div style={{
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--text-1)'
          }}>Q: {qa.q}</div>
                  <div style={{
            fontSize: 12.5,
            lineHeight: 1.5
          }}>{qa.a}</div>
                </div>)}
            </div>)}
        </div>}

      {tab === 'fia' && <div>
          <p className="muted" style={{
        fontSize: 12
      }}>
            Run the stewards on this race. Rulings apply to the classification (time penalties, disqualifications) on an
            unlocked result, logged before→after.
          </p>
          <button className="nego-btn" disabled={busy} style={{
        borderColor: 'var(--yellow)',
        color: 'var(--yellow)'
      }} onClick={() => run(() => applyFia(raceId), r => {
        setMsg(null);
        getFiaFull().then(f => setFia({
          applied: r,
          ...f
        }));
      })}>
            ⚖️ Apply stewards' rulings
          </button>
          {fia && <div style={{
        marginTop: 10
      }}>
              <div className="muted" style={{
          fontSize: 11
        }}>Panel: <b>{fia.panel?.mood ?? '—'}</b> · applied {fia.applied?.bulletins ?? 0} bulletin(s){fia.applied?.locked ? ' (locked — no mutation)' : ''}</div>
              {(fia.mutations ?? []).filter(m => m.race_weekend_id === Number(raceId)).map(m => <div key={m.id} style={{
          fontSize: 11.5,
          marginTop: 4
        }}>
                  <b>{m.driver}</b> {m.field}: {String(m.before_val)} → {String(m.after_val)}
                </div>)}
            </div>}
        </div>}
    </section>;
}
