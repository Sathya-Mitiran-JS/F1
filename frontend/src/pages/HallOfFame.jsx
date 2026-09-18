import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getHallOfFame, getLegendaryRaces, getHofFull } from '../lib/api.js';
export default function HallOfFame() {
  const [hof, setHof] = useState(null);
  const [legendary, setLegendary] = useState([]);
  const [full, setFull] = useState(null);
  useEffect(() => {
    getHallOfFame().then(setHof).catch(console.error);
    getLegendaryRaces().then(setLegendary).catch(console.error);
    getHofFull().then(setFull).catch(console.error);
  }, []);
  if (!hof) return <div className="loading"><div className="spinner" /></div>;
  return <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">🏛 Hall of Fame</h1>
          <p className="muted">The immortals of the Grid26 universe — and the races nobody will forget.</p>
        </div>
      </div>

      {}
      {hof.criteria?.length > 0 && <div className="card" style={{
      borderColor: 'rgba(245,197,24,.22)',
      background: 'rgba(245,197,24,.03)'
    }}>
          <h2 className="section-title" style={{
        color: 'var(--yellow)'
      }}>Induction Criteria</h2>
          <p className="muted" style={{
        fontSize: 12,
        marginBottom: 8
      }}>
            A driver is inducted automatically the moment they clear <b>any one</b> of these bars:
          </p>
          <div style={{
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap'
      }}>
            {hof.criteria.map((c, i) => <span key={i} className="trophy-chip trophy-chip--minor" style={{
          borderColor: 'rgba(245,197,24,.3)'
        }}>🎯 {c}</span>)}
          </div>
        </div>}

      <div className="hof-grid">
        {hof.inductees.map(d => <Link key={d.id} to={`/driver/${d.id}`} className="hof-card">
            <div className="hof-stars">{'★'.repeat(Math.min(d.world_championships ?? 0, 8)) || '☆'}</div>
            <div className="hof-name">{d.name}</div>
            <div className="muted" style={{
          fontSize: 11
        }}>{d.nationality} · Inducted {d.inducted_season}</div>
            <div className="hof-stats">
              <span><b>{d.world_championships}</b> titles</span>
              <span><b>{d.total_wins}</b> wins</span>
              <span><b>{d.total_podiums}</b> podiums</span>
              <span><b>{d.total_poles}</b> poles</span>
            </div>
            <p className="hof-citation">{d.citation}</p>
          </Link>)}
      </div>

      {hof.candidates.length > 0 && <div className="card" style={{
      marginTop: 18
    }}>
          <h2 className="section-title">On the Ballot</h2>
          <p className="muted" style={{
        fontSize: 12,
        marginBottom: 10
      }}>Careers building toward the threshold — closest to induction first.</p>
          {hof.candidates.map(c => <div key={c.id} className="ballot-row">
              <Link className="link" style={{
          width: 150,
          flexShrink: 0
        }} to={`/driver/${c.id}`}>{c.name}</Link>
              <div className="ballot-bar">
                <div className="ballot-fill" style={{
            width: `${Math.round((c.progress ?? 0) * 100)}%`
          }} />
              </div>
              <span className="muted" style={{
          fontSize: 11,
          width: 200,
          flexShrink: 0,
          textAlign: 'right'
        }}>
                {Math.round((c.progress ?? 0) * 100)}% · {c.championships ? `${c.championships} title${c.championships > 1 ? 's' : ''}, ` : ''}{c.wins} wins · Legacy {c.legacy}
              </span>
            </div>)}
        </div>}

      {}
      {full?.categories && <div className="weekend-grid" style={{
      marginTop: 22
    }}>
          <div className="card">
            <h2 className="section-title">📜 Legends of History</h2>
            <p className="muted" style={{
          fontSize: 11,
          marginBottom: 8
        }}>Real pre-2026 careers — the standard every Grid26 driver is measured against.</p>
            {full.categories.legends_of_history.map((l, i) => <div key={i} style={{
          padding: '6px 0',
          borderBottom: '1px solid var(--border)'
        }}>
                <b>{l.name}</b> <span className="muted" style={{
            fontSize: 11
          }}>({l.era})</span>
                <span style={{
            float: 'right',
            fontSize: 12
          }}>{l.championships}× WC · {l.wins} wins</span>
                <div className="muted" style={{
            fontSize: 11
          }}>{l.note}</div>
              </div>)}
          </div>
          <div>
            <div className="card">
              <h2 className="section-title">⏱ Qualifying Masters</h2>
              {full.categories.qualifying_masters.map((q, i) => <div key={i} style={{
            padding: '3px 0',
            fontSize: 13
          }}>
                  {i + 1}. <Link className="link" to={`/driver/${q.id}`}>{q.name}</Link>
                  <span className="muted"> — quali rating {q.rating}</span>
                </div>)}
            </div>
            {full.categories.rain_masters.length > 0 && <div className="card">
                <h2 className="section-title">🌧 Rain Masters</h2>
                {full.categories.rain_masters.map((q, i) => <div key={i} style={{
            padding: '3px 0',
            fontSize: 13
          }}>
                    {i + 1}. <Link className="link" to={`/driver/${q.id}`}>{q.name}</Link>
                    <span className="muted"> — {q.n} wet-race wins</span>
                  </div>)}
              </div>}
            <div className="card">
              <h2 className="section-title">🚀 Comeback Kings</h2>
              {full.categories.comeback_kings.map((q, i) => <div key={i} style={{
            padding: '3px 0',
            fontSize: 13
          }}>
                  {i + 1}. <Link className="link" to={`/driver/${q.id}`}>{q.name}</Link>
                  <span className="muted"> — {q.n} wins from P10+, deepest P{q.best}</span>
                </div>)}
            </div>
            <div className="card">
              <h2 className="section-title">💔 Championship Heartbreaks</h2>
              {full.categories.championship_heartbreaks.map((q, i) => <div key={i} style={{
            padding: '3px 0',
            fontSize: 13
          }}>
                  <Link className="link" to={`/driver/${q.id}`}>{q.name}</Link>
                  <span className="muted"> — runner-up {q.year}, {q.margin} pts short</span>
                </div>)}
            </div>
          </div>
        </div>}

      <h2 className="section-title" style={{
      marginTop: 26
    }}>⚡ Legendary Races Archive</h2>
      <p className="muted" style={{
      fontSize: 12,
      marginBottom: 10
    }}>Every race scored for drama — comebacks, chaos, weather, heartbreak.</p>
      <div className="legendary-list">
        {legendary.map(r => <Link key={r.id} to={`/race/${r.id}`} className="legendary-row">
            <span className="legendary-score">{r.drama_score}</span>
            <div style={{
          flex: 1
        }}>
              <b>{r.year} {r.race_name}</b>
              {r.weather && r.weather !== 'dry' && <span> {r.weather === 'wet' ? '🌧' : '🌦'}</span>}
              <div className="muted" style={{
            fontSize: 11
          }}>{r.reasons.join(' · ')}</div>
            </div>
            <span className="muted" style={{
          fontSize: 11
        }}>🏆 {r.winner}</span>
          </Link>)}
      </div>
    </div>;
}
