import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getGoat, getEras, getSeasonRecords, getRaceRecords, getTopRivalries } from '../lib/api.js';
const TABS = [['goat', 'GOAT Index'], ['eras', 'Era Comparison'], ['seasons', 'Greatest Seasons'], ['races', 'Race Records'], ['rivalries', 'Rivalry Encyclopedia']];
export default function Museum() {
  const [tab, setTab] = useState('goat');
  const [goat, setGoat] = useState(null);
  const [eras, setEras] = useState(null);
  const [seasonRecs, setSeasonRecs] = useState(null);
  const [raceRecs, setRaceRecs] = useState(null);
  const [rivalries, setRivalries] = useState(null);
  const [expanded, setExpanded] = useState(null);
  useEffect(() => {
    if (tab === 'goat' && !goat) getGoat().then(setGoat).catch(console.error);
    if (tab === 'eras' && !eras) getEras().then(setEras).catch(console.error);
    if (tab === 'seasons' && !seasonRecs) getSeasonRecords().then(setSeasonRecs).catch(console.error);
    if (tab === 'races' && !raceRecs) getRaceRecords().then(setRaceRecs).catch(console.error);
    if (tab === 'rivalries' && !rivalries) getTopRivalries().then(setRivalries).catch(console.error);
  }, [tab]);
  const RecordTable = ({
    title,
    rows,
    cols
  }) => <div className="card" style={{
    overflow: 'hidden'
  }}>
      <h2 className="section-title">{title}</h2>
      <div style={{
      overflowX: 'auto'
    }}>
        <table className="grid-table">
          <thead><tr>{cols.map(([, label]) => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>
            {(rows ?? []).map((r, i) => <tr key={i}>
                {cols.map(([fn, label], ci) => <td key={label}>
                    {fn(r, i)}
                    {ci === cols.length - 1 && r.note && <div className="muted" style={{
                fontSize: 10,
                fontStyle: 'italic',
                marginTop: 2
              }}>{r.note}</div>}
                  </td>)}
              </tr>)}
          </tbody>
        </table>
      </div>
    </div>;
  return <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">🏛 The F1 Museum</h1>
          <p className="muted">One continuous history — Fangio to Senna to Schumacher to Hamilton. Every era, one record book.</p>
        </div>
      </div>

      <div className="tabs">
        {TABS.map(([t, label]) => <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{label}</button>)}
      </div>

      {}
      {tab === 'goat' && (goat ? <div>
          <p className="muted" style={{
        fontSize: 12,
        marginBottom: 12
      }}>
            Greatest of all time, computed across the entire timeline: titles, wins, win rate, poles,
            longevity, teammate dominance — with an era-difficulty factor for the short, brutal calendars of the past.
            Click any driver for the full working.
          </p>
          <div className="goat-list">
            {goat.slice(0, 20).map(g => <div key={g.rank} className={`goat-row${g.is_active ? ' goat-row--active' : ''}`} onClick={() => setExpanded(expanded === g.rank ? null : g.rank)}>
                <span className="goat-rank">{g.rank}</span>
                <div style={{
            flex: 1
          }}>
                  <div className="goat-name">
                    {g.driver_id ? <Link className="link" to={`/driver/${g.driver_id}`} onClick={e => e.stopPropagation()}>{g.name}</Link> : g.name}
                    {g.is_active && <span className="badge badge--live" style={{
                marginLeft: 8
              }}>ACTIVE</span>}
                  </div>
                  <div className="muted" style={{
              fontSize: 11
            }}>
                    {g.era} · {g.championships} titles · {g.wins} wins ({g.win_pct}%) · {g.starts} starts
                  </div>
                  {expanded === g.rank && <div className="goat-explain">
                      <b>The working:</b> {g.explanation}
                      {g.note && <div className="muted" style={{
                marginTop: 4
              }}>{g.note}</div>}
                    </div>}
                </div>
                <span className="goat-score">{g.goat_score}</span>
              </div>)}
          </div>
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'eras' && (eras ? <div className="weekend-grid">
          {eras.map(e => <div key={e.era} className="card">
              <h2 className="section-title">{e.era}</h2>
              <table className="grid-table">
                <thead><tr><th>Driver</th><th className="num">WC</th><th className="num">Wins</th><th className="num">Win %</th></tr></thead>
                <tbody>
                  {e.drivers.map((d, i) => <tr key={i}>
                      <td>{d.driver_id ? <Link className="link" to={`/driver/${d.driver_id}`}>{d.name}</Link> : d.name}</td>
                      <td className="num pts">{d.championships}</td>
                      <td className="num">{d.wins}</td>
                      <td className="num">{d.win_pct}%</td>
                    </tr>)}
                </tbody>
              </table>
            </div>)}
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'seasons' && (seasonRecs ? <div className="weekend-grid">
          <RecordTable title="Most Dominant Championships" rows={seasonRecs.dominant_championships} cols={[[r => r.year, 'Year'], [r => r.champion, 'Champion'], [r => r.runner_up, 'Runner-up'], [r => <b className="pts">{r.margin}</b>, 'Margin']]} />
          <RecordTable title="Closest Championships" rows={seasonRecs.closest_championships} cols={[[r => r.year, 'Year'], [r => r.champion, 'Champion'], [r => r.runner_up, 'Runner-up'], [r => <b className="pts">{r.margin}</b>, 'Margin']]} />
          <RecordTable title="Highest-Scoring Seasons" rows={seasonRecs.highest_points} cols={[[(r, i) => i + 1, '#'], [r => r.driver, 'Driver'], [r => r.year, 'Year'], [r => <b className="pts">{r.pts}</b>, 'Points'], [r => r.wins, 'Wins']]} />
          <RecordTable title="Most Wins in a Season" rows={seasonRecs.most_wins} cols={[[(r, i) => i + 1, '#'], [r => r.driver, 'Driver'], [r => r.year, 'Year'], [r => <b className="pts">{r.wins}</b>, 'Wins'], [r => r.races, 'Races']]} />
          <RecordTable title="Most Poles in a Season" rows={seasonRecs.most_poles} cols={[[(r, i) => i + 1, '#'], [r => r.driver, 'Driver'], [r => r.year, 'Year'], [r => <b className="pts">{r.poles}</b>, 'Poles']]} />
          <RecordTable title="Biggest Teammate Gaps" rows={seasonRecs.biggest_teammate_gaps} cols={[[r => r.year, 'Year'], [r => r.pair, 'Pairing'], [r => r.team, 'Team'], [r => <b className="pts">{Math.round(r.gap)}</b>, 'Gap']]} />
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'races' && (raceRecs ? <div>
          <div className="weekend-grid">
            <RecordTable title="Greatest Comeback Wins" rows={raceRecs.biggest_comeback_wins} cols={[[(r, i) => i + 1, '#'], [r => r.driver, 'Driver'], [r => `${r.year} ${r.race_name}`, 'Race'], [r => <b className="pts">P{r.gp} → P1</b>, 'From']]} />
            <RecordTable title="Most Positions Gained (any finish)" rows={raceRecs.most_positions_gained} cols={[[(r, i) => i + 1, '#'], [r => r.driver, 'Driver'], [r => `${r.year} ${r.race_name}`, 'Race'], [r => <b className="pts">P{r.gp} → P{r.fp} (+{r.gained})</b>, 'Charge']]} />
            <RecordTable title="Most Chaotic Races (retirements)" rows={raceRecs.most_dnfs} cols={[[(r, i) => i + 1, '#'], [r => `${r.year} ${r.race_name}`, 'Race'], [r => <b className="pts">{r.dnfs} DNFs</b>, 'Attrition']]} />
            {raceRecs.greatest_wet_wins.length > 0 && <RecordTable title="Greatest Wet-Weather Wins" rows={raceRecs.greatest_wet_wins} cols={[[(r, i) => i + 1, '#'], [r => r.driver, 'Driver'], [r => `${r.year} ${r.race_name}`, 'Race'], [r => `P${r.gp} → P1`, 'From']]} />}
            {raceRecs.biggest_upsets.length > 0 && <RecordTable title="Biggest Upset Wins" rows={raceRecs.biggest_upsets} cols={[[(r, i) => i + 1, '#'], [r => r.driver, 'Driver'], [r => `${r.year} ${r.race_name}`, 'Race'], [r => <b>P{r.champ_pos} in standings</b>, 'Season rank']]} />}
          </div>
          <p className="chart-footnote">{raceRecs.note}</p>
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'rivalries' && (rivalries ? <div>
          <p className="muted" style={{
        fontSize: 12,
        marginBottom: 12
      }}>
            The ten defining teammate wars of the Grid26 era — ranked by longevity, closeness, stakes, and stored tension.
          </p>
          {rivalries.map((r, i) => <div key={i} className="card" style={{
        borderLeft: `3px solid ${r.team_color}`
      }}>
              <div style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 10,
          flexWrap: 'wrap'
        }}>
                <span className="goat-rank" style={{
            flexShrink: 0
          }}>{i + 1}</span>
                <b style={{
            fontSize: 15
          }}>
                  <Link className="link" to={`/driver/${r.a.id}`}>{r.a.name}</Link>
                  <span className="muted"> vs </span>
                  <Link className="link" to={`/driver/${r.b.id}`}>{r.b.name}</Link>
                </b>
                <span className="muted" style={{
            fontSize: 11
          }}>
                  {r.team} · {r.seasons[0]}–{r.seasons[r.seasons.length - 1]} · {r.races} races together
                </span>
                <span style={{
            marginLeft: 'auto'
          }} className="badge badge--sprint">Rivalry {r.rivalry_score}</span>
              </div>
              <div style={{
          display: 'flex',
          gap: 18,
          marginTop: 8,
          flexWrap: 'wrap',
          fontSize: 12
        }}>
                <span>Race H2H <b>{r.raceA}–{r.raceB}</b></span>
                <span>Quali H2H <b>{r.qualiA}–{r.qualiB}</b></span>
                <span>Points <b>{Math.round(r.ptsA)}–{Math.round(r.ptsB)}</b></span>
                <span>Garage dominance <b>{r.garage_dominance_score}/100</b> <span className="muted">({r.dominant})</span></span>
                {r.relationship && <span className="muted">
                    tension {r.relationship.tension} · respect {r.relationship.respect} · chemistry {r.relationship.chemistry}
                  </span>}
              </div>
            </div>)}
        </div> : <div className="loading"><div className="spinner" /></div>)}
    </div>;
}
