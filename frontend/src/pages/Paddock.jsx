import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPowerRankings, getPaddockForm, getSillySeason, getGridSocial, getProspects, getFia, getTeams, getExpansion, negotiateExpansion, admitExpansion } from '../lib/api.js';
import NegotiationModal from '../components/NegotiationModal.jsx';
import ProspectSignModal from '../components/ProspectSignModal.jsx';
const AVATAR = {
  driver: '🏎️',
  fan: '👤',
  media: '🎙️',
  team: '🏳️'
};
const FIA_ICON = {
  penalty: '⏱️',
  reprimand: '📋',
  technical: '🔧',
  exclusion: '❌',
  cost_cap: '💰',
  investigation: '🔍'
};
const SERIES_LABEL = {
  F2: '🏎️ Formula 2',
  F3: '🧪 Formula 3',
  GT3: '🛞 GT3 / Sportscars'
};
function FormChips({
  list
}) {
  return <div style={{
    display: 'flex',
    gap: 4,
    flexWrap: 'wrap'
  }}>
      {list.map((f, i) => <span key={i} className={`form-chip${f === 'DNF' ? ' form-chip--dnf' : f === 'P1' ? ' form-chip--win' : ['P2', 'P3'].includes(f) ? ' form-chip--podium' : ''}`} style={{
      minWidth: 34,
      padding: '3px 5px',
      fontSize: 10
    }}>
          {f}
        </span>)}
    </div>;
}
export default function Paddock() {
  const [power, setPower] = useState(null);
  const [form, setForm] = useState(null);
  const [silly, setSilly] = useState(null);
  const [social, setSocial] = useState(null);
  const [prospects, setProspects] = useState(null);
  const [fia, setFia] = useState(null);
  const [teams, setTeams] = useState([]);
  const [expansion, setExpansion] = useState(null);
  const [tab, setTab] = useState('power');
  const [negotiating, setNegotiating] = useState(null);
  const [promoteState, setPromoteState] = useState({});
  const [signingProspect, setSigningProspect] = useState(null);
  const [promoteMsg, setPromoteMsg] = useState(null);
  const [expFee, setExpFee] = useState({});
  const [expResp, setExpResp] = useState({});
  const [expMsg, setExpMsg] = useState(null);
  const reload = () => getSillySeason().then(setSilly).catch(() => {});
  const reloadProspects = () => getProspects().then(r => setProspects(r.prospects)).catch(() => {});
  const reloadExpansion = () => getExpansion().then(r => setExpansion(r.candidates)).catch(() => {});
  useEffect(() => {
    getPowerRankings().then(r => setPower(r)).catch(() => {});
    getPaddockForm().then(setForm).catch(() => {});
    getSillySeason().then(setSilly).catch(() => {});
    getGridSocial().then(r => setSocial(r.feed)).catch(() => {});
    getProspects().then(r => setProspects(r.prospects)).catch(() => {});
    getFia().then(setFia).catch(() => {});
    getTeams().then(setTeams).catch(() => {});
    getExpansion().then(r => setExpansion(r.candidates)).catch(() => {});
  }, []);
  const onProspectSigned = r => {
    setSigningProspect(null);
    setPromoteMsg(`✅ ${r.rookie} signed by ${r.team}${r.dropped ? ` — ${r.dropped} makes way` : ''} (from ${r.from_season}).`);
    reloadProspects();
    reload();
  };
  const negotiateFee = async (cid, budget) => {
    const fee = expFee[cid] ?? Math.round(budget * 0.55);
    try {
      const r = await negotiateExpansion(cid, fee);
      setExpResp(s => ({
        ...s,
        [cid]: r
      }));
    } catch (e) {
      setExpMsg('⚠ ' + e.message);
    }
  };
  const admit = async (cid, fee) => {
    try {
      const r = await admitExpansion(cid, fee);
      setExpMsg(`🏁 ${r.team} admitted from ${r.from_season}! Drivers: ${r.drivers.join(' & ')}. The grid grows to 26 cars.`);
      setExpResp(s => ({
        ...s,
        [cid]: null
      }));
      reloadExpansion();
      getTeams().then(setTeams);
    } catch (e) {
      setExpMsg('⚠ ' + e.message);
    }
  };
  const TABS = [['power', '⚡ Power Rankings'], ['form', '🌡️ Form Guide'], ['market', '💼 Silly Season'], ['prospects', '🌱 Prospects'], ['expansion', '🏭 New Teams'], ['fia', '⚖️ FIA Stewards'], ['buzz', '📱 Paddock Buzz']];
  return <div>
      <h1 className="page-title">The Paddock</h1>
      <p className="muted" style={{
      marginTop: -6,
      marginBottom: 12
    }}>
        The living pulse of the grid — who's hot, who's out of contract, and what the paddock is saying.
      </p>

      <div className="tabs">
        {TABS.map(([t, label]) => <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{label}</button>)}
      </div>

      {}
      {tab === 'power' && power && <div className="card">
          <h2 className="section-title">Driver Power Rankings <span className="muted" style={{
          fontWeight: 400,
          fontSize: 12
        }}>· last 6 races, recency-weighted</span></h2>
          <div className="power-list">
            {power.rankings.map(r => <div key={r.driver_id} className="power-row">
                <span className={`power-rank${r.rank <= 3 ? ' power-rank--top' : ''}`}>{r.rank}</span>
                <span className="power-team-bar" style={{
            background: r.team_color || '#888'
          }} />
                <div style={{
            flex: 1,
            minWidth: 0
          }}>
                  <Link className="link" to={`/driver/${r.driver_id}`} style={{
              fontWeight: 700
            }}>{r.name}</Link>
                  <div className="muted" style={{
              fontSize: 11
            }}>{r.team}</div>
                </div>
                <FormChips list={r.form} />
                <b className="power-score">{r.score}</b>
              </div>)}
          </div>
        </div>}

      {}
      {tab === 'form' && form && <div className="paddock-two">
          <div className="card">
            <h2 className="section-title" style={{
          color: 'var(--green)'
        }}>🔥 In Form</h2>
            {form.hot.map((r, i) => <div key={i} className="form-row">
                <Link className="link" to={`/driver/${r.driver_id}`}>{r.name}</Link>
                <FormChips list={r.last5} />
                <b>{r.avg_points}<span className="muted" style={{
              fontSize: 10
            }}> pts/race</span></b>
              </div>)}
          </div>
          <div className="card">
            <h2 className="section-title" style={{
          color: 'var(--red)'
        }}>🧊 Out of Form</h2>
            {form.cold.map((r, i) => <div key={i} className="form-row">
                <Link className="link" to={`/driver/${r.driver_id}`}>{r.name}</Link>
                <FormChips list={r.last5} />
                <b>{r.avg_points}<span className="muted" style={{
              fontSize: 10
            }}> pts/race</span></b>
              </div>)}
          </div>
        </div>}

      {}
      {tab === 'market' && silly && <div className="paddock-two">
          <div className="card">
            <h2 className="section-title">📋 On the Market <span className="muted" style={{
            fontWeight: 400,
            fontSize: 12
          }}>· deals expiring — negotiate a renewal or poach them</span></h2>
            {silly.expiring.map((c, i) => <div key={i} className="form-row">
                <div>
                  <Link className="link" to={`/driver/${c.driver_id}`} style={{
              fontWeight: 700
            }}>{c.name}</Link>
                  <div className="muted" style={{
              fontSize: 11
            }}>{c.team} · {c.role}</div>
                </div>
                <div style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center'
          }}>
                  <span className={`badge ${c.status === 'Out of contract' ? 'badge--live' : 'badge--locked'}`}>{c.status}</span>
                  <button className="nego-btn" onClick={() => setNegotiating(c.driver_id)}>Negotiate</button>
                </div>
              </div>)}
          </div>
          <div className="card">
            <h2 className="section-title">💰 Highest Paid</h2>
            {silly.highest_paid.map((c, i) => <div key={i} className="form-row">
                <div>
                  <Link className="link" to={`/driver/${c.driver_id}`} style={{
              fontWeight: 700
            }}>{c.name}</Link>
                  <div className="muted" style={{
              fontSize: 11
            }}>{c.team}</div>
                </div>
                <b style={{
            color: 'var(--yellow)'
          }}>${c.salary_m}M<span className="muted" style={{
              fontSize: 10
            }}>/yr</span></b>
              </div>)}
          </div>
        </div>}

      {}
      {tab === 'prospects' && prospects && <div>
          <p className="muted" style={{
        fontSize: 12,
        marginBottom: 10
      }}>
            The next generation from F2, F3 and GT3. Pick a team to open contract talks — you'll agree terms and see exactly who makes way before anything is signed.
          </p>
          {promoteMsg && <div className="card" style={{
        marginBottom: 10,
        borderColor: 'var(--green)'
      }}>{promoteMsg}</div>}
          {['F2', 'F3', 'GT3'].map(series => {
        const group = prospects.filter(p => (p.series ?? 'F2') === series);
        if (!group.length) return null;
        return <div key={series} style={{
          marginBottom: 18
        }}>
                <h2 className="section-title">{SERIES_LABEL[series]}</h2>
                <div className="prospect-grid">
                  {group.map(p => <div key={p.id} className="card prospect-card">
                      <div className="prospect-head">
                        <div>
                          <b style={{
                    fontSize: 15
                  }}>{p.name}</b>
                          <div className="muted" style={{
                    fontSize: 11
                  }}>{p.nationality} · age {p.age} · {series} P{p.f2_position}</div>
                        </div>
                        <div className="prospect-hype" title="Scout hype">🔥 {p.hype}</div>
                      </div>
                      <div className="badge badge--sprint" style={{
                alignSelf: 'flex-start'
              }}>{p.archetype}</div>
                      <p className="muted" style={{
                fontSize: 11.5,
                fontStyle: 'italic',
                lineHeight: 1.45
              }}>“{p.scouting_note}”</p>
                      <div className="prospect-attrs">
                        {[['QUA', p.qualifying_pace], ['RAC', p.race_pace], ['OVT', p.overtaking], ['WET', p.wet_weather], ['CON', p.consistency]].map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
                      </div>
                      <div className="prospect-ready">
                        <span className="muted" style={{
                  fontSize: 10
                }}>Readiness</span>
                        <div className="dossier-bar" style={{
                  flex: 1,
                  margin: 0
                }}><div className="dossier-bar__fill" style={{
                    width: `${p.ready_pct}%`
                  }} /></div>
                        <b style={{
                  fontSize: 11
                }}>{p.ready_pct}%</b>
                      </div>
                      <div className="prospect-promote">
                        <select value={promoteState[p.id] ?? ''} onChange={e => setPromoteState(s => ({
                  ...s,
                  [p.id]: e.target.value
                }))}>
                          <option value="">Choose a team…</option>
                          {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                        <button className="nego-btn" disabled={!promoteState[p.id]} onClick={() => setSigningProspect({
                  prospectId: p.id,
                  teamId: Number(promoteState[p.id])
                })}>
                          Talks ▸
                        </button>
                      </div>
                    </div>)}
                </div>
              </div>;
      })}
          {!prospects.length && <p className="muted">All prospects have graduated to the grid.</p>}
        </div>}

      {}
      {tab === 'expansion' && expansion && <div>
          <p className="muted" style={{
        fontSize: 12,
        marginBottom: 10
      }}>
            Manufacturers circling Formula 1. Admit one — if they commit a big enough anti-dilution fee — and the grid grows to 26 cars. Demand too much and they walk.
          </p>
          {expMsg && <div className="card" style={{
        marginBottom: 10,
        borderColor: 'var(--green)'
      }}>{expMsg}</div>}
          <div className="prospect-grid">
            {expansion.map(c => {
          const fee = expFee[c.id] ?? c.suggested_fee;
          const resp = expResp[c.id];
          return <div key={c.id} className="card prospect-card">
                  <div className="prospect-head">
                    <div>
                      <b style={{
                  fontSize: 16
                }}><span style={{
                    color: c.color_primary
                  }}>●</span> {c.name}</b>
                      <div className="muted" style={{
                  fontSize: 11
                }}>{c.nationality} · earliest entry {c.earliest_season}</div>
                    </div>
                    <div className="prospect-hype" title="Projected car rating">🏎️ {c.base_strength}</div>
                  </div>
                  <p className="muted" style={{
              fontSize: 11.5,
              fontStyle: 'italic',
              lineHeight: 1.45
            }}>{c.backstory}</p>
                  <div className="muted" style={{
              fontSize: 11
            }}>War chest: <b style={{
                color: 'var(--text-0)'
              }}>${c.entry_budget}M</b></div>
                  <label style={{
              fontSize: 11,
              color: 'var(--text-1)'
            }}>Anti-dilution fee you demand: <b style={{
                color: 'var(--text-0)'
              }}>${fee}M</b>
                    <input type="range" min={Math.round(c.entry_budget * 0.2)} max={Math.round(c.entry_budget * 1.3)} step="10" value={fee} style={{
                width: '100%',
                accentColor: 'var(--red)'
              }} onChange={e => {
                setExpFee(s => ({
                  ...s,
                  [c.id]: Number(e.target.value)
                }));
                setExpResp(s => ({
                  ...s,
                  [c.id]: null
                }));
              }} />
                  </label>
                  {!resp && <button className="nego-btn" onClick={() => negotiateFee(c.id, c.entry_budget)}>Open talks</button>}
                  {resp && <div className={`nego-response ${resp.accepted ? 'nego-response--ok' : 'nego-response--no'}`} style={{
              marginTop: 4
            }}>
                      <p style={{
                margin: '0 0 8px'
              }}>{resp.accepted ? '✅ ' : resp.withdrawn ? '🚪 ' : '🤝 '}{resp.message}</p>
                      {resp.accepted ? <button className="btn btn--primary" style={{
                width: '100%',
                fontSize: 12
              }} onClick={() => admit(c.id, resp.fee)}>Admit {c.name} — the grid grows</button> : resp.counter ? <button className="nego-btn" onClick={() => {
                setExpFee(s => ({
                  ...s,
                  [c.id]: resp.counter
                }));
                setExpResp(s => ({
                  ...s,
                  [c.id]: null
                }));
              }}>Meet them at ${resp.counter}M</button> : <button className="nego-btn" onClick={() => setExpResp(s => ({
                ...s,
                [c.id]: null
              }))}>Try again</button>}
                    </div>}
                </div>;
        })}
            {!expansion.length && <p className="muted">No manufacturers are knocking right now.</p>}
          </div>
        </div>}

      {}
      {tab === 'fia' && fia && <div className="card">
          <h2 className="section-title">⚖️ FIA Stewards' Bulletins <span className="muted" style={{
          fontWeight: 400,
          fontSize: 12
        }}>· {fia.season}</span></h2>
          {!fia.bulletins.length && <p className="muted">A quiet season in the stewards' room.</p>}
          <div className="fia-list">
            {fia.bulletins.map(b => <div key={b.id} className={`fia-item fia-item--${b.kind}`}>
                <span className="fia-kind">{FIA_ICON[b.kind] ?? '📋'}</span>
                <div style={{
            flex: 1
          }}>
                  <div className="fia-head">{b.headline}</div>
                  <div className="muted" style={{
              fontSize: 11.5,
              marginTop: 2
            }}>{b.ruling}</div>
                  <div className="fia-tags">
                    {b.round_number != null && <span className="fia-tag">Round {b.round_number}</span>}
                    {b.team && <span className="fia-tag" style={{
                color: b.team_color
              }}>{b.team}</span>}
                    {b.grid_penalty > 0 && <span className="fia-tag fia-tag--pen">{b.grid_penalty}-place grid drop</span>}
                    {b.fine_k > 0 && <span className="fia-tag fia-tag--pen">${b.fine_k >= 1000 ? b.fine_k / 1000 + 'M' : b.fine_k + 'K'} fine</span>}
                    <span className="fia-tag">{'●'.repeat(b.severity)}</span>
                  </div>
                </div>
              </div>)}
          </div>
        </div>}

      {}
      {tab === 'buzz' && social && <div>
          <p className="muted" style={{
        fontSize: 12,
        marginBottom: 10
      }}>The loudest posts across the grid right now.</p>
          <div className="social-feed">
            {social.map((p, i) => <div key={i} className={`social-post social-post--${p.kind}`}>
                <div className="social-post__avatar">{AVATAR[p.avatar] ?? '👤'}</div>
                <div className="social-post__body">
                  <div className="social-post__head">
                    {p.driver_id ? <Link className="link social-post__author" to={`/driver/${p.driver_id}`}>{p.author}</Link> : <b className="social-post__author">{p.author}</b>}
                    {p.verified && <span className="social-post__check">✔</span>}
                    <span className="social-post__handle">@{p.handle}</span>
                    <span className="social-post__time">· {p.time}</span>
                  </div>
                  <div className="social-post__text">{p.text}</div>
                  {p.context && <div className="social-post__context">{p.context}</div>}
                  <div className="social-post__stats">
                    <span>💬 {p.replies_fmt}</span>
                    <span>🔁 {p.reposts_fmt}</span>
                    <span>❤️ {p.likes_fmt}</span>
                  </div>
                </div>
              </div>)}
          </div>
        </div>}

      {negotiating && <NegotiationModal driverId={negotiating} onClose={() => {
      setNegotiating(null);
      reload();
    }} />}
      {signingProspect && <ProspectSignModal prospectId={signingProspect.prospectId} teamId={signingProspect.teamId} onClose={() => setSigningProspect(null)} onSigned={onProspectSigned} />}
    </div>;
}
