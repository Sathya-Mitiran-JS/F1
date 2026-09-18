import SeasonAnalytics from '../components/SeasonAnalytics.jsx';
import { useEffect, useState } from 'react';
import { getDriverStandings, getConstructorStandings, getSeasonRaces, getSeasonProgression, getCurrentYear } from '../lib/api.js';
import StandingsTable from '../components/StandingsTable.jsx';
import PointsChart from '../components/PointsChart.jsx';
import FinishDistChart from '../components/FinishDistChart.jsx';
import BumpChart from '../components/BumpChart.jsx';
import TeamSplitChart from '../components/TeamSplitChart.jsx';
import ResultsHeatmap from '../components/ResultsHeatmap.jsx';
import PaceScatter from '../components/PaceScatter.jsx';
import WinShareDonut from '../components/WinShareDonut.jsx';
import PointsSourcesChart from '../components/PointsSourcesChart.jsx';
import PointsLadder from '../components/PointsLadder.jsx';
import DeficitChart from '../components/DeficitChart.jsx';
import SeasonStrip from '../components/SeasonStrip.jsx';
import FormRange from '../components/FormRange.jsx';
import TitleFight from '../components/TitleFight.jsx';
export default function Standings() {
  const [year, setYear] = useState(null);
  const [tab, setTab] = useState('drivers');
  const [drivers, setDrivers] = useState([]);
  const [constructors, setCons] = useState([]);
  const [progression, setProg] = useState(null);
  const [races, setRaces] = useState([]);
  const [round, setRound] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getCurrentYear().then(y => {
      setYear(y);
      getSeasonProgression(y).then(setProg).catch(console.error);
      getSeasonRaces(y).then(setRaces).catch(console.error);
    });
  }, []);
  useEffect(() => {
    if (!year) return;
    setLoading(true);
    const r = round !== '' ? parseInt(round, 10) : undefined;
    Promise.all([getDriverStandings(year, r), getConstructorStandings(year, r)]).then(([d, c]) => {
      setDrivers(d);
      setCons(c);
    }).catch(console.error).finally(() => setLoading(false));
  }, [year, round]);
  const completedRaces = races.filter(r => r.winner);
  return <div>
      <div className="page-header">
        <h1 className="page-title">{year} Standings</h1>

        {}
        <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10
      }}>
          <label style={{
          fontSize: 11,
          color: 'var(--text-2)',
          whiteSpace: 'nowrap'
        }}>After round:</label>
          <select className="input-field" style={{
          width: 'auto',
          fontSize: 12,
          padding: '6px 10px'
        }} value={round} onChange={e => setRound(e.target.value)}>
            <option value="">Full season</option>
            {completedRaces.map(r => <option key={r.round_number} value={r.round_number}>
                R{r.round_number} — {r.race_name}
              </option>)}
          </select>
        </div>
      </div>

      {}
      <SeasonAnalytics year={year} through={round} />
      <div className="tabs">
        {[['drivers', 'Drivers'], ['constructors', 'Constructors'], ['ladder', 'Points Ladder'], ['titlefight', 'Title Fight'], ['deficit', 'Deficit'], ['strip', 'Season Strip'], ['form', 'Form & Consistency'], ['bump', 'Title Race'], ['chart', 'Points Trend'], ['heatmap', 'Results Grid'], ['scatter', 'Pace Map'], ['winshare', 'Win Share'], ['ptsmix', 'Points Mix'], ['finish', 'Finish Dist'], ['split', 'Team Split']].map(([id, label]) => <button key={id} className={`tab${tab === id ? ' active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>)}
      </div>

      {loading && (tab === 'drivers' || tab === 'constructors') ? <div className="loading"><div className="spinner" /></div> : tab === 'drivers' ? <div className="card">
          <div className="table-wrap">
            <StandingsTable rows={drivers} type="driver" year={year} />
          </div>
        </div> : tab === 'constructors' ? <div className="card">
          <div className="table-wrap">
            <StandingsTable rows={constructors} type="constructor" />
          </div>
        </div> : tab === 'ladder' ? <div className="two-col">
          <div className="card">
            <div className="section-title" style={{
          marginBottom: 4
        }}>Drivers — Points Ladder</div>
            <p className="muted" style={{
          fontSize: 11,
          marginBottom: 12
        }}>The championship as it stands{round !== '' ? ` after round ${round}` : ''} — respects the round filter above</p>
            {drivers.length ? <PointsLadder rows={drivers} type="driver" /> : <div className="loading"><div className="spinner" /></div>}
          </div>
          <div className="card">
            <div className="section-title" style={{
          marginBottom: 4
        }}>Constructors — Points Ladder</div>
            <p className="muted" style={{
          fontSize: 11,
          marginBottom: 12
        }}>Both cars combined</p>
            {constructors.length ? <PointsLadder rows={constructors} type="constructor" /> : <div className="loading"><div className="spinner" /></div>}
          </div>
        </div> : tab === 'titlefight' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>Who Can Still Win the Title?</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>Championship probability from the stats engine — form-weighted projection over the remaining rounds</p>
          <TitleFight year={year} />
        </div> : tab === 'deficit' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>Deficit to the Leader</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>How far back everyone sits{round !== '' ? ` after round ${round}` : ''} — dimmed drivers can no longer catch the leader</p>
          {drivers.length ? <DeficitChart rows={drivers} racesRemaining={races.length - completedRaces.length + (round !== '' ? completedRaces.filter(r => r.round_number > parseInt(round, 10)).length : 0)} hasSprints={races.some(r => r.is_sprint_weekend)} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : tab === 'strip' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>The Season, Round by Round</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>Every win and pole as a cell in team colors — streaks jump out as unbroken runs</p>
          {progression ? <SeasonStrip data={progression.progression} drivers={progression.drivers} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : tab === 'form' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>Form &amp; Consistency</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>Each bar spans a driver's best-to-worst finish · short bar near the left = elite and repeatable</p>
          {progression ? <FormRange data={progression.progression} drivers={progression.drivers} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : tab === 'chart' ? <div className="card">
          <div className="section-title">Points Progression</div>
          {progression ? <PointsChart data={progression.progression} drivers={progression.drivers} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : tab === 'bump' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>Championship Position by Round</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>Where each driver sat in the title race after every round · crossings = overtakes in the standings</p>
          {progression ? <BumpChart data={progression.progression} drivers={progression.drivers} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : tab === 'heatmap' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>Season Results Grid</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>Every driver, every round — gold = win, silver = podium, blues = points, ✕ = DNF</p>
          {progression ? <ResultsHeatmap data={progression.progression} drivers={progression.drivers} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : tab === 'scatter' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>Qualifying vs Race Pace</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>Below the dashed line = finishes better than they qualify (racers) · above = Saturday specialists · min 5 races</p>
          {progression ? <PaceScatter data={progression.progression} drivers={progression.drivers} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : tab === 'winshare' ? <div className="two-col">
          <div className="card">
            <div className="section-title" style={{
          marginBottom: 4
        }}>Win Share</div>
            <p className="muted" style={{
          fontSize: 11,
          marginBottom: 12
        }}>Who owns the season's victories</p>
            {progression ? <WinShareDonut data={progression.progression} drivers={progression.drivers} metric="wins" /> : <div className="loading"><div className="spinner" /></div>}
          </div>
          <div className="card">
            <div className="section-title" style={{
          marginBottom: 4
        }}>Podium Share</div>
            <p className="muted" style={{
          fontSize: 11,
          marginBottom: 12
        }}>All top-3 finishes, by driver</p>
            {progression ? <WinShareDonut data={progression.progression} drivers={progression.drivers} metric="podiums" /> : <div className="loading"><div className="spinner" /></div>}
          </div>
        </div> : tab === 'ptsmix' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>Points Mix</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>Where each driver's race points come from — wins, podiums, or grinding out top-10s (sprint points excluded)</p>
          {progression ? <PointsSourcesChart data={progression.progression} drivers={progression.drivers} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : tab === 'split' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>Teammate Points Split</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>Team totals split by driver — solid segment = higher-scoring driver, faded = teammate · hover for names</p>
          {progression ? <TeamSplitChart data={progression.progression} drivers={progression.drivers} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : tab === 'finish' ? <div className="card">
          <div className="section-title" style={{
        marginBottom: 4
      }}>Finish Position Distribution</div>
          <p className="muted" style={{
        fontSize: 11,
        marginBottom: 12
      }}>Top 12 drivers by points · stacked by result category</p>
          {progression ? <FinishDistChart data={progression.progression} drivers={progression.drivers} /> : <div className="loading"><div className="spinner" /></div>}
        </div> : null}
    </div>;
}
