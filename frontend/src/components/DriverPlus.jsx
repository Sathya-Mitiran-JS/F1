import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDriverProfilePlus, genDriverPodcast } from '../lib/api.js';
function affinityColor(a) {
  const h = Math.round(a / 100 * 130);
  return `hsl(${h}, 62%, 42%)`;
}
export default function DriverPlus({
  driverId
}) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => getDriverProfilePlus(driverId).then(setD).catch(() => setD(null));
  useEffect(() => {
    load();
  }, [driverId]);
  if (!d) return null;
  const accent = d.theme?.accent || 'var(--red)';
  const podcast = async () => {
    setBusy(true);
    try {
      await genDriverPodcast(driverId);
      await load();
    } catch {} finally {
      setBusy(false);
    }
  };
  return <div style={{
    '--drv-accent': accent
  }}>
      {}
      <section className="card" style={{
      marginTop: 16,
      background: d.theme?.gradient,
      borderColor: accent
    }}>
        <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12
      }}>
          <div>
            <div style={{
            fontSize: 11,
            letterSpacing: 2,
            opacity: 0.85,
            textTransform: 'uppercase'
          }}>Earned signature</div>
            <div style={{
            fontSize: 26,
            fontWeight: 800
          }}>{d.signature?.name ?? '—'}</div>
            <div style={{
            fontSize: 12,
            opacity: 0.9,
            maxWidth: 460
          }}>{d.signature?.blurb}</div>
          </div>
          <div style={{
          textAlign: 'center'
        }}>
            <div style={{
            fontSize: 40,
            fontWeight: 900,
            lineHeight: 1
          }}>{d.legacy?.score}</div>
            <div style={{
            fontSize: 10,
            letterSpacing: 1,
            textTransform: 'uppercase',
            opacity: 0.85
          }}>Legacy Score</div>
          </div>
        </div>
      </section>

      {}
      <div className="paddock-two" style={{
      marginTop: 16
    }}>
        <div className="card">
          <h2 className="section-title">🏛️ Legacy Breakdown</h2>
          {d.legacy && Object.entries(d.legacy.breakdown).map(([k, v]) => {
          const max = Math.max(...Object.values(d.legacy.breakdown), 1);
          return <div key={k} className="form-row" style={{
            padding: '3px 0'
          }}>
                <span style={{
              fontSize: 11,
              textTransform: 'capitalize'
            }}>{k.replace(/_/g, ' ')}</span>
                <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flex: 1,
              marginLeft: 12
            }}>
                  <div style={{
                height: 7,
                background: accent,
                borderRadius: 3,
                width: `${v / max * 100}%`,
                minWidth: v > 0 ? 4 : 0
              }} />
                  <b style={{
                fontSize: 11,
                minWidth: 34,
                textAlign: 'right'
              }}>{v}</b>
                </div>
              </div>;
        })}
        </div>
        <div className="card">
          <h2 className="section-title">🔮 Career Projection</h2>
          <p className="muted" style={{
          fontSize: 12,
          margin: '0 0 8px'
        }}>{d.prediction?.outlook} · age {d.prediction?.age}</p>
          <div style={{
          display: 'flex',
          gap: 10,
          alignItems: 'flex-end',
          height: 80
        }}>
            {d.prediction?.projection?.map(p => <div key={p.season} style={{
            textAlign: 'center',
            flex: 1
          }}>
                <div style={{
              height: `${p.projected_race_pace}%`,
              background: accent,
              borderRadius: '3px 3px 0 0',
              opacity: 0.8
            }} />
                <div className="muted" style={{
              fontSize: 10
            }}>{p.season}</div>
                <b style={{
              fontSize: 11
            }}>{p.projected_race_pace}</b>
              </div>)}
          </div>
          <p className="muted" style={{
          fontSize: 10,
          fontStyle: 'italic',
          marginTop: 6
        }}>{d.prediction?.note}</p>
        </div>
      </div>

      {}
      {d.crossroads?.length > 0 && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">🔀 Career Crossroads</h2>
          <div style={{
        display: 'flex',
        gap: 10,
        overflowX: 'auto',
        paddingBottom: 4
      }}>
            {d.crossroads.map((c, i) => <div key={i} style={{
          minWidth: 180,
          padding: 10,
          borderLeft: `3px solid ${accent}`,
          background: 'var(--surface-2,#161b26)',
          borderRadius: 6
        }}>
                <div style={{
            fontWeight: 800,
            color: accent
          }}>{c.season}</div>
                <div className="muted" style={{
            fontSize: 9,
            textTransform: 'uppercase',
            letterSpacing: 1
          }}>{c.type}</div>
                <div style={{
            fontSize: 12,
            marginTop: 3
          }}>{c.label}</div>
              </div>)}
          </div>
        </section>}

      {}
      {d.affinity?.length > 0 && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">🌡️ Circuit Affinity</h2>
          <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))',
        gap: 6
      }}>
            {d.affinity.map(a => <div key={a.track_id} title={`${a.track}: avg P${a.avg_finish ?? '?'} over ${a.races} race(s)`} style={{
          background: affinityColor(a.affinity),
          borderRadius: 6,
          padding: '8px 6px',
          color: '#fff'
        }}>
                <div style={{
            fontSize: 10,
            fontWeight: 700,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}>{a.track.replace(' Grand Prix', '')}</div>
                <div style={{
            fontSize: 15,
            fontWeight: 900
          }}>{a.avg_finish != null ? 'P' + a.avg_finish : '—'}</div>
                <div style={{
            fontSize: 9,
            opacity: 0.85
          }}>{a.wins}W · {a.races}r</div>
              </div>)}
          </div>
        </section>}

      {}
      {(d.mentor_arcs?.length > 0 || d.offseason?.length > 0) && <div className="paddock-two" style={{
      marginTop: 16
    }}>
          {d.mentor_arcs?.length > 0 && <div className="card">
              <h2 className="section-title">🧑‍🏫 Mentor & Bond Arcs</h2>
              {d.mentor_arcs.map(m => <div key={m.other_id} className="form-row">
                  <Link className="link" to={`/driver/${m.other_id}`}>{m.other_name}</Link>
                  <span className="muted" style={{
            fontSize: 11
          }}>{m.type} · chem {m.chemistry} · since {m.since ?? '—'}</span>
                </div>)}
            </div>}
          {d.offseason?.length > 0 && <div className="card">
              <h2 className="section-title">❄️ Off-Season</h2>
              {d.offseason.slice(0, 3).map((o, i) => <div key={i} style={{
          marginBottom: 8
        }}>
                  <div className="muted" style={{
            fontSize: 10
          }}>Winter {o.season}</div>
                  <div style={{
            fontSize: 12,
            lineHeight: 1.5
          }}>{o.body}</div>
                </div>)}
            </div>}
        </div>}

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
        }}>🎙️ The Interview</h2>
          <button className="btn btn--ghost" style={{
          fontSize: 12
        }} disabled={busy} onClick={podcast}>{busy ? '…' : '＋ New episode'}</button>
        </div>
        {(!d.podcasts || !d.podcasts.length) && <p className="muted" style={{
        fontSize: 12
      }}>No episodes yet.</p>}
        {d.podcasts?.[0] && d.podcasts[0].qa.map((qa, i) => <div key={i} style={{
        marginTop: 8
      }}>
            <div style={{
          fontSize: 12,
          fontWeight: 600,
          color: accent
        }}>Q: {qa.q}</div>
            <div style={{
          fontSize: 12.5,
          lineHeight: 1.5
        }}>{qa.a}</div>
          </div>)}
      </section>
    </div>;
}
