import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDriverStandings, getConstructorStandings, getSeasonRaces, getHighlights, getCurrentYear } from '../lib/api.js';
import TeamBadge from '../components/TeamBadge.jsx';
import HighlightFeed from '../components/HighlightFeed.jsx';
const FLAG = {
  'Australia': '🇦🇺',
  'China': '🇨🇳',
  'Japan': '🇯🇵',
  'United States': '🇺🇸',
  'Canada': '🇨🇦',
  'Monaco': '🇲🇨',
  'Spain': '🇪🇸',
  'Austria': '🇦🇹',
  'United Kingdom': '🇬🇧',
  'Hungary': '🇭🇺',
  'Belgium': '🇧🇪',
  'Netherlands': '🇳🇱',
  'Italy': '🇮🇹',
  'Azerbaijan': '🇦🇿',
  'Singapore': '🇸🇬',
  'Mexico': '🇲🇽',
  'Brazil': '🇧🇷',
  'Qatar': '🇶🇦',
  'United Arab Emirates': '🇦🇪',
  'UAE': '🇦🇪',
  'Saudi Arabia': '🇸🇦',
  'Bahrain': '🇧🇭',
  'South Africa': '🇿🇦'
};
function StatPill({
  label,
  value,
  accent
}) {
  return <div style={{
    textAlign: 'center'
  }}>
      <div style={{
      fontFamily: "'Orbitron',monospace",
      fontSize: 20,
      fontWeight: 700,
      color: accent || 'var(--text-0)',
      lineHeight: 1
    }}>
        {value}
      </div>
      <div style={{
      fontSize: 9,
      color: 'var(--text-2)',
      textTransform: 'uppercase',
      letterSpacing: '.12em',
      marginTop: 4
    }}>
        {label}
      </div>
    </div>;
}
export default function Home() {
  const [year, setYear] = useState(null);
  const [drivers, setDrivers] = useState([]);
  const [constr, setConstr] = useState([]);
  const [races, setRaces] = useState([]);
  const [highlights, setHighlights] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getCurrentYear().then(y => {
      setYear(y);
      return Promise.all([getDriverStandings(y), getConstructorStandings(y), getSeasonRaces(y), getHighlights(10)]);
    }).then(([d, c, r, h]) => {
      setDrivers(d);
      setConstr(c);
      setRaces(r);
      setHighlights(h.highlights ?? []);
    }).catch(console.error).finally(() => setLoading(false));
  }, []);
  const leader = drivers[0];
  const p2 = drivers[1];
  const recentRace = [...races].reverse().find(r => r.winner);
  const nextRace = races.find(r => !r.winner && !r.is_extrapolated);
  const simulated = races.filter(r => r.winner && r.result_origin === 'simulation').length;
  const completed = races.filter(r => r.winner && r.result_origin === 'real').length;
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  return <div style={{
    maxWidth: 1200
  }}>

      {}
      {leader && <div className="card card--hero" style={{
      marginBottom: 14,
      borderLeft: `3px solid ${leader.team_color || 'var(--red)'}`,
      background: leader.team_color ? `linear-gradient(135deg, var(--bg-2) 0%, ${leader.team_color}0a 100%)` : 'var(--bg-2)'
    }}>
          <div className="section-title" style={{
        marginBottom: 20
      }}>Championship Leader — {year}</div>
          <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 40,
        flexWrap: 'wrap'
      }}>

            {}
            <div style={{
          minWidth: 160
        }}>
              <Link to={`/driver/${leader.id}`} style={{
            fontFamily: "'Orbitron',monospace",
            fontSize: 24,
            fontWeight: 900,
            color: 'var(--text-0)',
            display: 'block',
            marginBottom: 10,
            lineHeight: 1.1
          }}>
                {leader.name}
              </Link>
              <TeamBadge color={leader.team_color} name={leader.team} size="md" />
            </div>

            {}
            <div>
              <div style={{
            fontFamily: "'Orbitron',monospace",
            fontSize: 56,
            fontWeight: 900,
            color: leader.team_color || 'var(--red)',
            lineHeight: 1
          }}>
                {leader.points}
              </div>
              <div style={{
            fontSize: 9,
            color: 'var(--text-2)',
            letterSpacing: '.16em',
            textTransform: 'uppercase',
            marginTop: 6
          }}>
                Points
              </div>
            </div>

            {}
            {p2 && <div style={{
          borderLeft: '1px solid var(--border)',
          paddingLeft: 32
        }}>
                <div style={{
            fontSize: 9,
            color: 'var(--text-2)',
            letterSpacing: '.12em',
            textTransform: 'uppercase',
            marginBottom: 6
          }}>
                  Gap to P2
                </div>
                <div style={{
            fontFamily: "'Orbitron',monospace",
            fontSize: 24,
            fontWeight: 700,
            color: 'var(--text-0)'
          }}>
                  +{leader.points - p2.points}
                </div>
                <Link to={`/driver/${p2.id}`} style={{
            fontSize: 11,
            color: 'var(--text-1)',
            marginTop: 4,
            display: 'block'
          }}>
                  {p2.name}
                </Link>
              </div>}

            {}
            <div style={{
          display: 'flex',
          gap: 28,
          marginLeft: 'auto',
          flexWrap: 'wrap'
        }}>
              <StatPill label="Wins" value={leader.wins} accent="var(--text-0)" />
              <StatPill label="Podiums" value={leader.podiums} />
              <StatPill label="DNFs" value={leader.dnfs} />
            </div>
          </div>
        </div>}

      {}
      {simulated > 0 && <div className="info-banner">
          <span className="badge badge--extrapolated">SIMULATED</span>
          <span>
            {completed} real races · {races.filter(r => r.winner && r.result_origin === 'played').length} played · {simulated} simulated
          </span>
          <Link to={`/season/${year}`} className="nav-link" style={{
        marginLeft: 'auto',
        flexShrink: 0
      }}>
            View season →
          </Link>
        </div>}

      {}
      <div className="home-grid" style={{
      marginBottom: 14
    }}>

        {}
        <div className="card">
          <div className="section-title">Last Race</div>
          {recentRace ? <>
              <div style={{
            display: 'flex',
            gap: 10,
            marginBottom: 14,
            alignItems: 'flex-start'
          }}>
                <span style={{
              fontSize: 20,
              lineHeight: 1,
              marginTop: 2
            }}>
                  {FLAG[recentRace.country] ?? '🏁'}
                </span>
                <div>
                  <div style={{
                fontWeight: 700,
                fontSize: 13
              }}>{recentRace.race_name}</div>
                  <div style={{
                fontSize: 10,
                color: 'var(--text-2)',
                marginTop: 2
              }}>
                    Round {recentRace.round_number}
                    {recentRace.race_date && ` · ${new Date(recentRace.race_date).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'short'
                })}`}
                  </div>
                </div>
              </div>
              <div className="podium">
                {[{
              label: 'P2',
              name: recentRace.p2_driver,
              cls: 'podium-p2'
            }, {
              label: 'P1',
              name: recentRace.winner,
              cls: 'podium-p1'
            }, {
              label: 'P3',
              name: recentRace.p3_driver,
              cls: 'podium-p3'
            }].map(({
              label,
              name,
              cls
            }) => <div key={label} className={`podium-place ${cls}`}>
                    <div className="podium-label">{label}</div>
                    <div className="podium-name">{name?.split(' ').pop() ?? '—'}</div>
                  </div>)}
              </div>
              <Link to={`/race/${recentRace.id}`} className="btn btn--ghost" style={{
            width: '100%',
            justifyContent: 'center',
            marginTop: 12,
            fontSize: 11
          }}>
                Full classification →
              </Link>
            </> : <p className="muted" style={{
          fontSize: 12
        }}>No races completed.</p>}
        </div>

        {}
        <div className="card">
          <div className="section-title">Next Race</div>
          {nextRace ? <div>
              <div style={{
            display: 'flex',
            gap: 10,
            marginBottom: 12,
            alignItems: 'flex-start'
          }}>
                <span style={{
              fontSize: 20,
              lineHeight: 1,
              marginTop: 2
            }}>
                  {FLAG[nextRace.country] ?? '🏁'}
                </span>
                <div>
                  <div style={{
                fontWeight: 700,
                fontSize: 13
              }}>{nextRace.race_name}</div>
                  <div style={{
                fontSize: 10,
                color: 'var(--text-2)',
                marginTop: 2
              }}>
                    {nextRace.city}, {nextRace.country}
                  </div>
                </div>
              </div>
              {nextRace.race_date && <div style={{
            fontFamily: "'Orbitron',monospace",
            fontSize: 11,
            color: 'var(--text-1)',
            marginBottom: 10
          }}>
                  {new Date(nextRace.race_date).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'long',
              year: 'numeric'
            })}
                </div>}
              {nextRace.is_sprint_weekend && <span className="badge badge--sprint" style={{
            marginBottom: 12
          }}>SPRINT WEEKEND</span>}
              <Link to={`/race/${nextRace.id}`} className="btn btn--ghost" style={{
            width: '100%',
            justifyContent: 'center',
            marginTop: 12,
            fontSize: 11
          }}>
                Race preview →
              </Link>
            </div> : <p className="muted" style={{
          fontSize: 12
        }}>Season complete.</p>}
        </div>

        {}
        <div className="card">
          <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16
        }}>
            <div className="section-title" style={{
            marginBottom: 0
          }}>Constructors</div>
            <Link to="/standings" className="nav-link">Full →</Link>
          </div>
          {constr.slice(0, 6).map((t, i) => <div key={t.id} style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '7px 0',
          borderBottom: i < 5 ? '1px solid var(--border)' : 'none'
        }}>
              <span style={{
            fontFamily: "'Orbitron',monospace",
            fontSize: 9,
            color: 'var(--text-2)',
            width: 14,
            flexShrink: 0
          }}>
                {i + 1}
              </span>
              <span style={{
            width: 2,
            height: 16,
            borderRadius: 1,
            background: t.color_primary || '#666',
            flexShrink: 0
          }} />
              <Link to={`/team/${t.id}`} style={{
            flex: 1,
            fontSize: 12,
            fontWeight: 600
          }}>
                {t.name}
              </Link>
              <span style={{
            fontFamily: "'Orbitron',monospace",
            fontSize: 12,
            fontWeight: 700,
            color: 'var(--text-0)'
          }}>
                {t.points}
              </span>
            </div>)}
          <Link to="/standings?tab=constructors" className="nav-link" style={{
          marginTop: 12,
          fontSize: 10
        }}>
            All teams →
          </Link>
        </div>
      </div>

      {}
      <div className="two-col">

        {}
        <div className="card">
          <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16
        }}>
            <div className="section-title" style={{
            marginBottom: 0
          }}>Driver Standings</div>
            <Link to="/standings" className="nav-link">Full →</Link>
          </div>
          <div style={{
          maxHeight: 520,
          overflowY: 'auto'
        }}>
            <table className="grid-table">
              <thead>
                <tr>
                  <th style={{
                  width: 40
                }}>Pos</th>
                  <th>Driver</th>
                  <th>Team</th>
                  <th className="num">Pts</th>
                  <th className="num">W</th>
                </tr>
              </thead>
              <tbody>
                {drivers.map(d => <tr key={d.id}>
                    <td>
                      <span className={`pos-chip${d.position <= 3 ? ` pos-chip--${d.position}` : ''}`}>
                        {d.position}
                      </span>
                    </td>
                    <td>
                      <Link to={`/driver/${d.id}`} className="link" style={{
                    textDecoration: 'none',
                    fontWeight: 600
                  }}>
                        {d.short_name || d.name}
                      </Link>
                    </td>
                    <td>
                      <TeamBadge color={d.team_color} name={d.team} size="sm" />
                    </td>
                    <td className="num pts" style={{
                  color: 'var(--text-0)'
                }}>{d.points}</td>
                    <td className="num" style={{
                  color: 'var(--text-1)'
                }}>{d.wins}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>
        </div>

        {}
        <div className="card">
          <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16
        }}>
            <div className="section-title" style={{
            marginBottom: 0
          }}>Highlights</div>
            <Link to="/crazy-stats" className="nav-link">All →</Link>
          </div>
          {highlights.length > 0 ? <HighlightFeed highlights={highlights} /> : <div style={{
          padding: '24px 0',
          textAlign: 'center'
        }}>
                <p className="muted" style={{
            fontSize: 12
          }}>No highlights yet.</p>
                <p style={{
            fontSize: 11,
            color: 'var(--text-2)',
            marginTop: 6
          }}>
                  Enter real race results to generate milestone moments.
                </p>
              </div>}
        </div>
      </div>
    </div>;
}
