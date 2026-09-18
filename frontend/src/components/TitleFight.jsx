import { useEffect, useState } from 'react';
import { getSeasonStats } from '../lib/api.js';
export default function TitleFight({
  year
}) {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    if (year) getSeasonStats(year).then(setStats).catch(console.error);
  }, [year]);
  if (!stats) return <div className="loading"><div className="spinner" /></div>;
  const alive = stats.drivers.filter(d => d.championship_probability > 0);
  const out = stats.drivers.filter(d => d.championship_probability === 0 && d.points > 0);
  if (!alive.length) return <p className="muted">No results yet this season.</p>;
  return <div>
      <div className="ladder">
        {alive.map(d => <div key={d.id} className="ladder-row">
            <span className="ladder-pos">{d.position}</span>
            <span className="ladder-move" />
            <span className="ladder-name">{d.name}</span>
            <div className="ladder-track" title={`${d.name} — ${d.championship_probability}% title probability · ${d.points} pts`}>
              <div className="ladder-fill" style={{
            width: `${d.championship_probability}%`,
            background: d.team_color
          }} />
            </div>
            <span className="ladder-val">{d.championship_probability}%</span>
          </div>)}
      </div>
      <div className="chart-footnote" style={{
      marginTop: 10
    }}>
        Probability projects each contender's points-per-race over the {stats.total_rounds - stats.completed_rounds} remaining round{stats.total_rounds - stats.completed_rounds === 1 ? '' : 's'} · after round {stats.completed_rounds} of {stats.total_rounds}
      </div>
      {out.length > 0 && <div className="chart-footnote">
          Mathematically eliminated: {out.slice(0, 12).map(d => d.name.split(' ').pop()).join(', ')}{out.length > 12 ? '…' : ''}
        </div>}
    </div>;
}
