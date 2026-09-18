import { useEffect, useState } from 'react';
import { getThreads, getThread, markThreadRead, chooseMcq, driverReachOut, getTeams } from '../lib/api.js';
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
  },
  retention: {
    icon: '🔒',
    label: 'Retention (current team)'
  }
};
const TIER_LABEL = {
  high: '🔥 High leverage',
  mid: '⚖️ Moderate leverage',
  low: '🪫 Low leverage'
};
function Bubble({
  m
}) {
  if (m.format === 'letter') return <div className="card" style={{
    borderColor: 'var(--yellow)',
    margin: '6px 0',
    whiteSpace: 'pre-wrap',
    fontSize: 12,
    lineHeight: 1.5
  }}>
      <div className="muted" style={{
      fontSize: 9,
      letterSpacing: 1,
      marginBottom: 4
    }}>📄 OFFICIAL LETTER</div>{m.content}
    </div>;
  const team = m.sender_type === 'team';
  return <div style={{
    display: 'flex',
    justifyContent: team ? 'flex-start' : 'flex-end',
    margin: '5px 0'
  }}>
      <div style={{
      maxWidth: '80%',
      padding: '7px 11px',
      borderRadius: 11,
      fontSize: 12,
      lineHeight: 1.4,
      background: team ? 'var(--surface-2,#1c2230)' : 'var(--red)',
      color: team ? 'var(--text-0)' : '#fff',
      border: team ? '1px solid var(--border,#2a3242)' : 'none'
    }}>
        <div style={{
        fontSize: 9,
        opacity: 0.7,
        marginBottom: 2
      }}>{team ? '🏳️ Team' : '🏎️ Driver'}</div>{m.content}
      </div>
    </div>;
}
export default function DriverInbox({
  driverId,
  driverName
}) {
  const [open, setOpen] = useState(false);
  const [threads, setThreads] = useState([]);
  const [active, setActive] = useState(null);
  const [teams, setTeams] = useState([]);
  const [reachTeam, setReachTeam] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const reload = () => getThreads({
    driver_id: driverId
  }).then(r => setThreads(r.threads)).catch(() => {});
  useEffect(() => {
    reload();
    getTeams().then(setTeams).catch(() => {});
    setActive(null);
  }, [driverId]);
  const unread = threads.reduce((s, t) => s + (t.unread || 0), 0);
  const openThread = async id => {
    const t = await getThread(id);
    setActive(t);
    markThreadRead(id).then(reload).catch(() => {});
  };
  const act = async fn => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      setMsg('✅ ' + (r.message || 'Done'));
      reload();
      if (r.thread_id) openThread(r.thread_id);else if (active) openThread(active.id);
    } catch (e) {
      setMsg('⚠ ' + e.message);
    } finally {
      setBusy(false);
    }
  };
  const curTeamId = null;
  return <section className="card" style={{
    marginTop: 16
  }}>
      <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      cursor: 'pointer'
    }} onClick={() => setOpen(o => !o)}>
        <h2 className="section-title" style={{
        margin: 0
      }}>
          📨 Inbox {unread > 0 && <span className="badge badge--sprint" style={{
          fontSize: 10,
          marginLeft: 6
        }}>{unread} new</span>}
          <span className="muted" style={{
          fontWeight: 400,
          fontSize: 12,
          marginLeft: 6
        }}>· {threads.length} conversation{threads.length !== 1 ? 's' : ''}</span>
        </h2>
        <span style={{
        fontSize: 14
      }}>{open ? '▾' : '▸'}</span>
      </div>

      {open && <div style={{
      marginTop: 10
    }}>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 8
      }}>
            Teams reach out automatically when they see a fit — driven by real contracts and form, not a picker.
          </p>
          {}
          <div style={{
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap',
        alignItems: 'center',
        marginBottom: 10
      }}>
            <select value={reachTeam} onChange={e => setReachTeam(e.target.value)} style={{
          fontSize: 12
        }}>
              <option value="">{driverName?.split(' ')[0] || 'Driver'} reaches out to…</option>
              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <button className="nego-btn" disabled={busy || !reachTeam} onClick={() => act(() => driverReachOut(driverId, Number(reachTeam)))}>📣 Signal interest</button>
          </div>
          {msg && <div style={{
        fontSize: 12,
        color: msg.startsWith('⚠') ? 'var(--red)' : 'var(--green)',
        marginBottom: 8
      }}>{msg}</div>}

          <div className="paddock-two" style={{
        alignItems: 'start'
      }}>
            {}
            <div>
              {!threads.length && <p className="muted" style={{
            fontSize: 12
          }}>No conversations. Open talks above to start one.</p>}
              {threads.map(t => {
            const k = KIND[t.kind] ?? {
              icon: '💬',
              label: t.kind
            };
            return <div key={t.id} onClick={() => openThread(t.id)} className="form-row" style={{
              cursor: 'pointer',
              background: active?.id === t.id ? 'var(--surface-2,#1c2230)' : 'transparent',
              borderRadius: 6,
              padding: '6px'
            }}>
                    <div style={{
                minWidth: 0
              }}>
                      <b style={{
                  fontSize: 12
                }}>{k.icon} {t.team_name}</b>
                      <div className="muted" style={{
                  fontSize: 10,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: 200
                }}>{t.last_message}</div>
                    </div>
                    <div style={{
                textAlign: 'right'
              }}>
                      <span className={`badge ${t.status === 'open' ? 'badge--live' : 'badge--locked'}`} style={{
                  fontSize: 9
                }}>{t.status}</span>
                      {t.unread > 0 && <div style={{
                  marginTop: 2
                }}><span className="badge badge--sprint" style={{
                    fontSize: 9
                  }}>{t.unread}</span></div>}
                    </div>
                  </div>;
          })}
            </div>

            {}
            <div>
              {!active && <p className="muted" style={{
            fontSize: 12
          }}>Select a conversation.</p>}
              {active && <div>
                  <div className="muted" style={{
              fontSize: 11,
              marginBottom: 6
            }}>{(KIND[active.kind] ?? {}).label} · {active.team_name} · {active.status}{active.resolution ? ` (${active.resolution})` : ''}</div>
                  <div style={{
              maxHeight: 300,
              overflowY: 'auto'
            }}>{active.messages.map(m => <Bubble key={m.id} m={m} />)}</div>
                  {active.status === 'open' && (() => {
              let opts = [];
              try {
                opts = JSON.parse(active.mcq_json || '[]');
              } catch {}
              if (!opts.length) return null;
              return <div style={{
                marginTop: 8,
                borderTop: '1px solid var(--border,#2a3242)',
                paddingTop: 8
              }}>
                        <div className="muted" style={{
                  fontSize: 11,
                  marginBottom: 5
                }}>Respond {active.leverage_tier ? <span style={{
                    color: 'var(--yellow)'
                  }}>· {TIER_LABEL[active.leverage_tier] ?? active.leverage_tier}</span> : ''}</div>
                        <div style={{
                  display: 'flex',
                  gap: 6,
                  flexWrap: 'wrap'
                }}>
                          {opts.map(o => <button key={o.id} className="nego-btn" disabled={busy} style={o.terminal === 'signed' ? {
                    borderColor: 'var(--green)',
                    color: 'var(--green)'
                  } : o.terminal === 'rejected' ? {
                    borderColor: 'var(--red)',
                    color: 'var(--red)'
                  } : {}} onClick={() => act(() => chooseMcq(active.id, o.id))}>{o.label}</button>)}
                        </div>
                      </div>;
            })()}
                </div>}
            </div>
          </div>
        </div>}
    </section>;
}
