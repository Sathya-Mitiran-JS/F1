import DriverRaceSocial from '../components/DriverRaceSocial.jsx';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { getDriver, getDriverH2H, getUniverseDriver, getDriverTimeline, getDriverEvolution, getDriverDossier, getDriverSocial, getCurrentYear } from '../lib/api.js';
import StatCard from '../components/StatCard.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import NegotiationModal from '../components/NegotiationModal.jsx';
import DriverExtras from '../components/DriverExtras.jsx';
import DriverPlus from '../components/DriverPlus.jsx';
import DriverInbox from '../components/DriverInbox.jsx';
import H2HPredictor from '../components/H2HPredictor.jsx';
const cleanProfileText = text => String(text ?? '').replace(/<[^>]*>/g, '').trim();
function fmtFollowers(n) {
  n = Number(n || 0);
  return n.toLocaleString();
}
function Sparkline({
  values,
  color = 'var(--green)',
  height = 28,
  invert = false
}) {
  if (!values || values.length < 2) return null;
  const min = Math.min(...values),
    max = Math.max(...values);
  const range = max - min || 1;
  const w = 90,
    step = w / (values.length - 1);
  const y = v => {
    const t = (v - min) / range;
    return height - (invert ? 1 - t : t) * (height - 4) - 2;
  };
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return <svg width={w} height={height} style={{
    display: 'block'
  }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>;
}
function DriverDossier({
  dossier,
  driver,
  fmtFollowers
}) {
  const d = dossier;
  const Panel = ({
    title,
    children
  }) => <div className="dossier-panel">
      <div className="dossier-panel__title">{title}</div>
      {children}
    </div>;
  const fmt$ = m => m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m}M`;
  return <div className="dossier-grid">
      {}
      {d.biggest_comeback && <div className="dossier-panel dossier-panel--feature">
          <div className="dossier-panel__title">🔥 Biggest Championship Comeback</div>
          <div className="dossier-comeback">
            <div className="dossier-comeback__num">
              <b>{d.biggest_comeback.max_deficit}</b><span>pts down</span>
            </div>
            <div className="dossier-comeback__arrow">→</div>
            <div className="dossier-comeback__num">
              <b>{d.biggest_comeback.recovered}</b><span>clawed back</span>
            </div>
            <div className="dossier-comeback__body">
              <div style={{
            fontWeight: 700,
            fontSize: 14
          }}>{d.biggest_comeback.year} Season</div>
              <div className="muted" style={{
            fontSize: 12
          }}>{d.biggest_comeback.detail}.</div>
            </div>
          </div>
        </div>}

      {}
      <Panel title="📱 Social Following">
        <div className="dossier-big">{fmtFollowers(d.follower_trend.current)}</div>
        {d.follower_trend.last_change !== 0 && <div className={`dossier-delta ${d.follower_trend.last_change > 0 ? 'up' : 'down'}`}>
            {d.follower_trend.last_change > 0 ? '▲' : '▼'} {fmtFollowers(Math.abs(d.follower_trend.last_change))} last race
          </div>}
        {d.follower_trend.sparkline?.length > 1 && <Sparkline values={d.follower_trend.sparkline} />}
        {d.follower_trend.reason && <div className="muted" style={{
        fontSize: 10
      }}>{d.follower_trend.reason}</div>}
      </Panel>

      {}
      <Panel title="💰 Estimated Market Value">
        <div className="dossier-big">${d.market_value}M</div>
        <div className="muted" style={{
        fontSize: 10
      }}>pedigree · form · age · fanbase</div>
      </Panel>

      {}
      <Panel title="🎭 Fan Mood">
        <div className="dossier-big" style={{
        fontSize: 30
      }}>{d.fan_mood.emoji}</div>
        <div style={{
        fontSize: 13,
        fontWeight: 600
      }}>{d.fan_mood.label}</div>
      </Panel>

      {}
      {d.next_milestone && <Panel title="🎯 Next Milestone">
          <div className="dossier-big">{d.next_milestone.target} {d.next_milestone.metric}</div>
          <div className="dossier-delta up">{d.next_milestone.remaining} to go</div>
          <div className="dossier-bar"><div className="dossier-bar__fill" style={{
          width: `${Math.round(100 * d.next_milestone.current / d.next_milestone.target)}%`
        }} /></div>
        </Panel>}

      {}
      <Panel title="📊 Career Rates">
        <div className="dossier-rates">
          <div><b>{d.rates.win_pct}%</b><span>win</span></div>
          <div><b>{d.rates.podium_pct}%</b><span>podium</span></div>
          <div><b>{d.rates.pole_pct}%</b><span>pole</span></div>
          <div><b>{d.rates.points_per_race}</b><span>pts/race</span></div>
        </div>
      </Panel>

      {}
      {d.season_positions?.length > 1 && <Panel title="📈 Title Finishes">
          <Sparkline values={d.season_positions.map(s => s.position)} color="var(--blue)" invert />
          <div className="muted" style={{
        fontSize: 10
      }}>
            {d.season_positions.map(s => `'${String(s.year).slice(2)} P${s.position}`).join(' · ')}
          </div>
        </Panel>}

      {}
      {d.top_rival && <Panel title="⚔️ Fiercest Rival">
          <div style={{
        fontSize: 15,
        fontWeight: 700
      }}>{d.top_rival.other_name}</div>
          <div className="dossier-bar" title={`Tension ${d.top_rival.tension}/100`}>
            <div className="dossier-bar__fill" style={{
          width: `${d.top_rival.tension}%`,
          background: 'var(--red)'
        }} />
          </div>
          <div className="muted" style={{
        fontSize: 10
      }}>tension {d.top_rival.tension} · respect {d.top_rival.respect}</div>
        </Panel>}

      {}
      {d.best_circuit && <Panel title="🏁 Happiest Hunting Ground">
          <div style={{
        fontSize: 14,
        fontWeight: 700
      }}>{d.best_circuit.name}</div>
          <div className="muted" style={{
        fontSize: 11
      }}>{d.best_circuit.wins} win{d.best_circuit.wins > 1 ? 's' : ''} · {d.best_circuit.country}</div>
        </Panel>}

      {}
      {d.peak_season && <Panel title="⛰️ Peak Season">
          <div className="dossier-big">{d.peak_season.year}</div>
          <div className="muted" style={{
        fontSize: 11
      }}>P{d.peak_season.position} in the championship</div>
        </Panel>}

      {}
      {d.signature_achievement && <Panel title="🏅 Signature Achievement">
          <div style={{
        fontSize: 14,
        fontWeight: 700
      }}>{d.signature_achievement.label}</div>
          <div className="muted" style={{
        fontSize: 11
      }}>{d.signature_achievement.detail}</div>
        </Panel>}

      {}
      {d.social_post && <Panel title="🐦 Latest Post">
          <div className="dossier-post">"{d.social_post}"</div>
        </Panel>}

      {}
      {d.teammate_h2h && <Panel title="🤜 Teammate Head-to-Head">
          <div className="dossier-big">{d.teammate_h2h.ahead}–{d.teammate_h2h.behind}</div>
          <div className="dossier-bar" title={`${d.teammate_h2h.win_pct}% ahead`}>
            <div className="dossier-bar__fill" style={{
          width: `${d.teammate_h2h.win_pct}%`,
          background: 'var(--green)'
        }} />
          </div>
          <div className="muted" style={{
        fontSize: 10
      }}>beat {d.teammate_h2h.win_pct}% · vs {d.teammate_h2h.teammates.join(', ')}</div>
        </Panel>}

      {}
      {d.saturday_sunday && <Panel title="⏱️ Saturday vs Sunday">
          <div className="dossier-rates">
            <div><b>{d.saturday_sunday.avg_grid}</b><span>avg grid</span></div>
            <div><b>{d.saturday_sunday.avg_finish}</b><span>avg finish</span></div>
            <div><b>{d.saturday_sunday.per_race > 0 ? '+' : ''}{d.saturday_sunday.per_race}</b><span>pos/race</span></div>
          </div>
          <div className="muted" style={{
        fontSize: 10
      }}>{d.saturday_sunday.label}</div>
        </Panel>}

      {}
      {d.wet_record && <Panel title="🌧️ In the Wet">
          <div className="dossier-big">{d.wet_record.wins}W · {d.wet_record.podiums}P</div>
          <div className="muted" style={{
        fontSize: 11
      }}>{d.wet_record.starts} wet start{d.wet_record.starts > 1 ? 's' : ''} · {d.wet_record.win_pct}% wins</div>
        </Panel>}

      {}
      {d.run_in && <Panel title="🏁 Final-Three Form">
          <div className="dossier-big">{d.run_in.wins}W · {d.run_in.podiums}P</div>
          <div className="muted" style={{
        fontSize: 11
      }}>
            last 3 rounds of each season · avg P{d.run_in.avg_finish ?? '–'} over {d.run_in.races} races
          </div>
        </Panel>}

      {}
      {d.streaks && (d.streaks.points_streak > 0 || d.streaks.podium_streak > 0) && <Panel title="🔗 Longest Streaks">
          <div className="dossier-rates">
            <div><b>{d.streaks.points_streak}</b><span>in the points</span></div>
            <div><b>{d.streaks.podium_streak}</b><span>on the podium</span></div>
          </div>
        </Panel>}

      {}
      {d.supremacy && <Panel title="👑 Supremacy">
          <div className="dossier-chips">
            {d.supremacy.grand_slams > 0 && <span className="dossier-chip">🏆 {d.supremacy.grand_slams} grand slam{d.supremacy.grand_slams > 1 ? 's' : ''}</span>}
            {d.supremacy.fastest_laps > 0 && <span className="dossier-chip">⚡ {d.supremacy.fastest_laps} fastest lap{d.supremacy.fastest_laps > 1 ? 's' : ''}</span>}
            {d.supremacy.led_every_lap > 0 && <span className="dossier-chip">🎯 {d.supremacy.led_every_lap} lights-to-flag</span>}
            {d.supremacy.driver_of_day > 0 && <span className="dossier-chip">⭐ {d.supremacy.driver_of_day} Driver of the Day</span>}
          </div>
        </Panel>}

      {}
      {d.circuit_mastery && <Panel title="🏰 Fortress & Nemesis">
          <div style={{
        fontSize: 13,
        fontWeight: 700,
        color: 'var(--green)'
      }}>🏰 {d.circuit_mastery.fortress.name}</div>
          <div className="muted" style={{
        fontSize: 10
      }}>avg P{d.circuit_mastery.fortress.avg_fin} · {d.circuit_mastery.fortress.wins} win{d.circuit_mastery.fortress.wins !== 1 ? 's' : ''}</div>
          {d.circuit_mastery.nemesis && <>
            <div style={{
          fontSize: 13,
          fontWeight: 700,
          color: 'var(--red)',
          marginTop: 6
        }}>💢 {d.circuit_mastery.nemesis.name}</div>
            <div className="muted" style={{
          fontSize: 10
        }}>avg P{d.circuit_mastery.nemesis.avg_fin}</div>
          </>}
        </Panel>}

      {}
      {d.attribute_percentile && <Panel title="🧬 DNA vs the Grid">
          {d.attribute_percentile.top.map(a => <div key={a.attr} className="attr-row" style={{
        marginBottom: 3
      }}>
              <span className="attr-label" style={{
          fontSize: 10
        }}>{a.attr}</span>
              <div className="attr-bar"><div className="attr-fill" style={{
            width: `${a.percentile}%`,
            background: 'var(--blue)'
          }} /></div>
              <b className="attr-val" style={{
          fontSize: 10
        }}>top {100 - a.percentile === 0 ? 1 : 100 - a.percentile}%</b>
            </div>)}
        </Panel>}

      {}
      {d.rivalry_ledger && <Panel title="📒 Rivalry Ledger">
          <div className="dossier-big">{d.rivalry_ledger.me}–{d.rivalry_ledger.them}</div>
          <div className="muted" style={{
        fontSize: 11
      }}>
            {d.rivalry_ledger.verdict === 'ahead' ? 'ahead of' : d.rivalry_ledger.verdict === 'behind' ? 'behind' : 'level with'} {d.rivalry_ledger.rival} over {d.rivalry_ledger.races} races
          </div>
        </Panel>}

      {}
      {d.records_held && <Panel title="📜 All-Time Records Held">
          {d.records_held.map((r, i) => <div key={i} style={{
        fontSize: 12,
        fontWeight: 600,
        marginBottom: 2
      }}>🥇 {r}</div>)}
        </Panel>}

      {}
      {d.earnings && <Panel title="💵 Career Earnings">
          <div className="dossier-big">{fmt$(d.earnings.career_m)}</div>
          {d.earnings.current && <div className="muted" style={{
        fontSize: 10
      }}>
              now ${d.earnings.current.salary_m}M/yr at {d.earnings.current.team} · thru {d.earnings.current.end_season}
            </div>}
        </Panel>}

      {}
      {d.trajectory && <Panel title="📊 Trajectory">
          <div className="dossier-big" style={{
        fontSize: 22
      }}>{d.trajectory.emoji} {d.trajectory.label}</div>
          <div className="muted" style={{
        fontSize: 10
      }}>
            latest P{d.trajectory.latest_position} · prior avg P{d.trajectory.prior_avg}
          </div>
        </Panel>}

      {}
      {d.milestone_board?.length > 0 && <Panel title="🎯 Milestone Watch">
          {d.milestone_board.map((m, i) => <div key={i} style={{
        marginBottom: 5
      }}>
              <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 11
        }}>
                <span>{m.current}/{m.target} {m.metric}</span>
                <b className="muted">{m.remaining} to go</b>
              </div>
              <div className="dossier-bar"><div className="dossier-bar__fill" style={{
            width: `${m.pct}%`
          }} /></div>
            </div>)}
        </Panel>}

      {}
      {d.defining_drives && (d.defining_drives.best || d.defining_drives.worst) && <Panel title="🎬 Defining Drives">
          {d.defining_drives.best && <div style={{
        marginBottom: 6
      }}>
              <div style={{
          fontSize: 12,
          fontWeight: 700,
          color: 'var(--green)'
        }}>🚀 Best drive</div>
              <div className="muted" style={{
          fontSize: 11
        }}>
                {d.defining_drives.best.year} {d.defining_drives.best.track?.replace(' Grand Prix', '')}: P{d.defining_drives.best.grid}→P{d.defining_drives.best.finish} (+{d.defining_drives.best.gained})
              </div>
            </div>}
          {d.defining_drives.worst && <div>
              <div style={{
          fontSize: 12,
          fontWeight: 700,
          color: 'var(--red)'
        }}>💔 Cruellest day</div>
              <div className="muted" style={{
          fontSize: 11
        }}>
                {d.defining_drives.worst.year} {d.defining_drives.worst.track?.replace(' Grand Prix', '')}: DNF from P{d.defining_drives.worst.grid}
              </div>
            </div>}
        </Panel>}

      {}
      {d.season_ratings?.length > 0 && <Panel title="⭐ Season Ratings">
          {d.season_ratings.slice(-5).map((s, i) => <div key={i} style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        marginBottom: 3
      }}>
              <span className="muted" style={{
          fontSize: 10,
          width: 30
        }}>'{String(s.year).slice(2)}</span>
              <div className="dossier-bar" style={{
          flex: 1,
          margin: 0
        }}>
                <div className="dossier-bar__fill" style={{
            width: `${s.rating * 10}%`,
            background: s.rating >= 8.5 ? 'var(--green)' : s.rating >= 6 ? 'var(--blue)' : 'var(--yellow)'
          }} />
              </div>
              <b style={{
          fontSize: 11,
          width: 26,
          textAlign: 'right'
        }}>{s.rating}</b>
            </div>)}
        </Panel>}

      {}
      {d.fanbase && <Panel title="🌍 Fanbase">
          <div style={{
        fontSize: 13,
        fontWeight: 700
      }}>{d.fanbase.sentiment}</div>
          <div className="muted" style={{
        fontSize: 10,
        marginBottom: 4
      }}>~{d.fanbase.superfans_k}K superfans</div>
          {d.fanbase.regions.slice(0, 3).map((rg, i) => <div key={i} style={{
        display: 'flex',
        justifyContent: 'space-between',
        fontSize: 10
      }}>
              <span className="muted">{rg.region}</span><b>{rg.pct}%</b>
            </div>)}
        </Panel>}
    </div>;
}
const AVATAR = {
  driver: '🏎️',
  fan: '👤',
  media: '🎙️',
  team: '🏳️'
};
const KIND_LABEL = {
  driver: '',
  fan: 'Fan',
  pundit: 'Pundit',
  team: 'Team',
  rival: 'Rival'
};
function SocialFeed({
  feed
}) {
  if (!feed?.length) return <p className="muted">No posts yet.</p>;
  return <div className="social-feed">
      {feed.map((p, i) => <div key={i} className={`social-post social-post--${p.kind}`}>
          <div className="social-post__avatar">{AVATAR[p.avatar] ?? '👤'}</div>
          <div className="social-post__body">
            <div className="social-post__head">
              <b className="social-post__author">{p.author}</b>
              {p.verified && <span className="social-post__check" title="Verified">✔</span>}
              <span className="social-post__handle">@{p.handle}</span>
              {KIND_LABEL[p.kind] && <span className="social-post__tag">{KIND_LABEL[p.kind]}</span>}
              <span className="social-post__time">· {p.time}</span>
            </div>
            <div className="social-post__text">{p.text}</div>
            {p.context && <div className="social-post__context">{p.context}</div>}
            <div className="social-post__stats">
              <span title="replies">💬 {p.replies_fmt}</span>
              <span title="reposts">🔁 {p.reposts_fmt}</span>
              <span title="likes">❤️ {p.likes_fmt}</span>
            </div>
          </div>
        </div>)}
    </div>;
}
const ATTR_GROUPS = [{
  label: 'Speed',
  keys: [['qualifying_pace', 'Qualifying Pace'], ['race_pace', 'Race Pace'], ['starts', 'Starts'], ['overtaking', 'Overtaking']]
}, {
  label: 'Craft',
  keys: [['racecraft', 'Racecraft'], ['defending', 'Defending'], ['tyre_management', 'Tyre Management'], ['mechanical_sympathy', 'Mechanical Sympathy']]
}, {
  label: 'Mentality',
  keys: [['consistency', 'Consistency'], ['pressure_handling', 'Pressure Handling'], ['clutch_factor', 'Clutch Factor'], ['aggression', 'Aggression']]
}, {
  label: 'Conditions',
  keys: [['wet_weather', 'Wet Weather'], ['adaptability', 'Adaptability']]
}];
const REL_ICON = {
  rivalry: '⚔️',
  friendship: '🤝',
  mentor: '🎓',
  conflict: '💥',
  teammate_chemistry: '🔧'
};
const REL_LABEL = {
  rivalry: 'Rivalry',
  friendship: 'Friendship',
  mentor: 'Mentorship',
  conflict: 'Conflict',
  teammate_chemistry: 'Teammate Chemistry'
};
const TIER_ORDER = ['legendary', 'gold', 'silver', 'bronze'];
const TIER_ICON = {
  legendary: '👑',
  gold: '🥇',
  silver: '🥈',
  bronze: '🥉'
};
const DNA_TRACK = [['qualifying_pace', 'Qualifying'], ['race_pace', 'Race Pace'], ['overtaking', 'Overtaking'], ['defending', 'Defending'], ['tyre_management', 'Tyre Mgmt'], ['consistency', 'Consistency'], ['wet_weather', 'Wet'], ['pressure_handling', 'Pressure'], ['racecraft', 'Racecraft']];
function DnaEvolution({
  history,
  current
}) {
  const sorted = [...history].sort((a, b) => a.season - b.season);
  const first = sorted[0],
    last = current ?? sorted[sorted.length - 1];
  const moves = DNA_TRACK.map(([k, label]) => ({
    key: k,
    label,
    from: Number(first[k] ?? 0),
    to: Number(last[k] ?? 0),
    delta: Number(last[k] ?? 0) - Number(first[k] ?? 0)
  })).filter(m => m.from || m.to);
  const riser = [...moves].sort((a, b) => b.delta - a.delta)[0];
  const faller = [...moves].sort((a, b) => a.delta - b.delta)[0];
  return <div className="card">
      <h2 className="section-title">🧬 DNA Evolution <span className="muted" style={{
        fontWeight: 400,
        fontSize: 12
      }}>· since {first.season}</span></h2>
      <div style={{
      display: 'flex',
      gap: 8,
      flexWrap: 'wrap',
      marginBottom: 10
    }}>
        {riser && riser.delta > 0 && <span className="badge" style={{
        borderColor: 'rgba(45,200,120,.4)',
        color: 'var(--green)'
      }}>▲ {riser.label} +{riser.delta}</span>}
        {faller && faller.delta < 0 && <span className="badge" style={{
        borderColor: 'rgba(230,70,70,.4)',
        color: 'var(--red)'
      }}>▼ {faller.label} {faller.delta}</span>}
      </div>
      <div className="dna-evo">
        {moves.map(m => <div key={m.key} className="dna-evo__row">
            <span className="dna-evo__label">{m.label}</span>
            <Sparkline values={sorted.map(s => Number(s[m.key] ?? 0)).concat(Number(last[m.key] ?? 0))} color="var(--blue)" height={22} />
            <span className={`dna-evo__delta ${m.delta > 0 ? 'up' : m.delta < 0 ? 'down' : ''}`}>
              {m.delta > 0 ? `+${m.delta}` : m.delta < 0 ? m.delta : '–'}
            </span>
            <b className="dna-evo__now">{m.to}</b>
          </div>)}
      </div>
    </div>;
}
function AttrBar({
  label,
  value
}) {
  const color = value >= 90 ? 'var(--green)' : value >= 80 ? 'var(--blue)' : value >= 70 ? 'var(--yellow)' : 'var(--text-1)';
  return <div className="attr-row">
      <span className="attr-label">{label}</span>
      <div className="attr-bar"><div className="attr-fill" style={{
        width: `${value}%`,
        background: color
      }} /></div>
      <b className="attr-val" style={{
      color
    }}>{value}</b>
    </div>;
}
export default function DriverProfile() {
  const {
    id
  } = useParams();
  const [params] = useSearchParams();
  const paramYear = params.get('year');
  const [year, setYear] = useState(paramYear || null);
  const [driver, setDriver] = useState(null);
  const [universe, setUniverse] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [evolution, setEvolution] = useState(null);
  const [dossier, setDossier] = useState(null);
  const [social, setSocial] = useState(null);
  const [h2h, setH2H] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState(params.get('tab') === 'social' ? 'social' : 'overview');
  const [negotiating, setNegotiating] = useState(false);
  useEffect(() => {
    if (paramYear) {
      setYear(paramYear);
      return;
    }
    getCurrentYear().then(y => setYear(prev => prev ?? String(y))).catch(() => setYear(prev => prev ?? null));
  }, [paramYear]);
  useEffect(() => {
    setLoading(true);
    setSocial(null);
    Promise.all([getDriver(id).catch(() => null), getUniverseDriver(id).catch(() => null)]).then(([d, u]) => {
      setDriver(d);
      setUniverse(u);
      if (d?.season_breakdown?.length) {
        setYear(prev => prev ?? String(d.season_breakdown[d.season_breakdown.length - 1].year));
      }
    }).finally(() => setLoading(false));
    getDriverTimeline(id).then(setTimeline).catch(() => {});
    getDriverEvolution(id).then(setEvolution).catch(() => {});
    getDriverDossier(id).then(setDossier).catch(() => {});
  }, [id]);
  useEffect(() => {
    if (!driver || !year) return;
    getDriverH2H(id, year).then(setH2H).catch(() => setH2H(null));
  }, [id, year, driver]);
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (!driver) return <p className="muted">Driver not found.</p>;
  const seasonYears = (driver.season_breakdown ?? []).map(s => s.year).sort((a, b) => b - a);
  const currentSeason = driver.season_breakdown?.find(s => s.year === parseInt(year, 10)) ?? driver.season_breakdown?.[driver.season_breakdown.length - 1];
  const teamColor = currentSeason?.team_color;
  const profile = universe?.profile;
  const cabinet = universe?.trophy_cabinet;
  const TABS = [['overview', 'Career'], ['identity', 'Profile'], ['social', 'Social'], ['timeline', 'Timeline'], ['season', `${year} Season`], ['h2h', 'H2H']];
  const perc = evolution?.perception;
  const ph = evolution?.perception_history ?? [];
  const trend = key => {
    if (ph.length < 2) return 0;
    return Number(ph[0][key] ?? 0) - Number(ph[1][key] ?? 0);
  };
  const TrendArrow = ({
    v,
    invert = false
  }) => {
    if (!v) return <span className="perc-trend perc-trend--flat">→</span>;
    const good = invert ? v < 0 : v > 0;
    return <span className={`perc-trend ${good ? 'perc-trend--up' : 'perc-trend--down'}`}>{v > 0 ? '▲' : '▼'}{Math.abs(v)}</span>;
  };
  const Meter = ({
    label,
    value,
    invert = false,
    trendKey
  }) => <div className="perc-meter" title={`${label}: ${value}/100`}>
      <div className="perc-meter__top">
        <span className="perc-meter__label">{label}</span>
        {trendKey && <TrendArrow v={trend(trendKey)} invert={invert} />}
      </div>
      <div className="perc-meter__bar">
        <div className="perc-meter__fill" style={{
        width: `${value}%`,
        background: invert ? value >= 60 ? 'var(--red)' : value >= 35 ? 'var(--yellow)' : 'var(--green)' : value >= 75 ? 'var(--green)' : value >= 50 ? 'var(--blue)' : 'var(--yellow)'
      }} />
      </div>
      <b className="perc-meter__val">{value}</b>
    </div>;
  return <div>
      <div className="driver-hero" style={{
      borderLeft: `4px solid ${teamColor || '#e10600'}`,
      background: `linear-gradient(115deg, ${teamColor ?? '#e10600'}1c 0%, transparent 55%)`
    }}>
        <div className="driver-hero__main">
          <h1 className="page-title">
            {driver.number != null && <span className="driver-num">#{driver.number} </span>}
            {driver.name}
            {driver.world_championships > 0 && <span style={{
            marginLeft: 10,
            fontSize: 16,
            color: 'var(--yellow)'
          }} title={`${driver.world_championships} world championships`}>
                {'★'.repeat(Math.min(driver.world_championships, 8))}
              </span>}
          </h1>
          {currentSeason && <TeamBadge color={currentSeason.team_color} name={currentSeason.team} size="md" />}
          <p className="muted" style={{
          marginTop: 4
        }}>
            {driver.nationality}
            {universe?.age != null && ` · Age ${universe.age}${universe.retired_season ? ` (at retirement)` : ''}`}
            {universe?.retired_season ? ` · Retired ${universe.retired_season}` : ''}
            {universe?.contract && ` · Contract with ${universe.contract.team_name} until ${universe.contract.end_season}`}
          </p>
          {(social?.signature?.name || profile?.epithet) && <div style={{
          marginTop: 6,
          fontStyle: 'italic',
          fontSize: 14,
          color: 'var(--yellow)',
          letterSpacing: '.02em'
        }}>
              “{social?.signature?.name || cleanProfileText(profile.epithet)}”
            </div>}
          {!universe?.retired_season && <button className="nego-btn" style={{
          marginTop: 8
        }} onClick={() => setNegotiating(true)}>
              ✍️ Negotiate contract
            </button>}
          <div style={{
          display: 'flex',
          gap: 8,
          marginTop: 8,
          flexWrap: 'wrap'
        }}>
            {cabinet?.hall_of_fame && <span className="badge" style={{
            borderColor: 'rgba(245,197,24,.35)',
            color: 'var(--yellow)'
          }}>🏛 HALL OF FAME</span>}
            {evolution?.archetype && <span className="badge badge--sprint">{evolution.archetype}</span>}
            {evolution?.legacy && <span className="badge badge--locked" title="Championships, wins, iconic moments, rivalries, popularity, achievements">Legacy {evolution.legacy.legacy_score}</span>}
          </div>
          {(social?.feed?.length || perc?.media_reputation) && <blockquote className="driver-verdict">📰 “{social?.feed?.find(p => p.kind === 'pundit')?.text || cleanProfileText(perc?.media_reputation)}”</blockquote>}
        </div>

        {}
        {perc && <div className="driver-hero__perception">
            {profile?.social_followers > 0 && <div className="social-follow">
                <span className="social-follow__count">{fmtFollowers(profile.social_followers)}</span>
                <span className="social-follow__label">📱 followers</span>
              </div>}
            <div className="perc-title">PUBLIC PERCEPTION <span className="muted" style={{
            fontWeight: 400,
            textTransform: 'none',
            letterSpacing: 0
          }}>· moves race by race</span></div>
            <Meter label="Fan Popularity" value={Number(perc.fan_popularity)} trendKey="fan_popularity" />
            <Meter label="Media Pressure" value={Number(perc.media_pressure)} trendKey="media_pressure" invert />
            <Meter label="Team Reputation" value={Number(perc.team_reputation)} trendKey="team_reputation" />
            <Meter label="Leadership" value={Number(perc.leadership)} trendKey="leadership" />
            {universe?.confidence != null && <Meter label="Confidence" value={Math.round(universe.confidence)} />}
          </div>}
      </div>

      <div className="tabs">
        {TABS.map(([t, label]) => <button key={t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{label}</button>)}
      </div>

      {}
      {tab === 'overview' && <>
          {evolution?.recent_form?.length > 0 && <div className="card" style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        flexWrap: 'wrap'
      }}>
              <span className="section-title" style={{
          margin: 0
        }}>Current Form</span>
              <div style={{
          display: 'flex',
          gap: 6,
          flexWrap: 'wrap'
        }}>
                {[...evolution.recent_form].reverse().map((f, i) => <span key={i} className={`form-chip${f.dnf ? ' form-chip--dnf' : f.fp === 1 ? ' form-chip--win' : f.fp != null && f.fp <= 3 ? ' form-chip--podium' : ''}`} style={{
            minWidth: 40,
            padding: '4px 6px',
            fontSize: 11
          }} title={`${f.year} ${f.race_name}${f.gp ? ` — started P${f.gp}` : ''}${f.weather && f.weather !== 'dry' ? ` · ${f.weather.replace('_', ' ')}` : ''}`}>
                    {f.dnf ? 'DNF' : `P${f.fp}`}{f.weather && f.weather !== 'dry' ? ' 🌧' : ''}
                  </span>)}
              </div>
              <span className="muted" style={{
          fontSize: 10,
          marginLeft: 'auto'
        }}>oldest → latest · hover for the race</span>
            </div>}

          <div className="stat-grid">
            <StatCard label="Race Starts" value={driver.total_race_starts} animate />
            <StatCard label="Wins" value={driver.total_wins} animate accent="#ffd700" />
            <StatCard label="Podiums" value={driver.total_podiums} animate />
            <StatCard label="Poles" value={driver.total_poles} animate />
            <StatCard label="Fastest Laps" value={driver.total_fastest_laps} animate />
            <StatCard label="Career Points" value={driver.total_points?.toFixed(0)} animate />
            <StatCard label="DNFs" value={driver.total_dnfs} animate />
            <StatCard label="Championships" value={driver.world_championships} animate accent="#e10600" />
          </div>

          {}
          {dossier && <DriverDossier dossier={dossier} driver={driver} fmtFollowers={fmtFollowers} />}

          {driver.stats_notes && <div className="card" style={{
        marginTop: 8
      }}>
              <p className="muted" style={{
          fontSize: '0.8rem'
        }}>
                ⓘ {driver.stats_notes}
                {driver.data_confidence && ` (confidence: ${driver.data_confidence})`}
              </p>
            </div>}

          {}
          {ph.length > 0 && <div className="card">
              <h2 className="section-title">📡 Perception Tracker</h2>
              <p className="muted" style={{
          fontSize: 11,
          marginBottom: 8
        }}>
                Every race moves the needle — popularity, media pressure, and reputation respond to what actually happens on track.
              </p>
              {ph.slice(0, 8).map((p, i) => <div key={i} className="perc-event">
                  <span className="perc-event__race">{p.season} R{p.round_number}</span>
                  <div style={{
            flex: 1
          }}>
                    <span style={{
              fontSize: 12
            }}>{p.change_reason}</span>
                    {p.media_verdict && i === 0 && <div className="muted" style={{
              fontSize: 11,
              fontStyle: 'italic',
              marginTop: 2
            }}>“{p.media_verdict}”</div>}
                  </div>
                  <span className="perc-event__vals">
                    ❤️ {p.fan_popularity} · 🔥 {p.media_pressure}
                  </span>
                </div>)}
            </div>}

          {}
          {cabinet && (cabinet.championships.length > 0 || cabinet.awards.length > 0) && <div className="card">
              <h2 className="section-title">🏆 Trophy Cabinet</h2>
              {cabinet.championships.length > 0 && <div style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 10
        }}>
                  {cabinet.championships.map(y => <span key={y} className="trophy-chip">🏆 {y} World Champion</span>)}
                </div>}
              {cabinet.awards.length > 0 && <div style={{
          display: 'flex',
          gap: 6,
          flexWrap: 'wrap'
        }}>
                  {cabinet.awards.map((a, i) => <span key={i} className="trophy-chip trophy-chip--minor" title={a.explanation}>
                      {a.category === 'official' ? '🎖' : '🎭'} {a.season} {a.award_name}
                    </span>)}
                </div>}
            </div>}

          {driver.season_breakdown?.length > 0 && <div className="card">
              <h2 className="section-title">Season History</h2>
              <table className="grid-table">
                <thead>
                  <tr>
                    <th>Year</th><th>Team</th>
                    <th className="num">Races</th>
                    <th className="num">Pts</th>
                    <th className="num">W</th>
                    <th className="num">Pod</th>
                    <th className="num">Pole</th>
                    <th className="num">DNF</th>
                  </tr>
                </thead>
                <tbody>
                  {driver.season_breakdown.map(s => <tr key={s.year}>
                      <td><Link to={`/standings?year=${s.year}`} className="link">{s.year}</Link></td>
                      <td><TeamBadge color={s.team_color} name={s.team} size="sm" /></td>
                      <td className="num">{s.races}</td>
                      <td className="num pts">{s.points}</td>
                      <td className="num">{s.wins}</td>
                      <td className="num">{s.podiums}</td>
                      <td className="num">{s.poles}</td>
                      <td className="num">{s.dnfs}</td>
                    </tr>)}
                </tbody>
              </table>
            </div>}
        </>}

      {}
      {tab === 'identity' && <div>
          {universe?.attributes && <div className="card">
              <h2 className="section-title">Driver DNA</h2>
              <div className="attr-groups">
                {ATTR_GROUPS.map(g => <div key={g.label}>
                    <h3 className="attr-group-title">{g.label}</h3>
                    {g.keys.map(([k, label]) => <AttrBar key={k} label={label} value={universe.attributes[k]} />)}
                  </div>)}
              </div>
            </div>}

          {}
          {evolution?.attribute_history?.length > 1 && <DnaEvolution history={evolution.attribute_history} current={universe?.attributes} />}

          {}
          {evolution?.achievements?.length > 0 && <div className="card">
              <h2 className="section-title">🏅 Achievements <span className="muted" style={{
            fontWeight: 400,
            fontSize: 12
          }}>· {evolution.achievements.length}</span></h2>
              <div className="ach-grid">
                {[...evolution.achievements].sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier)).map((a, i) => <div key={i} className={`ach-badge ach-badge--${a.tier}`} title={a.detail}>
                      <span className="ach-badge__icon">{TIER_ICON[a.tier] ?? '🏅'}</span>
                      <div>
                        <div className="ach-badge__label">{a.label}</div>
                        <div className="ach-badge__detail">{a.detail}{a.season ? ` · ${a.season}` : ''}</div>
                      </div>
                    </div>)}
              </div>
            </div>}

          {}
          {dossier?.teammate_ledger?.length > 0 && <div className="card">
              <h2 className="section-title">🤝 Teammate Record <span className="muted" style={{
            fontWeight: 400,
            fontSize: 12
          }}>· career head-to-head</span></h2>
              <table className="grid-table">
                <thead><tr><th>Teammate</th><th className="num">Races</th><th className="num">Ahead</th><th className="num">Behind</th><th className="num">Win %</th></tr></thead>
                <tbody>
                  {dossier.teammate_ledger.map(t => {
              const pct = t.races ? Math.round(100 * t.ahead / t.races) : 0;
              return <tr key={t.id}>
                        <td><Link className="link" to={`/driver/${t.id}`}>{t.name}</Link></td>
                        <td className="num">{t.races}</td>
                        <td className="num" style={{
                  color: 'var(--green)'
                }}>{t.ahead}</td>
                        <td className="num" style={{
                  color: 'var(--red)'
                }}>{t.behind}</td>
                        <td className="num"><b style={{
                    color: pct >= 50 ? 'var(--green)' : 'var(--red)'
                  }}>{pct}%</b></td>
                      </tr>;
            })}
                </tbody>
              </table>
            </div>}

          {profile && <div className="profile-grid">
              {}
              {profile.career_chapter && <div className="card profile-card--wide" style={{
          borderLeft: `3px solid ${teamColor || 'var(--red)'}`
        }}>
                  <h2 className="section-title">Where {driver.name.split(' ').pop()} Stands · {universe?.current_season ?? ''}</h2>
                  {profile.career_chapter.split('\n\n').map((p, i) => <p key={i} className="profile-text">{p}</p>)}
                </div>}
              {}
              {profile.career_arc && <div className="card profile-card--wide">
                  <h2 className="section-title">The Story So Far</h2>
                  {profile.career_arc.split('\n\n').map((p, i) => <p key={i} className="profile-text">{p}</p>)}
                </div>}
              {profile.personality && <div className="card"><h2 className="section-title">Personality</h2><p className="profile-text">{profile.personality}</p></div>}
              {profile.driving_style && <div className="card"><h2 className="section-title">Driving Style</h2><p className="profile-text">{profile.driving_style}</p></div>}
              {profile.strengths && <div className="card"><h2 className="section-title" style={{
            color: 'var(--green)'
          }}>Strengths</h2><p className="profile-text">{profile.strengths}</p></div>}
              {profile.weaknesses && <div className="card"><h2 className="section-title" style={{
            color: 'var(--red)'
          }}>Weaknesses</h2><p className="profile-text">{profile.weaknesses}</p></div>}
              {profile.media_reputation && <div className="card"><h2 className="section-title">Media Reputation</h2><p className="profile-text">{cleanProfileText(profile.media_reputation)}</p></div>}
              {profile.team_relationship && <div className="card"><h2 className="section-title">Team Relationship</h2><p className="profile-text">{profile.team_relationship}</p></div>}
              {profile.championship_legacy && <div className="card"><h2 className="section-title">Championship Legacy</h2><p className="profile-text">{profile.championship_legacy}</p></div>}

              <div className="card">
                <h2 className="section-title">Public Standing</h2>
                <AttrBar label="Fan Popularity" value={profile.fan_popularity} />
                <AttrBar label="Leadership" value={profile.leadership} />
                <AttrBar label="Team Reputation" value={profile.team_reputation} />
                {universe?.confidence != null && <AttrBar label="Current Confidence" value={Math.round(universe.confidence)} />}
              </div>

              {profile.biggest_victories?.length > 0 && <div className="card">
                  <h2 className="section-title">🏆 Greatest Victories</h2>
                  {profile.biggest_victories.map((v, i) => <div key={i} className="profile-list-item">{v}</div>)}
                </div>}
              {profile.biggest_heartbreaks?.length > 0 && <div className="card">
                  <h2 className="section-title">💔 Heartbreaks</h2>
                  {profile.biggest_heartbreaks.map((v, i) => <div key={i} className="profile-list-item">{v}</div>)}
                </div>}
              {profile.media_narratives?.length > 0 && <div className="card">
                  <h2 className="section-title">📰 Media Narratives</h2>
                  {profile.media_narratives.map((v, i) => <div key={i} className="profile-list-item">“{v}”</div>)}
                </div>}
            </div>}

          {universe?.relationships?.length > 0 && <div className="card">
              <h2 className="section-title">Relationships</h2>
              <div className="rel-grid">
                {universe.relationships.map(r => {
            const other = r.driver_a_id === Number(id) ? {
              id: r.driver_b_id,
              name: r.driver_b_name
            } : {
              id: r.driver_a_id,
              name: r.driver_a_name
            };
            return <div key={r.id} className="rel-card">
                      <div className="rel-head">
                        <span>{REL_ICON[r.rel_type] ?? '·'} <b><Link className="link" to={`/driver/${other.id}`}>{other.name}</Link></b></span>
                        <span className="badge badge--locked">{REL_LABEL[r.rel_type] ?? r.rel_type} · {r.intensity}</span>
                      </div>
                      <p className="muted" style={{
                fontSize: 12
              }}>{r.description}</p>
                    </div>;
          })}
              </div>
            </div>}
        </div>}

      {}
      {tab === 'social' && <DriverRaceSocial key={id} driver={driver} onLoaded={setSocial} />}

        {tab === 'timeline' && (timeline ? <div>
          <div className="card">
            <h2 className="section-title">Career Timeline</h2>
            <div className="timeline">
              {timeline.seasons.map(s => {
            const yearAwards = timeline.awards.filter(a => a.season === s.year);
            const yearEvents = timeline.events.filter(e => e.season === s.year);
            const snapshot = evolution?.profile_history?.find(p => p.season === s.year);
            const attrSnap = evolution?.attribute_history?.find(a => a.season === s.year);
            return <div key={s.year} className="timeline-item">
                    <div className="timeline-year" style={{
                borderColor: s.team_color
              }}>{s.year}</div>
                    <div className="timeline-body">
                      <div>
                        <b style={{
                    color: s.team_color
                  }}>{s.team}</b>
                        {snapshot?.career_status && <span className="badge badge--sprint" style={{
                    marginLeft: 8
                  }}>{snapshot.career_status}</span>}
                        {s.championship_position === 1 && s.season_complete ? <span className="trophy-chip" style={{
                    marginLeft: 8
                  }}>🏆 WORLD CHAMPION</span> : s.championship_position != null && <span className="muted" style={{
                    marginLeft: 8
                  }}>P{s.championship_position} {s.season_complete ? 'in championship' : 'in ongoing championship'}</span>}
                        {!s.locked && <span className="badge badge--live" style={{
                    marginLeft: 8
                  }}>LIVE</span>}
                      </div>
                      {snapshot?.epithet && <div style={{
                  fontSize: 12.5,
                  marginTop: 3,
                  color: 'var(--yellow)',
                  fontStyle: 'italic',
                  fontWeight: 600
                }}>
                          🏷 “{snapshot.epithet}”
                        </div>}
                      {snapshot?.season_line && <div style={{
                  fontSize: 12.5,
                  marginTop: 3,
                  fontStyle: 'italic'
                }}>"{snapshot.season_line}"</div>}
                      {snapshot?.personality && <div style={{
                  fontSize: 11.5,
                  marginTop: 3
                }}>{snapshot.personality}</div>}
                      {snapshot?.championship_legacy && <div className="muted" style={{
                  fontSize: 11.5,
                  marginTop: 2
                }}>🏆 {snapshot.championship_legacy}</div>}
                      {(() => {
                  let tags = [];
                  try {
                    tags = snapshot?.media_narratives ? JSON.parse(snapshot.media_narratives) : [];
                  } catch {}
                  return tags.length ? <div style={{
                    display: 'flex',
                    gap: 5,
                    flexWrap: 'wrap',
                    marginTop: 4
                  }}>
                            {tags.map((t, i) => <span key={i} className="badge badge--locked" style={{
                      fontSize: 9
                    }}>{t}</span>)}
                          </div> : null;
                })()}
                      <div className="muted" style={{
                  fontSize: 12,
                  marginTop: 4
                }}>
                        {s.points} pts · {s.wins} wins · {s.podiums} podiums · {s.poles} poles · {s.dnfs} DNFs
                      </div>
                      {attrSnap?.changes?.length > 0 && <div style={{
                  display: 'flex',
                  gap: 5,
                  flexWrap: 'wrap',
                  marginTop: 5
                }}>
                          {attrSnap.changes.map((c, i) => <span key={i} className="evo-chip" title={c.reason}>
                              {c.attr.replace(/_/g, ' ')} <b style={{
                      color: c.delta > 0 ? 'var(--green)' : 'var(--red)'
                    }}>{c.delta > 0 ? '+' : ''}{c.delta}</b>
                            </span>)}
                        </div>}
                      {yearAwards.map((a, i) => <div key={i} style={{
                  fontSize: 12,
                  marginTop: 3
                }} title={a.explanation}>
                          {a.category === 'official' ? '🎖' : a.category === 'performance' ? '🏅' : '🎭'} {a.award_name}
                        </div>)}
                      {yearEvents.map((e, i) => <div key={i} className="muted" style={{
                  fontSize: 12,
                  marginTop: 3
                }}>• {e.headline}</div>)}
                    </div>
                  </div>;
          })}
            </div>
          </div>

          {evolution?.achievements?.length > 0 && <div className="card">
              <h2 className="section-title">🏅 Career Achievements</h2>
              <div style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap'
        }}>
                {evolution.achievements.map((a, i) => <span key={i} className={`ach-chip ach-chip--${a.tier}`} title={a.detail}>
                    {a.tier === 'legendary' ? '💎' : a.tier === 'gold' ? '🥇' : a.tier === 'silver' ? '🥈' : '🥉'} {a.label}
                  </span>)}
              </div>
            </div>}

          {evolution?.relationship_history?.length > 0 && <div className="card">
              <h2 className="section-title">Relationship History</h2>
              {evolution.relationship_history.slice(0, 12).map((rh, i) => <div key={i} style={{
          padding: '5px 0',
          borderBottom: '1px solid var(--border)',
          fontSize: 12
        }}>
                  <span className="muted">{rh.season ?? ''}</span> {rh.event}
                  <span className="muted"> — tension {rh.tension}, chemistry {rh.chemistry}, respect {rh.respect}</span>
                </div>)}
            </div>}
        </div> : <div className="loading"><div className="spinner" /></div>)}

      {}
      {tab === 'season' && <>
          {seasonYears.length > 0 && <div className="card" style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexWrap: 'wrap'
      }}>
              <span className="section-title" style={{
          margin: 0
        }}>Season</span>
              <select className="input-field" style={{
          width: 'auto',
          fontSize: 13,
          padding: '6px 12px'
        }} value={String(year ?? '')} onChange={e => setYear(e.target.value)}>
                {seasonYears.map(y => <option key={y} value={y}>{y}{String(y) === String(universe?.current_season) ? ' (live)' : ''}</option>)}
              </select>
              {currentSeason?.team && <TeamBadge color={currentSeason.team_color} name={currentSeason.team} size="sm" />}
            </div>}
          {currentSeason && parseInt(year, 10) === currentSeason.year ? <div className="stat-grid">
              <StatCard label="Points" value={currentSeason.points} animate />
              <StatCard label="Wins" value={currentSeason.wins} animate accent="#ffd700" />
              <StatCard label="Podiums" value={currentSeason.podiums} animate />
              <StatCard label="Poles" value={currentSeason.poles} animate />
              <StatCard label="DNFs" value={currentSeason.dnfs} animate />
              <StatCard label="Races" value={currentSeason.races} animate />
            </div> : <p className="muted">No {year} season data for this driver.</p>}
        </>}

      {}
      {tab === 'h2h' && <div className="card">
          {h2h ? <>
              <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap'
        }}>
                <h2 className="section-title" style={{
            margin: 0
          }}>
                  {h2h.driver_a?.name} vs {h2h.driver_b?.name || 'No teammate'} — {year}
                </h2>
                {seasonYears.length > 0 && <select className="input-field" style={{
            width: 'auto',
            fontSize: 12,
            padding: '5px 10px'
          }} value={String(year ?? '')} onChange={e => setYear(e.target.value)}>
                    {seasonYears.map(y => <option key={y} value={y}>{y}{String(y) === String(universe?.current_season) ? ' (live)' : ''}</option>)}
                  </select>}
              </div>
              {h2h.driver_b ? <>
                  <div className="h2h">
                    <div className="h2h-col">
                      <div className="h2h-val">{h2h.aggregate.race_wins_a}</div>
                      <div className="h2h-label">Race H2H</div>
                    </div>
                    <div className="h2h-col h2h-center">vs</div>
                    <div className="h2h-col">
                      <div className="h2h-val">{h2h.aggregate.race_wins_b}</div>
                      <div className="h2h-label">Race H2H</div>
                    </div>
                  </div>
                  <div className="h2h" style={{
            marginTop: 8
          }}>
                    <div className="h2h-col">
                      <div className="h2h-val">{h2h.aggregate.quali_wins_a}</div>
                      <div className="h2h-label">Quali H2H</div>
                    </div>
                    <div className="h2h-col h2h-center">vs</div>
                    <div className="h2h-col">
                      <div className="h2h-val">{h2h.aggregate.quali_wins_b}</div>
                      <div className="h2h-label">Quali H2H</div>
                    </div>
                  </div>
                  <table className="grid-table" style={{
            marginTop: 16
          }}>
                    <thead>
                      <tr>
                        <th>Round</th>
                        <th className="num">{h2h.driver_a?.name?.split(' ').pop()}</th>
                        <th className="num">{h2h.driver_b?.name?.split(' ').pop()}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {h2h.races.filter(r => r.a_finishing_position || r.b_finishing_position).map(r => <tr key={r.race_weekend_id}>
                          <td>
                            <Link to={`/race/${r.race_weekend_id}`} className="link">
                              R{r.round_number} {r.race_name}
                            </Link>
                          </td>
                          <td className="num">
                            {r.a_dnf ? <span className="badge badge--dnf">DNF</span> : r.a_finishing_position ?? '—'}
                          </td>
                          <td className="num">
                            {r.b_dnf ? <span className="badge badge--dnf">DNF</span> : r.b_finishing_position ?? '—'}
                          </td>
                        </tr>)}
                    </tbody>
                  </table>
                </> : <p className="muted">No teammate data for {year}.</p>}
            </> : <div className="loading"><div className="spinner" /></div>}
        </div>}

      {}
      <DriverInbox driverId={Number(id)} />
      {}
      <DriverPlus driverId={Number(id)} />
      {}
      <H2HPredictor driverId={Number(id)} />
      {}
      <DriverExtras driverId={Number(id)} />

      {negotiating && <NegotiationModal driverId={Number(id)} onClose={() => setNegotiating(false)} onSigned={() => {
      getUniverseDriver(id).then(setUniverse).catch(() => {});
    }} />}
    </div>;
}
