import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getTeam, getTeamStats, getContracts, getUniverseEvents } from '../lib/api.js';
import StatCard from '../components/StatCard.jsx';
import TeamExtras from '../components/TeamExtras.jsx';
import TeamPlus from '../components/TeamPlus.jsx';
function DeptBar({
  label,
  value,
  max = 100
}) {
  const color = value >= 90 ? 'var(--green)' : value >= 80 ? 'var(--blue)' : value >= 70 ? 'var(--yellow)' : 'var(--text-1)';
  return <div className="attr-row">
      <span className="attr-label">{label}</span>
      <div className="attr-bar"><div className="attr-fill" style={{
        width: `${value / max * 100}%`,
        background: color
      }} /></div>
      <b className="attr-val" style={{
      color
    }}>{value}</b>
    </div>;
}
export default function TeamProfile() {
  const {
    id
  } = useParams();
  const [team, setTeam] = useState(null);
  const [hq, setHq] = useState(null);
  const [contracts, setContracts] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getTeam(id).then(setTeam).catch(console.error).finally(() => setLoading(false));
    getTeamStats().then(all => setHq(all.find(t => String(t.id) === String(id)) ?? null)).catch(() => {});
    getContracts().then(all => setContracts(all.filter(c => String(c.team_id) === String(id) && c.status === 'active'))).catch(() => {});
    getUniverseEvents(null, 100).then(all => setEvents(all.filter(e => String(e.team_id) === String(id)).slice(0, 6))).catch(() => {});
  }, [id]);
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (!team) return <p className="muted">Team not found.</p>;
  const ss = team.season_stats;
  const attrs = hq?.attributes;
  return <div>
      <div className="page-header" style={{
      borderLeft: `4px solid ${team.color_primary}`,
      paddingLeft: 16
    }}>
        <div>
          <h1 className="page-title" style={{
          color: team.color_primary
        }}>
            {team.name}
          </h1>
          {team.short_name && <p className="muted">{team.short_name}</p>}
          <p className="muted">
            {team.country}
            {team.founded_year ? ` · Est. ${team.founded_year}` : ''}
            {team.is_fictional ? ' · 🎮 Fictional team' : ''}
          </p>
        </div>
        <div style={{
        width: 48,
        height: 48,
        borderRadius: 6,
        background: `linear-gradient(135deg, ${team.color_primary}, ${team.color_secondary})`
      }} />
      </div>

      {ss && <>
          <h2 className="section-title">{team.current_season} Season</h2>
          <div className="stat-grid">
            <StatCard label="Points" value={ss.points} animate />
            <StatCard label="Wins" value={ss.wins} animate accent={team.color_primary} />
            <StatCard label="Podiums" value={ss.podiums} animate />
            <StatCard label="Poles" value={ss.poles} animate />
            <StatCard label="Fastest Laps" value={ss.fastest_laps} animate />
            <StatCard label="DNFs" value={ss.dnfs} animate />
          </div>
        </>}

      {}
      {team.driver_stats_comparison?.length > 0 && <div className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">Drivers — {team.current_season} comparison</h2>
          <table className="grid-table">
            <thead>
              <tr>
                <th>Driver</th>
                <th className="num">Races</th>
                <th className="num">Pts</th>
                <th className="num">W</th>
                <th className="num">Pod</th>
                <th className="num">Pole</th>
                <th className="num">FL</th>
                <th className="num">DNF</th>
              </tr>
            </thead>
            <tbody>
              {team.driver_stats_comparison.map(d => <tr key={d.id}>
                  <td>
                    <Link to={`/driver/${d.id}`} className="link">{d.name}</Link>
                  </td>
                  <td className="num">{d.races}</td>
                  <td className="num pts">{d.points}</td>
                  <td className="num">{d.wins}</td>
                  <td className="num">{d.podiums}</td>
                  <td className="num">{d.poles}</td>
                  <td className="num">{d.fastest_laps}</td>
                  <td className="num">{d.dnfs}</td>
                </tr>)}
            </tbody>
          </table>
        </div>}

      {}
      {team.drivers?.length > 0 && <div className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">Driver Profiles</h2>
          <div style={{
        display: 'flex',
        gap: 12,
        flexWrap: 'wrap'
      }}>
            {team.drivers.map(d => <Link key={d.id} to={`/driver/${d.id}`} className="driver-chip">
                <span className="driver-num">#{d.number ?? '?'}</span>
                <span>{d.name}</span>
                {d.is_fictional ? ' 🎮' : ''}
              </Link>)}
          </div>
        </div>}

      {}
      {attrs && <div className="weekend-grid" style={{
      marginTop: 16
    }}>
          <div className="card">
            <h2 className="section-title">🏭 Headquarters — Team DNA</h2>
            <DeptBar label="Budget" value={attrs.budget} />
            <DeptBar label="Engineering" value={attrs.engineering} />
            <DeptBar label="Aerodynamics" value={attrs.aero} />
            <DeptBar label="Strategy" value={attrs.strategy} />
            <DeptBar label="Pit Crew" value={attrs.pit_crew} />
            <DeptBar label="Morale" value={attrs.morale} />
            <div className="muted" style={{
          fontSize: 11,
          marginTop: 8
        }}>
              Development points banked: <b>{Math.round(attrs.development_points)}</b>
              {attrs.performance_delta !== 0 && <> · Car trend: <b style={{
              color: attrs.performance_delta < 0 ? 'var(--green)' : 'var(--red)'
            }}>
                  {attrs.performance_delta < 0 ? `+${(-attrs.performance_delta).toFixed(2)} pos gain` : `−${Number(attrs.performance_delta).toFixed(2)} pos loss`}
                </b></>}
            </div>
          </div>

          <div className="card">
            <h2 className="section-title">🔧 Reliability Centre</h2>
            <DeptBar label="Engine" value={attrs.engine_reliability} />
            <DeptBar label="Gearbox" value={attrs.gearbox_reliability} />
            <DeptBar label="Electronics" value={attrs.electronics_reliability} />
            {hq.reliability_pct != null && <p className="muted" style={{
          fontSize: 12,
          marginTop: 8
        }}>
                Historical finish rate: <b>{hq.reliability_pct}%</b> across all Grid26 seasons
              </p>}
            {contracts.length > 0 && <>
                <h3 className="section-title" style={{
            marginTop: 14,
            fontSize: 11
          }}>Active Contracts</h3>
                {contracts.map(c => <div key={c.id} style={{
            fontSize: 12,
            padding: '3px 0'
          }}>
                    <Link className="link" to={`/driver/${c.driver_id}`}>{c.driver_name}</Link>
                    <span className="muted"> — {c.role} until {c.end_season}{c.salary_m ? ` · $${c.salary_m}M/yr` : ''}</span>
                  </div>)}
              </>}
          </div>

          {hq.season_history?.length > 0 && <div className="card">
              <h2 className="section-title">Constructor History</h2>
              <table className="grid-table">
                <thead><tr><th>Season</th><th className="num">Pts</th><th className="num">Wins</th><th className="num">DNFs</th></tr></thead>
                <tbody>
                  {hq.season_history.map(s => <tr key={s.year}>
                      <td>{s.year}</td>
                      <td className="num pts">{Math.round(s.pts)}</td>
                      <td className="num">{s.wins}</td>
                      <td className="num">{s.dnfs}</td>
                    </tr>)}
                </tbody>
              </table>
            </div>}

          {events.length > 0 && <div className="card">
              <h2 className="section-title">📰 Team News</h2>
              {events.map(e => <div key={e.id} style={{
          padding: '5px 0',
          borderBottom: '1px solid var(--border)'
        }}>
                  <b style={{
            fontSize: 13
          }}>{e.headline}</b>
                  {e.detail && <div className="muted" style={{
            fontSize: 11
          }}>{e.detail}</div>}
                </div>)}
            </div>}
        </div>}

      {}
      {team.story && <div className="card" style={{
      marginTop: 16,
      borderLeft: `3px solid ${team.color_primary}`
    }}>
          <h2 className="section-title">The Story of {team.name}</h2>
          {team.story.split('\n\n').map((p, i) => <p key={i} className="profile-text">{p}</p>)}
        </div>}

      {team.about && <div className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">Team Profile</h2>
          <p className="muted">{team.about}</p>
        </div>}

      {}
      <TeamPlus teamId={Number(id)} />
      {}
      <TeamExtras teamId={Number(id)} />
    </div>;
}
