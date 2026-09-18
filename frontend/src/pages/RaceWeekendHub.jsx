import RacePredictions from '../components/RacePredictions.jsx';
import RaceTelemetry from '../components/RaceTelemetry.jsx';
import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getWeekendHub, getWeekendPreview, getWeekendPost, simulateQualifying, simulateWeekendRace, getRaceNarrative } from '../lib/api.js';
const STAGES = ['preview', 'qualifying', 'race', 'post'];
const STAGE_LABEL = {
  preview: 'Preview',
  qualifying: 'Qualifying',
  race: 'Race',
  post: 'Post-Race'
};
export default function RaceWeekendHub() {
  const {
    id
  } = useParams();
  const [hub, setHub] = useState(null);
  const [preview, setPreview] = useState(null);
  const [post, setPost] = useState(null);
  const [tab, setTab] = useState('preview');
  const [busy, setBusy] = useState(null);
  const [toast, setToast] = useState(null);
  const [narrative, setNarrative] = useState(null);
  const [showNarrative, setShowNarrative] = useState(false);
  const showToast = m => {
    setToast(m);
    setTimeout(() => setToast(null), 5000);
  };
  const load = useCallback(async (jumpToStage = false) => {
    const h = await getWeekendHub(id).catch(() => null);
    if (!h) return;
    setHub(h);
    if (jumpToStage) setTab(h.stage === 'race' ? 'qualifying' : h.stage);
    getWeekendPreview(id).then(setPreview).catch(() => {});
    if (h.race.exists) getWeekendPost(id).then(setPost).catch(() => {});
  }, [id]);
  useEffect(() => {
    load(true);
  }, [load]);
  const runQuali = async () => {
    setBusy('quali');
    try {
      const r = await simulateQualifying(id);
      showToast(`Qualifying complete — pole: ${r.results[0]?.driver}${r.conditions === 'wet' ? ' 🌧 (wet session)' : ''}`);
      await load();
      setTab('qualifying');
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setBusy(null);
    }
  };
  const runRace = async () => {
    setBusy('race');
    try {
      const r = await simulateWeekendRace(id);
      showToast(`🏁 ${r.winner} wins!${r.weather !== 'dry' ? ` (${r.weather} race)` : ''}${r.safety_cars ? ` · ${r.safety_cars} SC` : ''}`);
      await load();
      setTab('post');
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setBusy(null);
    }
  };
  const loadNarrative = async () => {
    setShowNarrative(s => !s);
    if (!narrative) {
      const n = await getRaceNarrative(id).catch(() => null);
      setNarrative(n?.narrative ?? '(No narrative generated yet — it may still be writing.)');
    }
  };
  if (!hub) return <div className="loading"><div className="spinner" /></div>;
  const w = hub.weekend;
  const stageIdx = STAGES.indexOf(hub.stage === 'race' ? 'qualifying' : hub.stage);
  return <div className="weekend-experience" style={{
    '--winner-color': post?.results?.[0]?.team_color || hub.qualifying.results?.[0]?.team_color || '#846BFF'
  }}>
      {toast && <div className="toast toast--active">{toast}</div>}

      <div className="page-header">
        <div>
          <div style={{
          fontSize: 11,
          color: 'var(--text-1)',
          letterSpacing: '.1em',
          textTransform: 'uppercase'
        }}>
            Round {w.round_number} of {w.total_rounds} · {w.season_year} · {w.track.city}, {w.track.country}
          </div>
          <h1 className="page-title">{w.race_name}</h1>
          <div style={{
          display: 'flex',
          gap: 8,
          marginTop: 6,
          flexWrap: 'wrap'
        }}>
            {w.is_sprint_weekend && <span className="badge badge--sprint">SPRINT</span>}
            {w.result_origin === 'played' && <span className="origin-chip played">PLAYED IN GAME</span>}{w.is_extrapolated && <span className="badge badge--extrapolated">SIM</span>}
            {w.weather && w.weather !== 'dry' && <span className="badge" style={{
            borderColor: 'rgba(79,195,247,.3)',
            color: 'var(--blue)'
          }}>{w.weather === 'wet' ? '🌧 WET' : '🌦 MIXED'}</span>}
            {w.safety_cars > 0 && <span className="badge badge--locked">🚨 {w.safety_cars} SC</span>}
            <span className="muted" style={{
            fontSize: 11
          }}>{w.track.circuit} · {w.track.length_km} km</span>
          </div>
        </div>
        <Link to={`/season/${w.season_year}`} className="btn btn--ghost">← {w.season_year} Season</Link>
      </div>

      {}
      <div className="weekend-stepper">
        {STAGES.map((s, i) => <button key={s} className={`weekend-step${tab === s ? ' weekend-step--active' : ''}${i <= stageIdx || s === 'post' && hub.race.exists ? ' weekend-step--done' : ''}`} onClick={() => setTab(s)} disabled={s === 'post' && !hub.race.exists}>
            <span className="weekend-step__num">{i + 1}</span>
            {STAGE_LABEL[s]}
          </button>)}
      </div>

      {}
      <RacePredictions key={`${id}-${hub.race.exists}-${hub.qualifying.results.length}`} weekendId={id} />
      {tab === 'preview' && (preview ? <div className="weekend-grid">
          <div className="card">
            <h2 className="section-title">Championship Context</h2>
            <table className="grid-table">
              <thead><tr><th></th><th>Driver</th><th>Team</th><th className="num">Pts</th><th className="num">Gap</th></tr></thead>
              <tbody>
                {preview.championship.standings_top.map(s => <tr key={s.id} style={{
              opacity: s.mathematically_alive ? 1 : 0.4
            }}>
                    <td className="num">{s.position}</td>
                    <td>{s.name}{!s.mathematically_alive && ' ✝'}</td>
                    <td style={{
                color: s.team_color
              }}>{s.team}</td>
                    <td className="num pts">{s.pts}</td>
                    <td className="num">{s.gap > 0 ? `−${s.gap}` : '—'}</td>
                  </tr>)}
              </tbody>
            </table>
            <p className="muted" style={{
          fontSize: 11,
          marginTop: 8
        }}>
              {preview.championship.max_points_remaining} points still available · ✝ = mathematically out
            </p>
          </div>

          <div className="card">
            <h2 className="section-title">Predicted Contenders</h2>
            {preview.predictions.contenders.map(c => <div key={c.driver_id} className="contender-row">
                <span className="contender-rank">{c.rank}</span>
                <span>{c.name}</span>
                <span className="muted" style={{
            fontSize: 11
          }}>{c.team}</span>
                {c.track_boost > 0.5 && <span className="badge badge--sprint" title="Circuit specialist">+track</span>}
              </div>)}
            {preview.predictions.dark_horses.length > 0 && <>
                <h3 className="section-title" style={{
            marginTop: 14,
            fontSize: 11
          }}>Dark Horses</h3>
                {preview.predictions.dark_horses.map(d => <div key={d.driver_id} className="contender-row">
                    <span className="contender-rank" style={{
              background: 'rgba(245,197,24,.12)',
              color: 'var(--yellow)'
            }}>◆</span>
                    <span>{d.name}</span>
                    <span className="muted" style={{
              fontSize: 11
            }}>{d.reason}</span>
                  </div>)}
              </>}
          </div>

          <div className="card">
            <h2 className="section-title">Track Characteristics</h2>
            <div className="track-chars">
              <div><span className="muted">Type</span><b style={{
              textTransform: 'capitalize'
            }}>{preview.track.circuit_type}</b></div>
              <div><span className="muted">Compounds</span><b>{preview.track.compounds}</b></div>
              <div><span className="muted">Tyre deg</span><b style={{
              textTransform: 'capitalize'
            }}>{preview.track.deg_level}</b></div>
              <div><span className="muted">Safety car</span><b>{Math.round(preview.track.safety_car_probability * 100)}%</b></div>
              <div><span className="muted">Rain risk</span><b>{Math.round(preview.track.wet_probability * 100)}%</b></div>
              <div><span className="muted">Chaos σ</span><b>{preview.track.variance}</b></div>
            </div>
            {preview.track.past_winners.length > 0 && <>
                <h3 className="section-title" style={{
            marginTop: 14,
            fontSize: 11
          }}>Past Winners Here</h3>
                {preview.track.past_winners.map((pw, i) => <div key={i} className="muted" style={{
            fontSize: 12,
            padding: '2px 0'
          }}>🏆 {pw.year} — {pw.name}</div>)}
              </>}
          </div>

          <div className="card">
            <h2 className="section-title">Form Guide</h2>
            <table className="grid-table">
              <thead><tr><th>Driver</th><th>Last 3</th></tr></thead>
              <tbody>
                {preview.championship.standings_top.slice(0, 8).map(s => <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>
                      {(preview.driver_form[s.id] ?? []).map((f, i) => <span key={i} className={`form-chip${f === 'DNF' ? ' form-chip--dnf' : f === 'P1' ? ' form-chip--win' : parseInt(f.slice(1)) <= 3 ? ' form-chip--podium' : ''}`}>{f}</span>)}
                    </td>
                  </tr>)}
              </tbody>
            </table>
            <h3 className="section-title" style={{
          marginTop: 14,
          fontSize: 11
        }}>Team Form</h3>
            {preview.team_form.slice(0, 6).map(t => <div key={t.team} className="contender-row">
                <span style={{
            color: t.team_color
          }}>{t.team}</span>
                <span className={`muted`} style={{
            fontSize: 11
          }}>
                  {t.trend === 'rising' ? '📈 rising' : t.trend === 'falling' ? '📉 falling' : '→ steady'}
                  {t.recent_avg != null && ` · avg P${Number(t.recent_avg).toFixed(1)}`}
                </span>
              </div>)}
          </div>
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'qualifying' && <div>
          {!hub.qualifying.exists ? <div className="card" style={{
        textAlign: 'center',
        padding: 40
      }}>
              <h2 className="section-title">Qualifying has not run yet</h2>
              <p className="muted" style={{
          marginBottom: 16
        }}>The race cannot start until the grid is set.</p>
              {!w.season_locked && <div style={{
          display: 'flex',
          gap: 10,
          justifyContent: 'center'
        }}>
                  <button className="btn btn--ghost" onClick={runQuali} disabled={busy === 'quali'}>
                    {busy === 'quali' ? 'Running…' : '⏱ Simulate Qualifying'}
                  </button>
                  <Link to={`/entry?weekendId=${id}&stage=qualifying`} className="btn btn--primary">Enter qualifying manually</Link>
                </div>}
            </div> : <div className="weekend-grid">
              <div className="card">
                <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
                  <h2 className="section-title">Qualifying Result</h2>
                  {!w.season_locked && !hub.race.exists && <button className="btn btn--ghost" onClick={runQuali} disabled={busy === 'quali'}>
                      {busy === 'quali' ? '…' : '↻ Re-run'}
                    </button>}
                </div>
                <table className="grid-table">
                  <thead><tr><th></th><th>Driver</th><th>Team</th></tr></thead>
                  <tbody>
                    {hub.qualifying.results.map(q => <tr key={q.driver_id} className={q.position === 1 ? 'row--pole' : ''}>
                        <td className="num">{q.position === 1 ? '🥇' : `P${q.position}`}</td>
                        <td><Link className="link" to={`/driver/${q.driver_id}`}>{q.driver}</Link></td>
                        <td style={{
                  color: q.team_color
                }}>{q.team}</td>
                      </tr>)}
                  </tbody>
                </table>
              </div>
              <div>
                {hub.qualifying.analysis && <div className="card">
                    <h2 className="section-title">Session Analysis</h2>
                    <p style={{
              fontSize: 13
            }}>
                      <b>{hub.qualifying.analysis.pole?.driver}</b> takes pole for {hub.qualifying.analysis.pole?.team}
                      {hub.qualifying.analysis.conditions === 'wet' && ' in a wet session'}.
                      Front row: {hub.qualifying.analysis.front_row.join(' & ')}.
                    </p>
                    {hub.qualifying.analysis.surprises.length > 0 && <>
                        <h3 className="section-title" style={{
                marginTop: 12,
                fontSize: 11,
                color: 'var(--green)'
              }}>Winners</h3>
                        {hub.qualifying.analysis.surprises.map(s => <div key={s.driver} style={{
                fontSize: 12,
                padding: '3px 0'
              }}>
                            ▲ <b>{s.driver}</b> — P{s.position}, {s.delta} places above expectation
                          </div>)}
                      </>}
                    {hub.qualifying.analysis.strugglers.length > 0 && <>
                        <h3 className="section-title" style={{
                marginTop: 12,
                fontSize: 11,
                color: 'var(--red)'
              }}>Losers</h3>
                        {hub.qualifying.analysis.strugglers.map(s => <div key={s.driver} style={{
                fontSize: 12,
                padding: '3px 0'
              }}>
                            ▼ <b>{s.driver}</b> — only P{s.position}, {-s.delta} below expectation
                          </div>)}
                      </>}
                  </div>}
                {hub.race.can_run && <div className="card" style={{
            textAlign: 'center'
          }}>
                    <p className="muted" style={{
              marginBottom: 10
            }}>The grid is set.</p>
                    <button className="btn btn--ghost" onClick={runRace} disabled={busy === 'race'} style={{
              fontSize: 15,
              padding: '10px 26px'
            }}>
                      {busy === 'race' ? 'Racing…' : '🏁 GO RACING'}
                    </button>
                  </div>}
              </div>
            </div>}
        </div>}

      {}
      {tab === 'race' && <div className="card" style={{
      textAlign: 'center',
      padding: 40
    }}>
          {hub.race.exists ? <>
              <h2 className="section-title">Race complete</h2>
              <button className="btn btn--primary" onClick={() => setTab('post')}>View post-race →</button>
            </> : hub.qualifying.exists ? <>
              <h2 className="section-title">Lights out when you are</h2>
              <p className="muted" style={{
          marginBottom: 16
        }}>
                Grid locked · {hub.qualifying.results[0]?.driver} on pole
                {w.weather && w.weather !== 'dry' && ` · ${w.weather} conditions forecast`}
              </p>
              <div style={{
          display: 'flex',
          gap: 10,
          justifyContent: 'center'
        }}>
                <button className="btn btn--ghost" onClick={runRace} disabled={busy === 'race'} style={{
            fontSize: 15,
            padding: '10px 26px'
          }}>
                  {busy === 'race' ? 'Racing…' : '🏁 Simulate Race'}
                </button>
                <Link to={`/entry?weekendId=${id}&stage=race`} className="btn btn--primary">Enter played result</Link>
              </div>
            </> : <>
              <h2 className="section-title">🔒 Race locked</h2>
              <p className="muted">Qualifying must run first — a race weekend needs a grid.</p>
              <button className="btn btn--ghost" style={{
          marginTop: 12
        }} onClick={() => setTab('qualifying')}>Go to Qualifying</button>
            </>}
        </div>}

      {}
      {tab === 'post' && hub.race.exists && <RaceTelemetry raceId={id} />}
      {tab === 'post' && (post ? <div>
          {}
          <div className="podium-banner">
            {post.results.slice(0, 3).map((r, i) => <div key={r.driver_id} className={`podium-slot podium-slot--${i + 1}`}>
                <div className="podium-pos">{['🥇', '🥈', '🥉'][i]}</div>
                <div className="podium-name">{r.driver}</div>
                <div className="podium-team" style={{
            color: r.team_color
          }}>{r.team}</div>
                {r.grid_position > 3 && <div className="muted" style={{
            fontSize: 10
          }}>from P{r.grid_position}</div>}
              </div>)}
          </div>

          {post.records.length > 0 && <div className="card" style={{
        borderColor: 'rgba(245,197,24,.25)'
      }}>
              <h2 className="section-title" style={{
          color: 'var(--yellow)'
        }}>📜 Records & Milestones</h2>
              {post.records.map((r, i) => <div key={i} style={{
          padding: '4px 0',
          fontSize: 13
        }}><b>{r.headline}</b> <span className="muted">{r.detail}</span></div>)}
            </div>}

          <div className="weekend-grid">
            <div className="card">
              <h2 className="section-title">Result</h2>
              <table className="grid-table">
                <thead><tr><th></th><th>Driver</th><th className="num">Grid</th><th className="num">Pts</th></tr></thead>
                <tbody>
                  {post.results.map(r => <tr key={r.driver_id}>
                      <td className="num">{r.dnf ? <span className="badge badge--dnf">DNF</span> : `P${r.finishing_position}`}</td>
                      <td>
                        <Link className="link" to={`/driver/${r.driver_id}`}>{r.driver}</Link>
                        {r.fastest_lap ? ' ⚡' : ''}{r.grand_slam ? ' 👑' : ''}
                      </td>
                      <td className="num">{r.grid_position ?? '—'}</td>
                      <td className="num pts">{r.points || ''}</td>
                    </tr>)}
                </tbody>
              </table>
            </div>

            <div>
              <div className="card">
                <h2 className="section-title">Championship After Round {post.weekend.round_number}</h2>
                <table className="grid-table">
                  <thead><tr><th></th><th>Driver</th><th className="num">Pts</th><th className="num">Gap</th><th></th></tr></thead>
                  <tbody>
                    {post.standings_update.slice(0, 8).map(s => <tr key={s.id}>
                        <td className="num">{s.position}</td>
                        <td>{s.name}</td>
                        <td className="num pts">{s.pts}</td>
                        <td className="num">{s.gap > 0 ? `−${s.gap}` : ''}</td>
                        <td>{s.moved > 0 ? <span style={{
                      color: 'var(--green)'
                    }}>▲{s.moved}</span> : s.moved < 0 ? <span style={{
                      color: 'var(--red)'
                    }}>▼{-s.moved}</span> : ''}</td>
                      </tr>)}
                  </tbody>
                </table>
                {post.implications.clinched && <div style={{
              marginTop: 10,
              padding: 10,
              borderRadius: 8,
              background: 'rgba(245,197,24,.08)',
              border: '1px solid rgba(245,197,24,.25)',
              fontSize: 13
            }}>
                    🏆 <b>{post.implications.leader}</b> has clinched the World Championship!
                  </div>}
                {!post.implications.clinched && <p className="muted" style={{
              fontSize: 11,
              marginTop: 8
            }}>
                    {post.implications.rounds_left} rounds left · {post.implications.max_points_remaining} pts available · {post.implications.title_alive} drivers mathematically alive
                  </p>}
              </div>

              <div className="card">
                <h2 className="section-title">Driver Ratings</h2>
                {post.ratings.slice(0, 8).map(r => <div key={r.driver_id} className="rating-row">
                    <span style={{
                flex: 1
              }}>{r.driver} <span className="muted" style={{
                  fontSize: 10
                }}>{r.finish}</span></span>
                    <div className="rating-bar"><div className="rating-fill" style={{
                  width: `${r.rating * 10}%`,
                  background: r.rating >= 8.5 ? 'var(--green)' : r.rating >= 6.5 ? 'var(--blue)' : 'var(--text-1)'
                }} /></div>
                    <b style={{
                width: 32,
                textAlign: 'right'
              }}>{r.rating}</b>
                  </div>)}
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
              <h2 className="section-title">Race Narrative</h2>
              <button className="btn btn--ghost" onClick={loadNarrative}>{showNarrative ? 'Hide' : 'Read the race report'}</button>
            </div>
            {showNarrative && <div className="narrative-body">
                {(narrative ?? 'Loading…').split('\n\n').map((p, i) => <p key={i}>{p}</p>)}
              </div>}
          </div>
        </div> : <div className="loading"><div className="spinner" /></div>)}
    </div>;
}
