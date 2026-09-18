import { useEffect, useState } from 'react';
import { getTeamProfilePlus } from '../lib/api.js';
const DEPT_COLOR = {
  aero: '#0090ff',
  engineering: '#00d2be',
  strategy: '#ff8700',
  pit_crew: '#9b59b6',
  reliability: '#2ecc71'
};
export default function TeamPlus({
  teamId
}) {
  const [t, setT] = useState(null);
  useEffect(() => {
    getTeamProfilePlus(teamId).then(setT).catch(() => setT(null));
  }, [teamId]);
  if (!t) return null;
  return <>
      {}
      <div className="paddock-two" style={{
      marginTop: 16
    }}>
        {t.staff && <div className="card">
            <h2 className="section-title">👔 The Pit Wall</h2>
            <div className="form-row"><b>{t.staff.principal_name}</b><span className="muted" style={{
            fontSize: 11
          }}>Team Principal · {t.staff.principal_trait}</span></div>
            <div className="form-row"><b>{t.staff.td_name}</b><span className="muted" style={{
            fontSize: 11
          }}>Technical Director · {t.staff.td_trait}</span></div>
          </div>}
        {t.chemistry && <div className="card">
            <h2 className="section-title">🤝 Driver Pairing Chemistry</h2>
            <div className="muted" style={{
          fontSize: 12,
          marginBottom: 6
        }}>{t.chemistry.drivers?.join(' & ')}</div>
            {[['Chemistry', t.chemistry.chemistry, 'var(--green)'], ['Respect', t.chemistry.respect, 'var(--accent,#0090ff)'], ['Tension', t.chemistry.tension, 'var(--red)']].map(([k, v, c]) => <div key={k} className="form-row" style={{
          padding: '2px 0'
        }}>
                <span style={{
            fontSize: 11
          }}>{k}</span>
                <div style={{
            flex: 1,
            marginLeft: 10,
            height: 7,
            background: '#2a3242',
            borderRadius: 3
          }}><div style={{
              width: `${Math.max(0, Math.min(100, v))}%`,
              height: 7,
              background: c,
              borderRadius: 3
            }} /></div>
              </div>)}
            <p className="muted" style={{
          fontSize: 11.5,
          fontStyle: 'italic',
          marginTop: 6
        }}>{t.chemistry.verdict}</p>
          </div>}
      </div>

      {}
      <div className="paddock-two" style={{
      marginTop: 16
    }}>
        <div className="card">
          <h2 className="section-title">🛠️ War Room <span className="muted" style={{
            fontWeight: 400,
            fontSize: 12
          }}>· development allocation</span></h2>
          <div style={{
          display: 'flex',
          height: 22,
          borderRadius: 6,
          overflow: 'hidden',
          marginBottom: 8
        }}>
            {t.war_room?.allocation?.map(a => <div key={a.dept} title={`${a.dept} ${a.pct}%`} style={{
            width: `${a.pct}%`,
            background: DEPT_COLOR[a.dept] || '#888'
          }} />)}
          </div>
          {t.war_room?.allocation?.map(a => <div key={a.dept} className="form-row" style={{
          padding: '2px 0'
        }}>
              <span style={{
            fontSize: 11
          }}><span style={{
              color: DEPT_COLOR[a.dept]
            }}>●</span> {a.dept.replace('_', ' ')}</span>
              <b style={{
            fontSize: 11
          }}>{a.value} <span className="muted">({a.pct}%)</span></b>
            </div>)}
        </div>
        <div className="card">
          <h2 className="section-title">♟️ Strategy Identity</h2>
          <div style={{
          fontSize: 28,
          fontWeight: 900
        }}>{t.strategy_identity?.pit_aggression}<span className="muted" style={{
            fontSize: 13
          }}>/100 aggression</span></div>
          <p style={{
          fontSize: 12.5
        }}>{t.strategy_identity?.identity}</p>
          <p className="muted" style={{
          fontSize: 11
        }}>~{t.strategy_identity?.avg_stops_per_driver} stops/driver</p>
        </div>
      </div>

      {}
      {t.financials && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">💰 Financials</h2>
          <div style={{
        display: 'flex',
        gap: 16,
        flexWrap: 'wrap'
      }}>
            {[['Sponsor revenue', t.financials.sponsor_revenue_m], ['Prize money', t.financials.prize_money_m], ['Total revenue', t.financials.total_revenue_m], ['Driver salaries', t.financials.driver_salary_cost_m]].map(([k, v]) => <div key={k}><div className="muted" style={{
            fontSize: 10,
            textTransform: 'uppercase'
          }}>{k}</div><b style={{
            fontSize: 18,
            color: k === 'Driver salaries' ? 'var(--red)' : 'var(--green)'
          }}>${v}M</b></div>)}
          </div>
          {t.financials.sponsor_tiers?.length > 0 && <div className="muted" style={{
        fontSize: 11,
        marginTop: 8
      }}>Sponsors: {t.financials.sponsor_tiers.map(s => s.tier).join(', ')}</div>}
        </section>}

      {}
      {t.legacy?.timeline?.length > 0 && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">🏆 Legacy Timeline <span className="muted" style={{
          fontWeight: 400,
          fontSize: 12
        }}>· {t.legacy.constructors_titles} constructors' title(s)</span></h2>
          <div style={{
        display: 'flex',
        gap: 4,
        overflowX: 'auto',
        alignItems: 'flex-end',
        height: 90
      }}>
            {t.legacy.timeline.map(s => {
          const max = Math.max(...t.legacy.timeline.map(x => x.points), 1);
          return <div key={s.season} style={{
            textAlign: 'center',
            minWidth: 34
          }} title={`${s.season}: ${s.points} pts, ${s.wins} wins`}>
                  <div style={{
              height: `${s.points / max * 60}px`,
              background: s.champion ? 'var(--yellow)' : 'var(--accent,#0090ff)',
              borderRadius: '3px 3px 0 0'
            }} />
                  <div className="muted" style={{
              fontSize: 9
            }}>{String(s.season).slice(2)}</div>
                  {s.champion && <div style={{
              fontSize: 10
            }}>👑</div>}
                </div>;
        })}
          </div>
        </section>}

      {}
      {t.social?.length > 0 && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">📱 Team Feed</h2>
          {t.social.slice(0, 5).map(p => <div key={p.id} style={{
        padding: '6px 0',
        borderBottom: '1px solid var(--border,#222)'
      }}>
              <div style={{
          fontSize: 12.5
        }}>{p.body}</div>
              <div className="muted" style={{
          fontSize: 10
        }}>❤️ {(p.likes / 1000).toFixed(1)}k · R{p.round_number} {p.season}</div>
            </div>)}
        </section>}
    </>;
}
