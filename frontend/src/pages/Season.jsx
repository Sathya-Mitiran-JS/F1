import SeasonHistory from '../components/SeasonHistory.jsx';
import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getSeasonRaces, runExtrapolation, getExtrapolationStatus, simulateSingleRace, getSeasonDrivers, clearExtrapolation, getSeasonDocumentary, generateSeasonDocumentary } from '../lib/api.js';
const FLAG = {
  France: '🇫🇷',
  Portugal: '🇵🇹',
  Russia: '🇷🇺',
  Turkey: '🇹🇷',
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
const EMPTY_OPTS = {
  force_winner_id: '',
  force_pole_id: '',
  dark_horse_id: '',
  force_dnf_ids: ['', ''],
  chaos: false,
  wet_race: false,
  reliability_curse_team: '',
  boost_team: '',
  weather_chaos: false,
  legendary_race: false,
  championship_finale: false,
  upset_mode: false,
  reliability_disaster: false,
  underdog_victory: false
};
const DIRECTOR_MODES = [['weather_chaos', '🌦 Weather Chaos', 'Guaranteed wet/mixed conditions with crossover drama.'], ['legendary_race', '⚡ Legendary Race', 'Maximum variance, overtaking rewarded, safety cars likely — an instant classic.'], ['championship_finale', '🏆 Finale Mode', 'Title contenders feel the pressure — clutch factor decides everything.'], ['upset_mode', '🎲 Upset Mode', 'Frontrunners struggle, midfield surges. Expect a strange podium.'], ['reliability_disaster', '💥 Reliability Disaster', 'Grid-wide mechanical carnage — double DNF rates for everyone.'], ['underdog_victory', '🐴 Underdog Victory', 'A random bottom-half driver takes an improbable win.']];
function directorPayload(opts) {
  const o = {
    force_winner_id: opts.force_winner_id ? Number(opts.force_winner_id) : null,
    force_pole_id: opts.force_pole_id ? Number(opts.force_pole_id) : null,
    dark_horse_id: opts.dark_horse_id ? Number(opts.dark_horse_id) : null,
    force_dnf_ids: opts.force_dnf_ids.map(Number).filter(Boolean),
    chaos: opts.chaos,
    wet_race: opts.wet_race,
    reliability_curse_team: opts.reliability_curse_team || null,
    boost_team: opts.boost_team || null,
    weather_chaos: opts.weather_chaos,
    legendary_race: opts.legendary_race,
    championship_finale: opts.championship_finale,
    upset_mode: opts.upset_mode,
    reliability_disaster: opts.reliability_disaster,
    underdog_victory: opts.underdog_victory
  };
  const active = o.force_winner_id || o.force_pole_id || o.dark_horse_id || o.force_dnf_ids.length || o.chaos || o.wet_race || o.reliability_curse_team || o.boost_team || o.weather_chaos || o.legendary_race || o.championship_finale || o.upset_mode || o.reliability_disaster || o.underdog_victory;
  return active ? o : null;
}
export default function Season() {
  const {
    year = '2026'
  } = useParams();
  const [races, setRaces] = useState([]);
  const [status, setStatus] = useState(null);
  const [seasonInfo, setSeasonInfo] = useState(null);
  const [running, setRunning] = useState(false);
  const [simulatingRace, setSimulatingRace] = useState(null);
  const [clearing, setClearing] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const [directorOpen, setDirectorOpen] = useState(false);
  const [directorDrivers, setDirectorDrivers] = useState([]);
  const [directorOpts, setDirectorOpts] = useState(EMPTY_OPTS);
  const [doc, setDoc] = useState(null);
  const [docOpen, setDocOpen] = useState(false);
  const [docBusy, setDocBusy] = useState(false);
  const handleDocumentary = async () => {
    if (docOpen) {
      setDocOpen(false);
      return;
    }
    setDocOpen(true);
    if (doc?.body) return;
    const existing = await getSeasonDocumentary(year).catch(() => null);
    if (existing?.body) {
      setDoc(existing);
      return;
    }
    setDocBusy(true);
    try {
      const generated = await generateSeasonDocumentary(year);
      setDoc(generated);
    } catch (e) {
      setDoc({
        body: null,
        error: e.message
      });
    } finally {
      setDocBusy(false);
    }
  };
  const showToast = (msg, dur = 5000) => {
    setToast(msg);
    setTimeout(() => setToast(null), dur);
  };
  const load = () => {
    Promise.all([getSeasonRaces(year), getExtrapolationStatus(), fetch('/api/seasons').then(r => r.json())]).then(([r, s, seasons]) => {
      setRaces(r);
      setStatus(s);
      const info = seasons.find(s => String(s.year) === String(year));
      setSeasonInfo(info ?? null);
    }).catch(console.error).finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, [year]);
  const openDirector = async () => {
    setDirectorOpen(true);
    if (directorDrivers.length === 0) {
      try {
        const drivers = await getSeasonDrivers(year);
        setDirectorDrivers(drivers);
      } catch {}
    }
  };
  const closeDirector = () => {
    setDirectorOpen(false);
    setDirectorOpts(EMPTY_OPTS);
  };
  const setOpt = (key, val) => setDirectorOpts(o => ({
    ...o,
    [key]: val
  }));
  const setForceDnf = (idx, val) => setDirectorOpts(o => {
    const ids = [...o.force_dnf_ids];
    ids[idx] = val;
    return {
      ...o,
      force_dnf_ids: ids
    };
  });
  const activeOptions = directorPayload(directorOpts);
  const isDirectorActive = directorOpen && !!activeOptions;
  const teams = [...new Set(directorDrivers.map(d => d.team))].sort();
  const handleExtrapolate = async () => {
    setRunning(true);
    try {
      const result = await runExtrapolation(year, activeOptions);
      const badge = isDirectorActive ? ' [Director Mode]' : '';
      const wx = result.wet_races ? ` 🌧 ${result.wet_races} wet race${result.wet_races > 1 ? 's' : ''}.` : '';
      showToast(`Simulated ${result.generated ?? '?'} rounds.${wx}${badge}`);
      load();
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setRunning(false);
    }
  };
  const handleSimulateRace = async raceWeekendId => {
    setSimulatingRace(raceWeekendId);
    try {
      const result = await simulateSingleRace(year, raceWeekendId, activeOptions);
      const wx = result.weather === 'wet' ? ' 🌧 Wet race!' : '';
      showToast(`Simulated: ${result.name} — Winner: ${result.winner ?? '?'}${wx}`);
      load();
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setSimulatingRace(null);
    }
  };
  const handleClear = async () => {
    if (!window.confirm(`Erase all simulated results for ${year}? Real entered results and 🔒 locked results are kept.`)) return;
    setClearing(true);
    try {
      const r = await clearExtrapolation(year);
      showToast(`Cleared ${r.wiped} simulated race(s).`);
      load();
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setClearing(false);
    }
  };
  const handleAdvance = async () => {
    if (!window.confirm(`Lock ${year} as a historical season and start ${Number(year) + 1}?\n\nThis will:\n• Lock ${year} permanently (no more result entry)\n• Seed the ${Number(year) + 1} calendar (24 rounds)\n• Copy the driver grid to ${Number(year) + 1}\n\nThis cannot be undone.`)) return;
    setAdvancing(true);
    try {
      const r = await fetch('/api/seasons/advance', {
        method: 'POST'
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Failed');
      const champMsg = data.champion ? ` ${data.champion.name} is the ${year} World Champion (#${data.champion.number} for ${Number(year) + 1}).` : '';
      showToast(`${Number(year) + 1} season started!${champMsg}`);
      load();
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setAdvancing(false);
    }
  };
  const completed = races.filter(r => r.winner && r.result_origin === 'real');
  const extrapolated = races.filter(r => r.winner && r.result_origin === 'simulation');
  const remaining = races.filter(r => !r.winner);
  const isLocked = seasonInfo?.locked;
  const isCurrent = seasonInfo?.is_current;
  const allDone = remaining.length === 0;
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  return <div>
      {toast && <div className="toast toast--active">{toast}</div>}

      <div className="page-header">
        <div>
          <h1 className="page-title">{year} Season</h1>
          <div style={{
          display: 'flex',
          gap: 8,
          marginTop: 8,
          alignItems: 'center'
        }}>
            <span style={{
            fontSize: 11,
            color: 'var(--text-2)'
          }}>
              {completed.length} real · {races.filter(r => r.winner && r.result_origin === 'played').length} played · {extrapolated.length} simulated · {remaining.length} upcoming
            </span>
            <span className="origin-tag">{Number(year) < 2026 ? 'REAL HISTORY' : Number(year) === 2026 ? 'HISTORY + GAME CAREER' : 'GAME CAREER'}</span>
          </div>
        </div>

        <div style={{
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        flexWrap: 'wrap'
      }}>
          {!isLocked && remaining.length > 0 && <button className="btn btn--primary" onClick={handleExtrapolate} disabled={running}>
              {running ? 'Simulating…' : `Simulate ${remaining.length} remaining`}
              {isDirectorActive && <span className="director-active-dot" title="Director Mode active" />}
            </button>}
          {!isLocked && extrapolated.length > 0 && <button className="btn btn--ghost" onClick={handleExtrapolate} disabled={running} title="Re-run simulation">
              {running ? '…' : 'Re-simulate'}
              {isDirectorActive && <span className="director-active-dot" title="Director Mode active" />}
            </button>}
          {!isLocked && extrapolated.length > 0 && <button className="btn btn--ghost" onClick={handleClear} disabled={clearing} title="Erase all simulated results" style={{
          color: 'var(--danger, #e74c3c)'
        }}>
              {clearing ? '…' : '🗑 Clear sims'}
            </button>}
          {!!isCurrent && allDone && !isLocked && <button className="btn btn--success" onClick={handleAdvance} disabled={advancing}>
              {advancing ? 'Starting…' : `Start ${Number(year) + 1} Season →`}
            </button>}
          {!isLocked && <button className={`btn btn--ghost director-toggle-btn${directorOpen ? ' director-toggle-btn--on' : ''}`} onClick={directorOpen ? closeDirector : openDirector}>
              {directorOpen ? '✕ Director Mode' : '🎬 Director Mode'}
            </button>}
          {Number(year) >= 2026 && (isLocked || allDone) && <button className="btn btn--ghost" onClick={handleDocumentary}>
              {docOpen ? '✕ Documentary' : '📽 Season Documentary'}
            </button>}
        </div>
      </div>

      {}
      {docOpen && <div className="card" style={{
      marginBottom: 16
    }}>
          <h2 className="section-title">📽 {doc?.title ?? `Grid26: The ${year} Season`}</h2>
          {docBusy && <p className="muted">The documentary crew is in the edit suite… (this can take a minute)</p>}
          {doc?.error && <p style={{
        color: 'var(--red)'
      }}>Could not generate: {doc.error}</p>}
          {doc?.body && <div className="narrative-body">
              {doc.body.split('\n\n').map((p, i) => <p key={i}>{p}</p>)}
            </div>}
        </div>}

      {}
      {directorOpen && !isLocked && <div className="director-panel">
          <div className="director-panel__header">
            <span className="director-panel__title">Director Mode</span>
            <span className="director-panel__sub">
              Override simulation outcomes — everything outside your choices still simulates normally
            </span>
          </div>

          <div className="director-grid">
            {}
            <div className="director-field">
              <label className="director-label">Force Race Winner</label>
              <select className="director-select" value={directorOpts.force_winner_id} onChange={e => setOpt('force_winner_id', e.target.value)}>
                <option value="">None</option>
                {directorDrivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <span className="director-hint">This driver wins. All other positions simulate freely.</span>
            </div>

            {}
            <div className="director-field">
              <label className="director-label">Force Pole Position</label>
              <select className="director-select" value={directorOpts.force_pole_id} onChange={e => setOpt('force_pole_id', e.target.value)}>
                <option value="">None</option>
                {directorDrivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <span className="director-hint">This driver starts P1. The race itself still plays out freely.</span>
            </div>

            {}
            <div className="director-field">
              <label className="director-label">Dark Horse Boost</label>
              <select className="director-select" value={directorOpts.dark_horse_id} onChange={e => setOpt('dark_horse_id', e.target.value)}>
                <option value="">None</option>
                {directorDrivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <span className="director-hint">Driver gets a +5 position boost — competes above their expected pace.</span>
            </div>

            {}
            <div className="director-field">
              <label className="director-label">Force DNF — Driver 1</label>
              <select className="director-select" value={directorOpts.force_dnf_ids[0]} onChange={e => setForceDnf(0, e.target.value)}>
                <option value="">None</option>
                {directorDrivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <span className="director-hint">This driver retires from the race.</span>
            </div>

            {}
            <div className="director-field">
              <label className="director-label">Force DNF — Driver 2</label>
              <select className="director-select" value={directorOpts.force_dnf_ids[1]} onChange={e => setForceDnf(1, e.target.value)}>
                <option value="">None</option>
                {directorDrivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <span className="director-hint">Second forced retirement.</span>
            </div>

            {}
            <div className="director-field">
              <label className="director-label">Reliability Curse</label>
              <select className="director-select" value={directorOpts.reliability_curse_team} onChange={e => setOpt('reliability_curse_team', e.target.value)}>
                <option value="">None</option>
                {teams.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <span className="director-hint">This team suffers 3× their normal DNF rate.</span>
            </div>

            {}
            <div className="director-field">
              <label className="director-label">Team Boost</label>
              <select className="director-select" value={directorOpts.boost_team} onChange={e => setOpt('boost_team', e.target.value)}>
                <option value="">None</option>
                {teams.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <span className="director-hint">Both cars gain ~2 positions — a mid-season upgrade lands.</span>
            </div>

            {}
            <div className="director-field">
              <label className="director-label">Wet Race</label>
              <label className="director-chaos-toggle">
                <input type="checkbox" checked={directorOpts.wet_race} onChange={e => setOpt('wet_race', e.target.checked)} />
                <span className="director-chaos-track">
                  <span className="director-chaos-thumb" />
                </span>
                <span className="director-chaos-text">
                  {directorOpts.wet_race ? 'ON — 🌧 rain guaranteed' : 'OFF — ~12% natural chance'}
                </span>
              </label>
              <span className="director-hint">Rain rewards each driver's hidden wet-weather skill and adds variance.</span>
            </div>

            {}
            <div className="director-field director-field--chaos">
              <label className="director-label">Chaos Mode</label>
              <label className="director-chaos-toggle">
                <input type="checkbox" checked={directorOpts.chaos} onChange={e => setOpt('chaos', e.target.checked)} />
                <span className="director-chaos-track">
                  <span className="director-chaos-thumb" />
                </span>
                <span className="director-chaos-text">
                  {directorOpts.chaos ? 'ON — Rain / Safety Car variance (1.8× spread)' : 'OFF'}
                </span>
              </label>
              <span className="director-hint">Dramatically increases position variance and DNF rates for everyone.</span>
            </div>
          </div>

          {}
          <div className="director-panel__header" style={{
        marginTop: 14
      }}>
            <span className="director-panel__title">Race Scripts 2.0</span>
            <span className="director-panel__sub">One-toggle scenarios — stack them with the overrides above</span>
          </div>
          <div className="director-grid">
            {DIRECTOR_MODES.map(([key, label, hint]) => <div className="director-field" key={key}>
                <label className="director-chaos-toggle">
                  <input type="checkbox" checked={directorOpts[key]} onChange={e => setOpt(key, e.target.checked)} />
                  <span className="director-chaos-track">
                    <span className="director-chaos-thumb" />
                  </span>
                  <span className="director-chaos-text" style={{
              fontWeight: 600
            }}>{label}</span>
                </label>
                <span className="director-hint">{hint}</span>
              </div>)}
          </div>

          {isDirectorActive && <div className="director-active-bar">
              Director Mode active
              {directorOpts.force_winner_id && directorDrivers.find(d => String(d.id) === String(directorOpts.force_winner_id)) && ` · Winner: ${directorDrivers.find(d => String(d.id) === String(directorOpts.force_winner_id)).name}`}
              {directorOpts.force_pole_id && directorDrivers.find(d => String(d.id) === String(directorOpts.force_pole_id)) && ` · Pole: ${directorDrivers.find(d => String(d.id) === String(directorOpts.force_pole_id)).name}`}
              {directorOpts.dark_horse_id && directorDrivers.find(d => String(d.id) === String(directorOpts.dark_horse_id)) && ` · Dark Horse: ${directorDrivers.find(d => String(d.id) === String(directorOpts.dark_horse_id)).name}`}
              {directorOpts.force_dnf_ids.some(Boolean) && ` · Forced DNFs: ${directorOpts.force_dnf_ids.filter(Boolean).map(id => directorDrivers.find(d => String(d.id) === String(id))?.name ?? id).join(', ')}`}
              {directorOpts.reliability_curse_team && ` · Curse: ${directorOpts.reliability_curse_team}`}
              {directorOpts.boost_team && ` · Boost: ${directorOpts.boost_team}`}
              {directorOpts.wet_race && ' · 🌧 WET'}
              {directorOpts.chaos && ' · CHAOS'}
            </div>}
        </div>}

      {}
      {!!isLocked && <div className="info-banner" style={{
      borderColor: 'rgba(100,100,180,.2)',
      background: 'rgba(100,100,180,.04)'
    }}>
          <span className="badge badge--locked">Locked</span>
          <span>This season is archived and locked. Each race retains its real, played or simulated origin.</span>
        </div>}

      {}
      <SeasonHistory key={year} year={year} />
      <div className="archive-section-heading"><h2>Race-by-race history</h2><span>{races.length} rounds · open a race for its full classification</span></div>
      <div className="race-grid">
        {races.map(r => {
        const flag = FLAG[r.country] ?? '🏁';
        const done = !!r.winner;
        const sim = r.result_origin === 'simulation' && done;
        const isPending = !done && !sim;
        return <Link key={r.id} to={done || sim ? `/race/${r.id}` : `/weekend/${r.id}`} className={`race-card${sim ? ' race-card--sim' : done ? ' race-card--done' : ''}`} style={done && r.winner_team_color ? {
          '--race-color': r.winner_team_color
        } : {}}>
              {r.result_origin !== 'real' && <span className="race-card__hub-link" title="Race Weekend Hub" onClick={e => {
            e.preventDefault();
            e.stopPropagation();
            window.location.href = `/weekend/${r.id}`;
          }}>📡</span>}
              {isPending && !isLocked && <button className="race-card__sim-btn" onClick={e => {
            e.preventDefault();
            e.stopPropagation();
            handleSimulateRace(r.id);
          }} disabled={simulatingRace !== null} title={isDirectorActive ? 'Simulate (Director Mode active)' : 'Simulate this race'}>
                  {simulatingRace === r.id ? '…' : isDirectorActive ? '🎬' : 'Sim'}
                </button>}
              <div className="race-card__round">R{r.round_number}</div>
              <div className="race-card__flag">{flag}</div>
              <div className="race-card__name">{r.race_name}</div>
              {r.circuit_name && <div className="race-card__circuit">{r.circuit_name}</div>}
              {r.race_date && <div className="race-card__date">
                  {new Date(r.race_date + 'T12:00:00').toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'short'
            })}
                </div>}
              <div style={{
            marginTop: 4,
            display: 'flex',
            gap: 4,
            flexWrap: 'wrap'
          }}>
                {r.is_sprint_weekend ? <span className="badge badge--sprint">SPRINT</span> : null}
                {r.result_origin === 'played' ? <span className="origin-chip played">PLAYED</span> : r.result_origin === 'real' ? <span className="origin-tag origin-real">REAL</span> : <span className="origin-tag origin-sim">{done ? 'SIMULATED' : 'UPCOMING'}</span>}
                {r.result_locked ? <span className="badge" style={{
              borderColor: 'rgba(0,212,160,.35)',
              color: 'var(--green)'
            }}>🔒</span> : null}
              </div>
              {done && r.winner && <div className="race-card__winner">
                  <span className="race-winner-label">WINNER</span> {r.winner}
                </div>}
              {r.p2_driver && <div className="race-podium-detail"><span>02 {r.p2_driver}</span><span>03 {r.p3_driver}</span></div>}
            </Link>;
      })}
      </div>
    </div>;
}
