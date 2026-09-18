import HistoricalRace from '../components/HistoricalRace.jsx';
import RaceTelemetry from '../components/RaceTelemetry.jsx';
import RacePredictions from '../components/RacePredictions.jsx';
import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getRaceWeekend, getRaceResults, getRaceNarrative, generateRaceNarrative, regenerateHighlights, lockRace, getRaceTelemetry, getRacePrediction } from '../lib/api.js';
import TrackMap from '../components/TrackMap.jsx';
import PodiumPrediction from '../components/PodiumPrediction.jsx';
import RaceResultTable from '../components/RaceResultTable.jsx';
import RaceBroadcast from '../components/RaceBroadcast.jsx';
function NarrativeBody({
  text
}) {
  if (!text) return null;
  const paragraphs = text.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  return <div style={{
    lineHeight: 1.75,
    fontSize: '0.9rem',
    color: 'var(--text-1)'
  }}>
      {paragraphs.map((para, i) => {
      const isRadio = /^\[.+,\s*Radio\]:/i.test(para);
      if (isRadio) {
        return <blockquote key={i} style={{
          borderLeft: '3px solid var(--accent)',
          margin: '12px 0',
          paddingLeft: 14,
          color: 'var(--text-2)',
          fontStyle: 'italic',
          fontSize: '0.85rem'
        }}>
              {para}
            </blockquote>;
      }
      return <p key={i} style={{
        margin: '0 0 14px'
      }}>
            {para}
          </p>;
    })}
    </div>;
}
function NarrativeSkeleton() {
  return <div style={{
    padding: '8px 0'
  }}>
      <p className="muted" style={{
      fontSize: '0.85rem',
      marginBottom: 16
    }}>
        ✍️ Writing race report…
      </p>
      {[100, 90, 95, 80, 100, 85].map((w, i) => <div key={i} style={{
      height: 13,
      width: `${w}%`,
      background: 'var(--bg-1)',
      borderRadius: 4,
      marginBottom: 10,
      opacity: 0.6,
      animation: 'pulse 1.4s ease-in-out infinite',
      animationDelay: `${i * 0.1}s`
    }} />)}
    </div>;
}
export default function RaceResult() {
  const {
    id
  } = useParams();
  const [weekend, setWeekend] = useState(null);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [narrative, setNarrative] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [toast, setToast] = useState(null);
  const [showDebug, setShowDebug] = useState(false);
  const [debugPrompt, setDebugPrompt] = useState(null);
  const [locking, setLocking] = useState(false);
  const [telemetry, setTelemetry] = useState(null);
  const [prediction, setPrediction] = useState(null);
  const showToast = msg => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };
  const loadNarrative = () => getRaceNarrative(id).then(n => setNarrative(n)).catch(() => {});
  useEffect(() => {
    Promise.all([getRaceWeekend(id), getRaceResults(id)]).then(([w, r]) => {
      setWeekend(w);
      setResults(r);
      loadNarrative();
    }).catch(console.error).finally(() => setLoading(false));
    getRacePrediction(id).then(setPrediction).catch(() => setPrediction(null));
    getRaceTelemetry(id).then(setTelemetry).catch(() => setTelemetry(null));
  }, [id]);
  const handleLock = async () => {
    setLocking(true);
    try {
      await lockRace(weekend.season_year, id, true);
      showToast('Result locked — saved safely as part of your simulation.');
      const w = await getRaceWeekend(id);
      setWeekend(w);
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setLocking(false);
    }
  };
  const handleUnlock = async () => {
    setLocking(true);
    try {
      await lockRace(weekend.season_year, id, false);
      showToast('Result unlocked for editing. Its origin is unchanged.');
      const w = await getRaceWeekend(id);
      setWeekend(w);
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setLocking(false);
    }
  };
  const handleGenerate = async () => {
    setGenerating(true);
    setDebugPrompt(null);
    try {
      const result = await generateRaceNarrative(id, showDebug);
      setNarrative(result);
      if (result.debug_prompt) setDebugPrompt(result.debug_prompt);
      showToast('Race report generated!');
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setGenerating(false);
    }
  };
  const handleRegenHighlights = async () => {
    try {
      await regenerateHighlights(id);
      showToast('Highlights regenerated!');
    } catch (e) {
      showToast(`Error: ${e.message}`);
    }
  };
  if (weekend?.result_origin === 'real') return <HistoricalRace key={id} id={id} />;
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (!weekend) return <p className="muted">Race weekend not found.</p>;
  const race = results.filter(r => !r.session_type || r.session_type === 'race');
  const sprint = results.filter(r => r.session_type === 'sprint');
  const hasNarrative = !!narrative?.narrative;
  const isSimulated = weekend.result_origin === 'simulation';
  const isLocked = !!weekend.result_locked;
  return <div>
      {toast && <div className="toast toast--active">{toast}</div>}

      <div className="page-header">
        <div>
          <span className="muted" style={{
          fontSize: '0.8rem'
        }}>
            <Link to={`/season/${weekend.season_year}`} className="link">{weekend.season_year} Season</Link> / Round {weekend.round_number}
          </span>
          <h1 className="page-title">{weekend.race_name}</h1>
          <p className="muted">
            {weekend.city}, {weekend.country}
            {weekend.race_date && ` · ${new Date(weekend.race_date).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
          })}`}
          </p>
        </div>
        <div style={{
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap',
        alignItems: 'center'
      }}>
          {weekend.is_sprint_weekend ? <span className="badge badge--sprint">SPRINT WEEKEND</span> : null}
          {weekend.result_origin === 'played' && <span className="origin-chip played">PLAYED IN GAME</span>}{isSimulated ? <span className="badge badge--extrapolated">SIMULATED</span> : null}
          {isLocked ? <span className="badge" style={{
          borderColor: 'rgba(0,212,160,.35)',
          color: 'var(--green)'
        }}>🔒 LOCKED</span> : null}
          {isSimulated && <button className="btn btn--primary" onClick={handleLock} disabled={locking} style={{
          fontSize: '0.78rem'
        }} title="Save this simulation result and protect it from clearing or re-simulation.">
              {locking ? 'Locking…' : '🔒 Lock this result'}
            </button>}
          {isLocked && <button className="btn btn--ghost" onClick={handleUnlock} disabled={locking} style={{
          fontSize: '0.78rem'
        }} title="Unlock for editing while keeping its real, played or simulated origin.">
              {locking ? '…' : 'Unlock'}
            </button>}
        </div>
      </div>

      {}
      {race.length > 0 && (() => {
      const p1 = race.find(r => (r.finishing_position ?? r.position) === 1);
      const p2 = race.find(r => (r.finishing_position ?? r.position) === 2);
      const p3 = race.find(r => (r.finishing_position ?? r.position) === 3);
      return <div className="podium" style={{
        marginBottom: 24
      }}>
            {[{
          label: 'P2',
          d: p2
        }, {
          label: 'P1',
          d: p1
        }, {
          label: 'P3',
          d: p3
        }].map(({
          label,
          d
        }) => <div key={label} className={`podium-place podium-${label.toLowerCase()}`}>
                <div className="podium-label">{label}</div>
                <div className="podium-name">
                  {d ? <Link to={`/driver/${d.driver_id}`} className="link">{d.driver_name ?? d.driver}</Link> : '—'}
                </div>
                {(d?.team_name ?? d?.team) && <div className="podium-team muted">{d.team_name ?? d.team}</div>}
              </div>)}
          </div>;
    })()}

      {}
      {false && telemetry && <div className="card">
          <h2 className="section-title" style={{
        marginBottom: 2
      }}>🗺️ Race Telemetry <span className="muted" style={{
          fontWeight: 400,
          fontSize: 12
        }}>· what happened, sector by sector</span></h2>
          <TrackMap telemetry={telemetry} />
        </div>}

      {}
      <RacePredictions weekendId={id} /><RaceTelemetry raceId={id} />

      {}
      <section className="card">
        <h2 className="section-title">Race Result</h2>
        <RaceResultTable results={race} />
      </section>

      {}
      {race.length > 0 && <RaceBroadcast raceId={id} results={race} />}

      {}
      {sprint.length > 0 && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">Sprint Result</h2>
          <RaceResultTable results={sprint} />
        </section>}

      {}
      {<section className="card" style={{
      marginTop: 16
    }}>
          <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: hasNarrative ? 16 : 8,
        flexWrap: 'wrap',
        gap: 8
      }}>
            <h2 className="section-title" style={{
          margin: 0
        }}>Race Report</h2>
            <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10
        }}>
              {}
              <label style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            fontSize: '0.72rem',
            color: 'var(--text-2)',
            cursor: 'pointer'
          }}>
                <input type="checkbox" checked={showDebug} onChange={e => setShowDebug(e.target.checked)} style={{
              width: 12,
              height: 12
            }} />
                Debug prompt
              </label>
              {generating ? <span className="muted" style={{
            fontSize: '0.8rem'
          }}>Writing…</span> : <button className={hasNarrative ? 'btn btn--ghost' : 'btn btn--primary'} onClick={handleGenerate} disabled={generating} style={{
            fontSize: '0.8rem'
          }}>
                  {hasNarrative ? '↺ Regenerate' : '✦ Generate Race Report'}
                </button>}
            </div>
          </div>

          {generating && <NarrativeSkeleton />}

          {!generating && hasNarrative && <>
              <NarrativeBody text={narrative.narrative} />
              <p style={{
          fontSize: '0.7rem',
          color: 'var(--text-2)',
          marginTop: 12,
          marginBottom: 0
        }}>
                {narrative.generated_by === 'local-correction' ? 'Revised from race notes and saved results · Grid26' : 'Grid26 race report'}
              </p>
            </>}

          {!generating && !hasNarrative && <p className="muted" style={{
        fontSize: '0.85rem'
      }}>
              No race report yet. Click Generate Race Report to create one with Groq.
            </p>}

          {}
          {debugPrompt && <details style={{
        marginTop: 16
      }}>
              <summary style={{
          fontSize: '0.75rem',
          color: 'var(--text-2)',
          cursor: 'pointer'
        }}>
                Show raw prompt sent to Groq ({debugPrompt.length} chars)
              </summary>
              <pre style={{
          marginTop: 8,
          padding: 12,
          background: 'var(--bg-0)',
          border: '1px solid var(--border)',
          borderRadius: 4,
          fontSize: '0.7rem',
          color: 'var(--text-2)',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          maxHeight: 400,
          overflow: 'auto'
        }}>
                {debugPrompt}
              </pre>
            </details>}
        </section>}

      {}
      {weekend.circuit_name && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">Circuit</h2>
          <p>{weekend.circuit_name}</p>
          {weekend.circuit_length_km && <p className="muted">{weekend.circuit_length_km} km per lap</p>}
        </section>}

      {}
      <div style={{
      marginTop: 16,
      display: 'flex',
      justifyContent: 'flex-end'
    }}>
        <button className="btn btn--ghost" onClick={handleRegenHighlights} title="Re-scan rule-based highlights">
          🔄 Refresh highlights
        </button>
      </div>
    </div>;
}
