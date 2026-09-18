import SeasonAnalytics from '../components/SeasonAnalytics.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSeasonStats, getCareerStats, getAllTimeStats, getTeamStats, getCircuitRecords, getSeasons } from '../lib/api.js';
const SECTIONS = [['season', 'Current Season'], ['career', 'Careers'], ['alltime', 'All-Time'], ['teams', 'Teams'], ['circuits', 'Circuit Records']];
export default function StatsHub() {
  const [tab, setTab] = useState('season');
  const [year, setYear] = useState(null);
  const [seasons, setSeasons] = useState([]);
  const [season, setSeason] = useState(null);
  const [careers, setCareers] = useState(null);
  const [alltime, setAlltime] = useState(null);
  const [teams, setTeams] = useState(null);
  const [circuits, setCircuits] = useState(null);
  useEffect(() => {
    getSeasons().then(s => {
      setSeasons(s);
      const cur = s.find(x => x.is_current);
      setYear(cur?.year ?? s[0]?.year);
    });
  }, []);
  useEffect(() => {
    if (year) getSeasonStats(year).then(setSeason).catch(() => setSeason(null));
  }, [year]);
  useEffect(() => {
    if (tab === 'career' && !careers) getCareerStats().then(setCareers).catch(console.error);
    if (tab === 'alltime' && !alltime) getAllTimeStats().then(setAlltime).catch(console.error);
    if (tab === 'teams' && !teams) getTeamStats().then(setTeams).catch(console.error);
    if (tab === 'circuits' && !circuits) getCircuitRecords().then(setCircuits).catch(console.error);
  }, [tab]);
  return <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Statistics Engine</h1>
          <p className="muted">One timeline: real history, Grid26 archives, and the live season.</p>
        </div>
        {tab === 'season' && <select className="director-select" value={year ?? ''} onChange={e => setYear(Number(e.target.value))}>
            {seasons.map(s => <option key={s.year} value={s.year}>{s.year}{s.is_current ? ' (live)' : ''}</option>)}
          </select>}
      </div>

      <SeasonAnalytics year={year} stats />
      <div className="tabs">
        {SECTIONS.map(([t, label]) => <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{label}</button>)}
      </div>

      {}
      {tab === 'season' && (season ? <div className="card">
          <h2 className="section-title">{season.year} — Round {season.completed_rounds} of {season.total_rounds}</h2>
          <div style={{
        overflowX: 'auto'
      }}>
            <table className="grid-table">
              <thead>
                <tr>
                  <th></th><th>Driver</th><th>Team</th>
                  <th className="num">Pts</th><th className="num">W</th><th className="num">Pod</th><th className="num">Pole</th>
                  <th className="num" title="Average grid slot">Avg Grid</th>
                  <th className="num" title="Average finish">Avg Fin</th>
                  <th className="num" title="Net positions gained race day">+/-</th>
                  <th className="num" title="Std deviation of finishes — lower is steadier">Consist.</th>
                  <th className="num" title="Share of team's points">Team %</th>
                  <th className="num" title="Championship probability">Title %</th>
                </tr>
              </thead>
              <tbody>
                {season.drivers.map(d => <tr key={d.id}>
                    <td className="num">{d.position}</td>
                    <td><Link className="link" to={`/driver/${d.id}`}>{d.name}</Link></td>
                    <td style={{
                color: d.team_color
              }}>{d.team}</td>
                    <td className="num pts">{d.points}</td>
                    <td className="num">{d.wins}</td>
                    <td className="num">{d.podiums}</td>
                    <td className="num">{d.poles}</td>
                    <td className="num">{d.avg_grid ?? '—'}</td>
                    <td className="num">{d.avg_finish ?? '—'}</td>
                    <td className="num" style={{
                color: (d.positions_gained ?? 0) > 0 ? 'var(--green)' : (d.positions_gained ?? 0) < 0 ? 'var(--red)' : undefined
              }}>
                      {d.positions_gained > 0 ? `+${d.positions_gained}` : d.positions_gained ?? '—'}
                    </td>
                    <td className="num">{d.consistency_sd ?? '—'}</td>
                    <td className="num">{d.teammate_advantage_pct != null ? `${d.teammate_advantage_pct}%` : '—'}</td>
                    <td className="num" style={{
                fontWeight: d.championship_probability > 20 ? 700 : 400
              }}>
                      {d.championship_probability > 0 ? `${d.championship_probability}%` : '—'}
                    </td>
                  </tr>)}
              </tbody>
            </table>
          </div>
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'career' && (careers ? <div className="card">
          <h2 className="section-title">Career Statistics — full timeline (pre-2026 history + Grid26)</h2>
          <div style={{
        overflowX: 'auto'
      }}>
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Driver</th>
                  <th className="num">Starts</th><th className="num">Wins</th><th className="num">Win %</th>
                  <th className="num">Podiums</th><th className="num">Pod %</th>
                  <th className="num">Poles</th><th className="num">Pole %</th>
                  <th className="num">Pts/Race</th><th className="num">WC</th>
                  <th className="num" title="Longest Grid26 win streak">W-Streak</th>
                  <th className="num" title="Longest Grid26 points streak">P-Streak</th>
                </tr>
              </thead>
              <tbody>
                {careers.map(d => <tr key={d.id} style={{
              opacity: d.retired_season ? 0.55 : 1
            }}>
                    <td>
                      <Link className="link" to={`/driver/${d.id}`}>{d.name}</Link>
                      {d.retired_season && <span className="muted"> (ret. {d.retired_season})</span>}
                    </td>
                    <td className="num">{d.starts}</td>
                    <td className="num pts">{d.wins}</td>
                    <td className="num">{d.win_pct}%</td>
                    <td className="num">{d.podiums}</td>
                    <td className="num">{d.podium_pct}%</td>
                    <td className="num">{d.poles}</td>
                    <td className="num">{d.pole_pct}%</td>
                    <td className="num">{d.points_per_race}</td>
                    <td className="num">{d.championships || ''}</td>
                    <td className="num">{d.longest_win_streak_grid26 || ''}</td>
                    <td className="num">{d.longest_points_streak_grid26 || ''}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'alltime' && (alltime ? <div className="weekend-grid">
          <div className="card">
            <h2 className="section-title">Greatest Drivers of All Time</h2>
            <table className="grid-table">
              <thead><tr><th></th><th>Driver</th><th className="num">WC</th><th className="num">Wins</th><th className="num">Score</th></tr></thead>
              <tbody>
                {alltime.greatest_drivers.map((d, i) => <tr key={d.id}>
                    <td className="num">{i + 1}</td>
                    <td><Link className="link" to={`/driver/${d.id}`}>{d.name}</Link></td>
                    <td className="num">{d.wc}</td>
                    <td className="num">{d.wins}</td>
                    <td className="num pts">{d.greatness}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>

          <div className="card">
            <h2 className="section-title">Best Single Seasons (win rate)</h2>
            <table className="grid-table">
              <thead><tr><th>Driver</th><th className="num">Season</th><th className="num">Win %</th><th>Era</th></tr></thead>
              <tbody>
                {alltime.best_seasons.map((s, i) => <tr key={i}>
                    <td>{s.driver}</td>
                    <td className="num">{s.season}</td>
                    <td className="num pts">{s.win_pct}%</td>
                    <td><span className={`badge ${s.source === 'grid26' ? 'badge--live' : 'badge--locked'}`}>{s.source === 'grid26' ? 'GRID26' : 'HISTORIC'}</span></td>
                  </tr>)}
              </tbody>
            </table>
          </div>

          <div className="card">
            <h2 className="section-title">Biggest Championship Comebacks</h2>
            {alltime.biggest_comebacks.map((c, i) => <div key={i} style={{
          padding: '6px 0',
          borderBottom: '1px solid var(--border)'
        }}>
                <b>{c.driver}</b> <span className="muted">({c.season})</span> — <b style={{
            color: 'var(--green)'
          }}>+{c.recovered ?? c.deficit} pts recovered</b>
                {c.deficit != null && (c.recovered ?? c.deficit) !== c.deficit && <span className="muted" style={{
            fontSize: 11
          }}> (from {c.deficit} down)</span>}
                <div className="muted" style={{
            fontSize: 11
          }}>{c.detail}</div>
              </div>)}
          </div>

          <div className="card">
            <h2 className="section-title">Biggest Title Margins</h2>
            <table className="grid-table">
              <thead><tr><th className="num">Year</th><th>Champion</th><th>Runner-up</th><th className="num">Margin</th></tr></thead>
              <tbody>
                {alltime.biggest_title_margins.map((m, i) => <tr key={i}>
                    <td className="num">{m.season}</td>
                    <td>{m.champion}</td>
                    <td className="muted">{m.runner_up}</td>
                    <td className="num pts">{m.margin}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>

          <div className="card">
            <h2 className="section-title">Most Dominant Seasons (% of max points)</h2>
            {alltime.most_dominant_seasons.map((d, i) => <div key={i} className="rating-row">
                <span style={{
            flex: 1
          }}>{d.driver} <span className="muted">({d.season})</span></span>
                <div className="rating-bar"><div className="rating-fill" style={{
              width: `${d.dominance}%`,
              background: d.source === 'grid26' ? 'var(--green)' : 'var(--blue)'
            }} /></div>
                <b style={{
            width: 48,
            textAlign: 'right'
          }}>{d.dominance}%</b>
              </div>)}
          </div>

          <div className="card">
            <h2 className="section-title">Greatest Teams (Grid26 era)</h2>
            <table className="grid-table">
              <thead><tr><th>Team</th><th className="num">Wins</th><th className="num">Podiums</th><th className="num">Points</th></tr></thead>
              <tbody>
                {alltime.greatest_teams.slice(0, 10).map((t, i) => <tr key={i}>
                    <td style={{
                color: t.team_color
              }}>{t.name}</td>
                    <td className="num pts">{t.wins}</td>
                    <td className="num">{t.podiums}</td>
                    <td className="num">{Math.round(t.pts)}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'teams' && (teams ? <div className="weekend-grid">
          {teams.map(t => <div key={t.id} className="card" style={{
        borderTop: `3px solid ${t.team_color}`
      }}>
              <h2 className="section-title">{t.name}</h2>
              <div className="track-chars">
                <div><span className="muted">Total wins</span><b>{t.total_wins}</b></div>
                <div><span className="muted">Win rate</span><b>{t.win_pct}%</b></div>
                <div><span className="muted">Reliability</span><b>{t.reliability_pct != null ? `${t.reliability_pct}%` : '—'}</b></div>
                <div><span className="muted">Points</span><b>{Math.round(t.total_points)}</b></div>
              </div>
              <table className="grid-table" style={{
          marginTop: 8
        }}>
                <thead><tr><th>Season</th><th className="num">Pts</th><th className="num">Wins</th><th className="num">DNFs</th></tr></thead>
                <tbody>
                  {t.season_history.map(s => <tr key={s.year}>
                      <td>{s.year}</td>
                      <td className="num pts">{Math.round(s.pts)}</td>
                      <td className="num">{s.wins}</td>
                      <td className="num">{s.dnfs}</td>
                    </tr>)}
                </tbody>
              </table>
            </div>)}
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'circuits' && (circuits ? <div className="card">
          <h2 className="section-title">Circuit Records</h2>
          <div style={{
        overflowX: 'auto'
      }}>
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Circuit</th><th className="num">Races</th>
                  <th>Most Wins</th><th>Most Poles</th><th>Last Winner</th><th>Biggest Comeback</th>
                </tr>
              </thead>
              <tbody>
                {circuits.map(c => <tr key={c.id}>
                    <td><b>{c.name}</b><div className="muted" style={{
                  fontSize: 10
                }}>{c.city}, {c.country}</div></td>
                    <td className="num">{c.races_held}</td>
                    <td>{c.most_wins ? `${c.most_wins.name} (${c.most_wins.n})` : '—'}</td>
                    <td>{c.most_poles ? `${c.most_poles.name} (${c.most_poles.n})` : '—'}</td>
                    <td>{c.last_winner ? `${c.last_winner.name} '${String(c.last_winner.year).slice(2)}` : '—'}</td>
                    <td>{c.biggest_comeback && c.biggest_comeback.gained > 0 ? `${c.biggest_comeback.name} +${c.biggest_comeback.gained} (${c.biggest_comeback.year})` : '—'}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>
        </div> : <div className="loading"><div className="spinner" /></div>)}
    </div>;
}
