import { useEffect, useState } from 'react';
import { getAllAwards, computeAwards, getSeasons } from '../lib/api.js';
import AwardsCeremony from '../components/AwardsCeremony.jsx';
const AWARD_ICON = {
  driver_of_year: '🏆',
  team_of_year: '🏗',
  rookie_of_year: '🌟',
  most_improved: '📈',
  best_qualifier: '⏱',
  best_racer: '🏁',
  most_unlucky: '🍀',
  mr_saturday: '📅',
  sunday_specialist: '☀️',
  chaos_merchant: '💥',
  strategy_disaster: '🤡',
  almost_champion: '🥈',
  fan_favorite: '❤️',
  villain: '😈',
  iron_driver: '🛡',
  best_comeback: '🚀',
  biggest_disappointment: '📉',
  overachiever: '⬆️',
  underachiever: '⬇️'
};
export default function Awards() {
  const [awards, setAwards] = useState([]);
  const [seasons, setSeasons] = useState([]);
  const [year, setYear] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const load = () => getAllAwards().then(setAwards).catch(console.error);
  useEffect(() => {
    load();
    getSeasons().then(s => {
      setSeasons(s);
      const cur = s.find(x => x.is_current);
      setYear(y => y ?? cur?.year ?? s[0]?.year);
    });
  }, []);
  const years = [...new Set(awards.map(a => a.season))].sort((a, b) => b - a);
  const activeYear = year != null && years.includes(year) ? year : years[0];
  const yearAwards = awards.filter(a => a.season === activeYear);
  const official = yearAwards.filter(a => a.category === 'official');
  const performance = yearAwards.filter(a => a.category === 'performance');
  const fun = yearAwards.filter(a => a.category === 'fun');
  const handleCompute = async () => {
    const target = year ?? seasons.find(s => s.is_current)?.year;
    if (!target) return;
    setBusy(true);
    try {
      const r = await computeAwards(target);
      setToast(`Computed ${r.computed} awards for ${target}`);
      setTimeout(() => setToast(null), 4000);
      load();
    } catch (e) {
      setToast(`Error: ${e.message}`);
      setTimeout(() => setToast(null), 4000);
    } finally {
      setBusy(false);
    }
  };
  const AwardCard = ({
    a
  }) => {
    let stats = null;
    try {
      stats = a.stats_json ? JSON.parse(a.stats_json) : null;
    } catch {}
    return <div className={`award-card${a.category === 'official' ? ' award-card--official' : ''}`}>
        <div className="award-icon">{AWARD_ICON[a.award_key] ?? '🏅'}</div>
        <div className="award-body">
          <div className="award-name">{a.award_name}</div>
          <div className="award-winner">{a.winner_name}</div>
          <p className="muted" style={{
          fontSize: 12
        }}>{a.explanation}</p>
          {stats && <div className="award-stats">
              {Object.entries(stats).map(([k, v]) => <span key={k} className="award-stat">{k.replace(/_/g, ' ')}: <b>{v}</b></span>)}
            </div>}
        </div>
      </div>;
  };
  return <div>
      {toast && <div className="toast toast--active">{toast}</div>}
      <div className="page-header">
        <div>
          <h1 className="page-title">End of Year Awards</h1>
          <p className="muted">The official gongs and the unofficial roastings — every season, preserved forever.</p>
        </div>
        <div style={{
        display: 'flex',
        gap: 8,
        alignItems: 'center'
      }}>
          <select className="director-select" value={activeYear ?? ''} onChange={e => setYear(Number(e.target.value))}>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
            {seasons.filter(s => !years.includes(s.year)).map(s => <option key={s.year} value={s.year}>{s.year} (not computed)</option>)}
          </select>
          <button className="btn btn--primary" onClick={handleCompute} disabled={busy}>
            {busy ? 'Computing…' : 'Compute / Refresh'}
          </button>
        </div>
      </div>

      {activeYear && <AwardsCeremony year={activeYear} />}

      {yearAwards.length === 0 ? <div className="card" style={{
      textAlign: 'center',
      padding: 40
    }}>
          <p className="muted">No awards computed for this season yet. Hit "Compute" once results exist.</p>
        </div> : <>
          <h2 className="section-title" style={{
        marginTop: 8
      }}>🎖 Official Awards — {activeYear}</h2>
          <div className="award-grid">{official.map(a => <AwardCard key={a.id} a={a} />)}</div>
          {performance.length > 0 && <>
              <h2 className="section-title" style={{
          marginTop: 22
        }}>🏅 Performance Awards — {activeYear}</h2>
              <div className="award-grid">{performance.map(a => <AwardCard key={a.id} a={a} />)}</div>
            </>}
          <h2 className="section-title" style={{
        marginTop: 22
      }}>🎭 The Paddock Club Awards — {activeYear}</h2>
          <div className="award-grid">{fun.map(a => <AwardCard key={a.id} a={a} />)}</div>
        </>}
    </div>;
}
