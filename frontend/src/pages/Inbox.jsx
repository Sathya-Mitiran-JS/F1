import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getThreads, getThread, markThreadRead, recruitDriver, dropDriver, respondToDrop, replyThread, getTeams, getDrivers, chooseMcq } from '../lib/api.js';
const TIER_LABEL = {
  high: '🔥 High leverage',
  mid: '⚖️ Moderate leverage',
  low: '🪫 Low leverage'
};
const KIND = {
  recruitment: {
    icon: '🤝',
    label: 'Recruitment'
  },
  contract: {
    icon: '📄',
    label: 'Contract'
  },
  drop_notice: {
    icon: '💔',
    label: 'Drop Notice'
  },
  buyout_approach: {
    icon: '💰',
    label: 'Buy-out Approach'
  },
  seat_defense: {
    icon: '🛡️',
    label: 'Seat Defence'
  }
};
function Message({
  m
}) {
  if (m.format === 'letter') {
    return <div className="card" style={{
      borderColor: 'var(--yellow)',
      margin: '8px 0',
      whiteSpace: 'pre-wrap',
      fontSize: 12.5,
      lineHeight: 1.5
    }}>
        <div className="muted" style={{
        fontSize: 10,
        letterSpacing: 1,
        marginBottom: 6
      }}>📄 OFFICIAL LETTER {m.generated_by_ai ? '· AI' : ''}</div>
        {m.content}
      </div>;
  }
  const fromTeam = m.sender_type === 'team';
  return <div style={{
    display: 'flex',
    justifyContent: fromTeam ? 'flex-start' : 'flex-end',
    margin: '6px 0'
  }}>
      <div style={{
      maxWidth: '78%',
      padding: '8px 12px',
      borderRadius: 12,
      fontSize: 12.5,
      lineHeight: 1.45,
      background: fromTeam ? 'var(--surface-2, #1c2230)' : 'var(--red)',
      color: fromTeam ? 'var(--text-0)' : '#fff',
      border: fromTeam ? '1px solid var(--border, #2a3242)' : 'none'
    }}>
        <div style={{
        fontSize: 9,
        opacity: 0.7,
        marginBottom: 2
      }}>{fromTeam ? '🏳️ Team' : '🏎️ Driver'}{m.generated_by_ai ? ' · AI' : ''}</div>
        {m.content}
      </div>
    </div>;
}
export default function Inbox() {
  const [threads, setThreads] = useState([]);
  const [active, setActive] = useState(null);
  const [teams, setTeams] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [sel, setSel] = useState({
    team: '',
    driver: ''
  });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const reloadThreads = () => getThreads().then(r => setThreads(r.threads)).catch(() => {});
  useEffect(() => {
    reloadThreads();
    getTeams().then(setTeams).catch(() => {});
    getDrivers().then(setDrivers).catch(() => {});
  }, []);
  const open = async id => {
    const t = await getThread(id);
    setActive(t);
    markThreadRead(id).then(reloadThreads).catch(() => {});
  };
  const doAction = async (fn, label) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      setMsg('✅ ' + (r.message || `${label} done`));
      reloadThreads();
      if (r.thread_id) open(r.thread_id);else if (active) open(active.id);
    } catch (e) {
      setMsg('⚠ ' + e.message);
    } finally {
      setBusy(false);
    }
  };
  return <div>
      <h1 className="page-title">Driver Inbox</h1>
      <p className="muted" style={{
      marginTop: -6,
      marginBottom: 12
    }}>
        Private paddock conversations — recruitment DMs, formal offer letters, and drop notices. Start a talk, or open a
        drop thread to see how the driver responds.
      </p>

      {}
      <div className="card" style={{
      marginBottom: 12
    }}>
        <h2 className="section-title">Start a conversation</h2>
        <div style={{
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap',
        alignItems: 'center'
      }}>
          <select value={sel.team} onChange={e => setSel(s => ({
          ...s,
          team: e.target.value
        }))}>
            <option value="">Team…</option>
            {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select value={sel.driver} onChange={e => setSel(s => ({
          ...s,
          driver: e.target.value
        }))}>
            <option value="">Driver…</option>
            {drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <button className="nego-btn" disabled={busy || !sel.team || !sel.driver} onClick={() => doAction(() => recruitDriver(Number(sel.team), Number(sel.driver)), 'Recruitment opened')}>🤝 Recruit</button>
          <button className="nego-btn" style={{
          borderColor: 'var(--red)',
          color: 'var(--red)'
        }} disabled={busy || !sel.team || !sel.driver} onClick={() => doAction(() => dropDriver(Number(sel.team), Number(sel.driver)), 'Driver dropped')}>💔 Drop driver</button>
        </div>
        {msg && <div style={{
        marginTop: 8,
        fontSize: 12.5,
        color: msg.startsWith('⚠') ? 'var(--red)' : 'var(--green)'
      }}>{msg}</div>}
      </div>

      <div className="paddock-two" style={{
      alignItems: 'start'
    }}>
        {}
        <div className="card">
          <h2 className="section-title">Threads</h2>
          {!threads.length && <p className="muted">No conversations yet. Start one above.</p>}
          {threads.map(t => {
          const k = KIND[t.kind] ?? {
            icon: '💬',
            label: t.kind
          };
          return <div key={t.id} onClick={() => open(t.id)} className="form-row" style={{
            cursor: 'pointer',
            background: active?.id === t.id ? 'var(--surface-2,#1c2230)' : 'transparent',
            borderRadius: 8,
            padding: '8px 6px'
          }}>
                <div style={{
              minWidth: 0
            }}>
                  <b style={{
                fontSize: 13
              }}>{k.icon} {t.driver_name} <span className="muted" style={{
                  fontWeight: 400
                }}>· {t.team_name}</span></b>
                  <div className="muted" style={{
                fontSize: 10.5,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: 220
              }}>{t.last_message}</div>
                </div>
                <div style={{
              textAlign: 'right'
            }}>
                  <span className={`badge ${t.status === 'open' ? 'badge--live' : 'badge--locked'}`} style={{
                fontSize: 9
              }}>{t.status}</span>
                  {t.unread > 0 && <div style={{
                marginTop: 3
              }}><span className="badge badge--sprint" style={{
                  fontSize: 9
                }}>{t.unread} new</span></div>}
                </div>
              </div>;
        })}
        </div>

        {}
        <div className="card">
          {!active && <p className="muted">Select a thread to read it.</p>}
          {active && <>
              <h2 className="section-title">
                {(KIND[active.kind] ?? {}).icon} {active.driver_name} ↔ {active.team_name}
                <span className="muted" style={{
              fontWeight: 400,
              fontSize: 12
            }}> · {(KIND[active.kind] ?? {}).label} · {active.status}{active.resolution ? ` (${active.resolution})` : ''}</span>
              </h2>
              <div style={{
            maxHeight: 420,
            overflowY: 'auto',
            padding: '0 4px'
          }}>
                {active.messages.map(m => <Message key={m.id} m={m} />)}
              </div>

              {}
              {active.status === 'open' && (() => {
            let opts = [];
            try {
              opts = JSON.parse(active.mcq_json || '[]');
            } catch {}
            if (!opts.length) return null;
            return <div style={{
              marginTop: 10,
              borderTop: '1px solid var(--border,#2a3242)',
              paddingTop: 10
            }}>
                    <div className="muted" style={{
                fontSize: 11,
                marginBottom: 6
              }}>
                      Choose a response {active.leverage_tier ? <span style={{
                  color: 'var(--yellow)'
                }}>· {TIER_LABEL[active.leverage_tier] ?? active.leverage_tier}</span> : ''}
                    </div>
                    <div style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap'
              }}>
                      {opts.map(o => <button key={o.id} className="nego-btn" disabled={busy} style={o.terminal === 'signed' ? {
                  borderColor: 'var(--green)',
                  color: 'var(--green)'
                } : o.terminal === 'rejected' ? {
                  borderColor: 'var(--red)',
                  color: 'var(--red)'
                } : {}} onClick={() => doAction(() => chooseMcq(active.id, o.id), o.label)}>{o.label}</button>)}
                    </div>
                  </div>;
          })()}
              {active.driver_id && <div style={{
            marginTop: 10
          }}><Link className="link" to={`/driver/${active.driver_id}`}>View {active.driver_name}'s profile →</Link></div>}
            </>}
        </div>
      </div>
    </div>;
}
