import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDriverIntel, getDriverStory, regenDriverStory } from '../lib/api.js';
function H2HBar({
  w,
  l
}) {
  const total = w + l || 1;
  return <div style={{
    display: 'flex',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    minWidth: 90,
    background: '#2a3242'
  }}>
      <div style={{
      width: `${w / total * 100}%`,
      background: 'var(--green)'
    }} />
      <div style={{
      width: `${l / total * 100}%`,
      background: 'var(--red)'
    }} />
    </div>;
}
export default function DriverExtras({
  driverId
}) {
  const [intel, setIntel] = useState(null);
  const [story, setStory] = useState(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getDriverIntel(driverId).then(setIntel).catch(() => setIntel(null));
    getDriverStory(driverId).then(r => setStory(r.story)).catch(() => setStory(null));
  }, [driverId]);
  const regen = async () => {
    setBusy(true);
    try {
      const r = await regenDriverStory(driverId);
      setStory(r.story);
    } catch {} finally {
      setBusy(false);
    }
  };
  if (!intel) return null;
  const rs = intel.rivalry_scorecards;
  return <>
      {}
      {rs && (rs.teammates.length > 0 || rs.rivals.length > 0) && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">⚔️ Rivalry Scorecards <span className="muted" style={{
          fontWeight: 400,
          fontSize: 12
        }}>· career head-to-head</span></h2>
          {rs.teammates.length > 0 && <div className="muted" style={{
        fontSize: 11,
        margin: '4px 0 6px'
      }}>Teammates</div>}
          {rs.teammates.map(t => <div key={t.driver_id} className="form-row">
              <Link className="link" to={`/driver/${t.driver_id}`}>{t.name}</Link>
              <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10
        }}>
                <span className="muted" style={{
            fontSize: 11
          }}>{t.races} races</span>
                <b style={{
            color: 'var(--green)'
          }}>{t.wins}</b><H2HBar w={t.wins} l={t.losses} /><b style={{
            color: 'var(--red)'
          }}>{t.losses}</b>
                <span style={{
            fontSize: 11,
            minWidth: 62,
            textAlign: 'right'
          }}>{t.points_margin >= 0 ? '+' : ''}{t.points_margin} pts</span>
              </div>
            </div>)}
          {rs.rivals.length > 0 && <div className="muted" style={{
        fontSize: 11,
        margin: '10px 0 6px'
      }}>Rivals</div>}
          {rs.rivals.map(t => <div key={t.driver_id} className="form-row">
              <Link className="link" to={`/driver/${t.driver_id}`}>{t.name} <span className="muted" style={{
            fontSize: 10
          }}>({t.rel_type})</span></Link>
              <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10
        }}>
                <b style={{
            color: 'var(--green)'
          }}>{t.wins}</b><H2HBar w={t.wins} l={t.losses} /><b style={{
            color: 'var(--red)'
          }}>{t.losses}</b>
              </div>
            </div>)}
        </section>}

      {}
      {intel.contract_history?.contracts?.length > 0 && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">📄 Contract History
            {intel.contract_history.free_agent && <span className="badge badge--live" style={{
          marginLeft: 8,
          fontSize: 9
        }}>FREE AGENT</span>}
          </h2>
          {intel.contract_history.contracts.map((c, i) => <div key={i} className="form-row">
              <div><b>{c.team}</b> <span className="muted" style={{
            fontSize: 11
          }}>· {c.role}</span></div>
              <div style={{
          display: 'flex',
          gap: 10,
          alignItems: 'center'
        }}>
                <span className="muted" style={{
            fontSize: 11
          }}>{c.start_season}–{c.end_season}</span>
                {c.salary_m != null && <span style={{
            fontSize: 11,
            color: 'var(--yellow)'
          }}>${c.salary_m}M/yr</span>}
                <span className={`badge ${c.event === 'terminated' ? 'badge--live' : c.event === 'active' ? 'badge--sprint' : 'badge--locked'}`} style={{
            fontSize: 9
          }}>{c.event}</span>
              </div>
            </div>)}
        </section>}

      {}
      {intel.media_sentiment?.trend?.length > 0 && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">📊 Media Sentiment Trend</h2>
          <div style={{
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap'
      }}>
            {intel.media_sentiment.trend.map(s => <div key={s.season} style={{
          textAlign: 'center',
          minWidth: 58
        }}>
                <div className="muted" style={{
            fontSize: 10
          }}>{s.season}</div>
                <div style={{
            height: 60,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            gap: 2
          }}>
                  <div title={`Popularity ${s.fan_popularity}`} style={{
              width: 8,
              height: `${s.fan_popularity}%`,
              background: 'var(--green)',
              borderRadius: 2
            }} />
                  <div title={`Media positivity ${s.media_positivity}`} style={{
              width: 8,
              height: `${s.media_positivity}%`,
              background: 'var(--accent,#0090ff)',
              borderRadius: 2
            }} />
                </div>
              </div>)}
          </div>
          {intel.media_sentiment.current_verdict && <p className="muted" style={{
        fontSize: 11.5,
        fontStyle: 'italic',
        marginTop: 6
      }}>“{intel.media_sentiment.current_verdict}”</p>}
        </section>}

      {}
      <section className="card" style={{
      marginTop: 16
    }}>
        <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap'
      }}>
          <h2 className="section-title" style={{
          margin: 0
        }}>📖 Career Story · refreshed every five races</h2>
          <button className="btn btn--ghost" style={{
          fontSize: 12
        }} disabled={busy} onClick={regen}>{busy ? '…' : '↺ Regenerate'}</button>
        </div>
        {story === undefined && <p className="muted">Loading…</p>}
        {story === null && <p className="muted" style={{
        fontSize: 12.5
      }}>No career story yet — click Regenerate to build it from saved results.</p>}
        {story && <div style={{
        lineHeight: 1.75,
        fontSize: '0.9rem',
        color: 'var(--text-1)',
        whiteSpace: 'pre-wrap',
        marginTop: 8
      }}>{story}</div>}
      </section>
    </>;
}
