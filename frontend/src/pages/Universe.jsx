import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getWiki, getDynasties, getPredictionLeaderboard, getAiDashboard, getSeasons, getSillyDashboard } from '../lib/api.js';
const KIND_ICON = {
  news: '📰',
  event: '⚡',
  fia: '⚖️',
  team_lifecycle: '🏳️'
};
const SEAT_STATUS = {
  safe: ['✅', 'var(--green)'],
  'in-talks': ['💬', 'var(--yellow)'],
  'at-risk': ['⚠️', 'var(--red)'],
  expiring: ['⏳', 'var(--accent,#0090ff)']
};
export default function Universe() {
  const [tab, setTab] = useState('timeline');
  const [wiki, setWiki] = useState(null);
  const [dyn, setDyn] = useState(null);
  const [board, setBoard] = useState(null);
  const [ai, setAi] = useState(null);
  const [silly, setSilly] = useState(null);
  const [filter, setFilter] = useState({
    season: '',
    type: ''
  });
  const [seasons, setSeasons] = useState([]);
  useEffect(() => {
    getSeasons().then(setSeasons).catch(() => {});
  }, []);
  const loadWiki = () => getWiki({
    season: filter.season || undefined,
    type: filter.type || undefined
  }).then(setWiki).catch(() => {});
  useEffect(() => {
    if (tab === 'timeline') loadWiki();
    if (tab === 'dynasties' && !dyn) getDynasties().then(r => setDyn(r.dynasties)).catch(() => {});
    if (tab === 'predictions' && !board) getPredictionLeaderboard().then(setBoard).catch(() => {});
    if (tab === 'silly' && !silly) getSillyDashboard().then(r => setSilly(r.seats)).catch(() => {});
    if (tab === 'ai') getAiDashboard().then(setAi).catch(() => {});
  }, [tab, filter]);
  const TABS = [['timeline', '📜 Universe Timeline'], ['silly', '🔄 Silly Season'], ['dynasties', '👑 Dynasties'], ['predictions', '🎯 Prediction Board'], ['ai', '🤖 AI Status']];
  return <div>
      <h1 className="page-title">The Universe</h1>
      <p className="muted" style={{
      marginTop: -6,
      marginBottom: 12
    }}>A browsable history of everything — news, events, rulings, eliminations — plus dynasties, the prediction leaderboard, and the AI engine's health.</p>
      <div className="tabs">{TABS.map(([t, l]) => <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{l}</button>)}</div>

      {tab === 'timeline' && <div>
          <div style={{
        display: 'flex',
        gap: 8,
        marginBottom: 10,
        flexWrap: 'wrap'
      }}>
            <select value={filter.season} onChange={e => setFilter(f => ({
          ...f,
          season: e.target.value
        }))}>
              <option value="">All seasons</option>
              {seasons.map(s => <option key={s.year} value={s.year}>{s.year}</option>)}
            </select>
            <select value={filter.type} onChange={e => setFilter(f => ({
          ...f,
          type: e.target.value
        }))}>
              <option value="">All types</option>
              <option value="news">News</option><option value="event">Events</option><option value="fia">FIA</option><option value="team_lifecycle">Team lifecycle</option>
            </select>
          </div>
          {!wiki && <p className="muted">Loading…</p>}
          {wiki && <div className="card"><div className="muted" style={{
          fontSize: 11,
          marginBottom: 8
        }}>{wiki.count} entries</div>
            {wiki.feed.map((e, i) => <div key={i} className="form-row" style={{
          alignItems: 'flex-start'
        }}>
                <span style={{
            fontSize: 15
          }}>{KIND_ICON[e.kind] ?? '•'}</span>
                <div style={{
            flex: 1,
            minWidth: 0
          }}>
                  <div style={{
              fontSize: 12.5,
              fontWeight: 600
            }}>{e.title}</div>
                  {e.detail && <div className="muted" style={{
              fontSize: 11
            }}>{String(e.detail).slice(0, 160)}</div>}
                </div>
                <span className="muted" style={{
            fontSize: 10,
            whiteSpace: 'nowrap'
          }}>{e.season}{e.round_number ? ` · R${e.round_number}` : ''}</span>
              </div>)}
          </div>}
        </div>}

      {tab === 'silly' && silly && <div className="card">
          <h2 className="section-title">🔄 Silly Season <span className="muted" style={{
          fontWeight: 400,
          fontSize: 12
        }}>· every seat on the grid, driven by real contracts</span></h2>
          <div style={{
        overflowX: 'auto'
      }}>
            <table style={{
          width: '100%',
          fontSize: 12.5
        }}>
              <thead><tr style={{
              textAlign: 'left',
              color: 'var(--text-2)'
            }}><th>Team</th><th>Driver</th><th style={{
                textAlign: 'center'
              }}>Contract end</th><th style={{
                textAlign: 'center'
              }}>Suitors</th><th>Status</th></tr></thead>
              <tbody>
                {silly.map((s, i) => {
              const [icon, color] = SEAT_STATUS[s.status] ?? ['•', 'var(--text-1)'];
              return <tr key={i} style={{
                borderTop: '1px solid var(--border,#222)'
              }}>
                      <td style={{
                  padding: '4px 0'
                }}>{s.team}</td>
                      <td><Link className="link" to={`/driver/${s.driver_id}`}>{s.driver}</Link></td>
                      <td style={{
                  textAlign: 'center'
                }}>{s.contract_end ?? '—'}</td>
                      <td style={{
                  textAlign: 'center'
                }}>{s.suitors > 0 ? <b style={{
                    color: 'var(--yellow)'
                  }}>{s.suitors}</b> : '—'}</td>
                      <td style={{
                  color
                }}>{icon} {s.status}</td>
                    </tr>;
            })}
              </tbody>
            </table>
          </div>
        </div>}

      {tab === 'dynasties' && dyn && <div className="card">
          <h2 className="section-title">👑 Dynasties <span className="muted" style={{
          fontWeight: 400,
          fontSize: 12
        }}>· sustained dominance eras</span></h2>
          {!dyn.length && <p className="muted">No dynasty (2+ consecutive titles) detected yet.</p>}
          {dyn.map((d, i) => <div key={i} className="form-row">
              <b>{d.team}</b>
              <span><span className="badge badge--sprint" style={{
            fontSize: 10
          }}>{d.seasons} seasons</span> <span className="muted" style={{
            fontSize: 11,
            marginLeft: 6
          }}>{d.start}–{d.end}</span></span>
            </div>)}
        </div>}

      {tab === 'predictions' && board && <div className="paddock-two">
          <div className="card" style={{
        textAlign: 'center'
      }}>
            <h2 className="section-title">You</h2>
            <div style={{
          fontSize: 40,
          fontWeight: 900,
          color: 'var(--green)'
        }}>{board.you.accuracy_pct ?? '—'}%</div>
            <div className="muted" style={{
          fontSize: 12
        }}>{board.you.correct}/{board.you.resolved} correct · {board.you.pending} pending</div>
          </div>
          <div className="card" style={{
        textAlign: 'center'
      }}>
            <h2 className="section-title">The Sim</h2>
            <div style={{
          fontSize: 40,
          fontWeight: 900,
          color: 'var(--accent,#0090ff)'
        }}>{board.sim.accuracy_pct ?? '—'}%</div>
            <div className="muted" style={{
          fontSize: 12
        }}>{board.sim.correct}/{board.sim.resolved} race predictions correct</div>
          </div>
        </div>}

      {tab === 'ai' && ai && <div className="card">
          <h2 className="section-title">🤖 AI Engine Status</h2>
          <div style={{
        display: 'flex',
        gap: 20,
        flexWrap: 'wrap'
      }}>
            <div><div className="muted" style={{
            fontSize: 10,
            textTransform: 'uppercase'
          }}>Queue depth</div><b style={{
            fontSize: 24
          }}>{ai.queue_depth}</b></div>
            <div><div className="muted" style={{
            fontSize: 10,
            textTransform: 'uppercase'
          }}>Cache efficiency</div><b style={{
            fontSize: 24,
            color: 'var(--green)'
          }}>{ai.cache_efficiency_pct}%</b></div>
            <div><div className="muted" style={{
            fontSize: 10,
            textTransform: 'uppercase'
          }}>Total generations</div><b style={{
            fontSize: 24
          }}>{ai.total_generations}</b></div>
            <div><div className="muted" style={{
            fontSize: 10,
            textTransform: 'uppercase'
          }}>State</div><b style={{
            fontSize: 20,
            color: ai.idle ? 'var(--green)' : 'var(--yellow)'
          }}>{ai.idle ? 'Idle' : 'Working'}</b></div>
          </div>
          <div className="muted" style={{
        fontSize: 11,
        marginTop: 10
      }}>By status: {Object.entries(ai.by_status).map(([k, v]) => `${k} ${v}`).join(' · ')} · provider {ai.provider_configured ? 'configured' : 'off'}</div>
        </div>}
    </div>;
}
