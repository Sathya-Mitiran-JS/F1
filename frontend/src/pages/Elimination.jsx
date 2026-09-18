import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getEliminationRecs, placeTeamOnNotice, clearTeamNotice, eliminateTeam, getReentryCandidates, admitReentry } from '../lib/api.js';
const STATUS_BADGE = {
  active: 'badge--locked',
  on_notice: 'badge--sprint',
  eliminated: 'badge--live'
};
const STATUS_LABEL = {
  active: 'Active',
  on_notice: 'On Notice',
  eliminated: 'Eliminated'
};
function riskColor(score) {
  if (score >= 70) return 'var(--red)';
  if (score >= 45) return 'var(--yellow)';
  return 'var(--text-1)';
}
export default function Elimination() {
  const [recs, setRecs] = useState(null);
  const [reentry, setReentry] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(null);
  const [feeById, setFeeById] = useState({});
  const [confirmElim, setConfirmElim] = useState(null);
  const reload = () => {
    getEliminationRecs().then(setRecs).catch(e => setMsg('⚠ ' + e.message));
    getReentryCandidates().then(r => setReentry(r.candidates)).catch(() => {});
  };
  useEffect(reload, []);
  const act = async (fn, label) => {
    setBusy(label);
    setMsg(null);
    try {
      const r = await fn();
      setMsg('✅ ' + (r.message || label + ' done'));
      reload();
    } catch (e) {
      setMsg('⚠ ' + e.message);
    } finally {
      setBusy(null);
      setConfirmElim(null);
    }
  };
  return <div>
      <h1 className="page-title">Team Elimination</h1>
      <p className="muted" style={{
      marginTop: -6,
      marginBottom: 12
    }}>
        Relegation control. Recommendations are advisory — a team must be placed on notice, then manually confirmed,
        before it can be eliminated. A defunct team’s history stays in the record books; only its grid seats are removed.
      </p>

      {msg && <div className="card" style={{
      marginBottom: 12,
      borderColor: msg.startsWith('⚠') ? 'var(--red)' : 'var(--green)'
    }}>{msg}</div>}

      {}
      {recs && <div className="card">
          <h2 className="section-title">
            Relegation Watch <span className="muted" style={{
          fontWeight: 400,
          fontSize: 12
        }}>· {recs.season} · {recs.grid_size} teams · notice threshold {recs.notice_threshold} seasons</span>
          </h2>
          <div style={{
        overflowX: 'auto'
      }}>
            <table className="data-table" style={{
          width: '100%'
        }}>
              <thead>
                <tr>
                  <th>Risk</th><th>Team</th><th>Status</th><th style={{
                textAlign: 'center'
              }}>Constructors</th>
                  <th style={{
                textAlign: 'center'
              }}>Budget</th><th>Assessment</th><th style={{
                textAlign: 'right'
              }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {recs.recommendations.map(r => <tr key={r.team_id}>
                    <td><b style={{
                  color: riskColor(r.risk_score),
                  fontSize: 15
                }}>{r.risk_score}</b></td>
                    <td><Link className="link" to={`/team/${r.team_id}`} style={{
                  fontWeight: 700
                }}>{r.team}</Link></td>
                    <td><span className={`badge ${STATUS_BADGE[r.status]}`}>{STATUS_LABEL[r.status]}</span></td>
                    <td style={{
                textAlign: 'center'
              }}>P{r.constructors_rank} <span className="muted" style={{
                  fontSize: 11
                }}>({r.points} pts)</span></td>
                    <td style={{
                textAlign: 'center'
              }}>{r.budget}</td>
                    <td className="muted" style={{
                fontSize: 11.5,
                maxWidth: 320
              }}>{r.reason}</td>
                    <td style={{
                textAlign: 'right',
                whiteSpace: 'nowrap'
              }}>
                      {r.status === 'active' && <button className="nego-btn" disabled={busy} onClick={() => act(() => placeTeamOnNotice(r.team_id), `${r.team} on notice`)}>Put on notice</button>}
                      {r.status === 'on_notice' && <span style={{
                  display: 'inline-flex',
                  gap: 6
                }}>
                          <button className="nego-btn" disabled={busy} onClick={() => act(() => clearTeamNotice(r.team_id), `${r.team} notice cleared`)}>Clear</button>
                          {confirmElim === r.team_id ? <button className="btn btn--primary" style={{
                    fontSize: 12,
                    background: 'var(--red)'
                  }} disabled={busy} onClick={() => act(() => eliminateTeam(r.team_id, !r.eligible_for_elimination), `${r.team} eliminated`)}>
                              Confirm elimination
                            </button> : <button className="nego-btn" style={{
                    borderColor: 'var(--red)',
                    color: 'var(--red)'
                  }} disabled={busy} onClick={() => setConfirmElim(r.team_id)}>
                              Eliminate{!r.eligible_for_elimination ? ' (force)' : ''}
                            </button>}
                        </span>}
                    </td>
                  </tr>)}
              </tbody>
            </table>
          </div>
        </div>}

      {}
      {reentry && reentry.length > 0 && <div className="card" style={{
      marginTop: 14
    }}>
          <h2 className="section-title">🔁 Re-entry — defunct brands that could return</h2>
          <div className="prospect-grid">
            {reentry.map(c => {
          const fee = feeById[c.team_id] ?? c.suggested_fee;
          return <div key={c.team_id} className="card prospect-card">
                  <div className="prospect-head">
                    <b style={{
                fontSize: 15
              }}><span style={{
                  color: c.color_primary
                }}>●</span> {c.name}</b>
                    <span className="badge badge--live">defunct {c.eliminated_season}</span>
                  </div>
                  <div className="muted" style={{
              fontSize: 11
            }}>Earliest return: {c.earliest_season}</div>
                  <label style={{
              fontSize: 11,
              color: 'var(--text-1)'
            }}>Re-entry fee: <b style={{
                color: 'var(--text-0)'
              }}>${fee}M</b>
                    <input type="range" min={20} max={Math.max(80, c.suggested_fee * 2)} step="5" value={fee} style={{
                width: '100%',
                accentColor: 'var(--red)'
              }} onChange={e => setFeeById(s => ({
                ...s,
                [c.team_id]: Number(e.target.value)
              }))} />
                  </label>
                  <button className="btn btn--primary" style={{
              fontSize: 12
            }} disabled={busy} onClick={() => act(() => admitReentry(c.team_id, fee, c.earliest_season), `${c.name} re-admitted`)}>
                    Re-admit {c.name}
                  </button>
                </div>;
        })}
          </div>
        </div>}

      {!recs && <p className="muted">Loading…</p>}
    </div>;
}
