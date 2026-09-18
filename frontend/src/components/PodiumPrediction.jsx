import { Link } from 'react-router-dom';
export default function PodiumPrediction({
  prediction
}) {
  if (!prediction) return null;
  const {
    predicted,
    dark_horse,
    actual,
    race
  } = prediction;
  const actualNames = actual ? actual.map(a => a.name) : null;
  const hit = name => actualNames && actualNames.includes(name);
  const podiumIcons = ['🥇', '🥈', '🥉'];
  return <div className="card predict">
      <h2 className="section-title" style={{
      marginBottom: 2
    }}>
        🔮 Predicted Podium <span className="muted" style={{
        fontWeight: 400,
        fontSize: 12
      }}>· the pundit's tip{race?.weather && race.weather !== 'dry' ? ` · ${race.weather.replace('_', ' ')} 🌧` : ''}</span>
      </h2>
      {actual && <p className="muted" style={{
      fontSize: 11,
      marginBottom: 8
    }}>How the tip stacked up against the real result ✓</p>}
      <div className="predict-grid">
        {predicted.map((d, i) => <div key={i} className={`predict-row${hit(d.driver) ? ' predict-row--hit' : ''}`}>
            <span className="predict-medal">{podiumIcons[i]}</span>
            <span className="predict-bar" style={{
          background: d.color || '#888'
        }} />
            <div style={{
          flex: 1,
          minWidth: 0
        }}>
              <div style={{
            fontWeight: 700
          }}>
                <Link className="link" to={`/driver/${d.driver_id}`}>{d.driver}</Link>
                {hit(d.driver) && <span className="predict-check" title="On the actual podium">✓</span>}
              </div>
              <div className="muted" style={{
            fontSize: 11
          }}>{d.team} · {d.note}</div>
            </div>
            <b className="predict-pct">{d.podium_pct}%</b>
          </div>)}
      </div>
      {dark_horse && <div className="predict-dark">
          🐎 <b>Dark horse:</b> {dark_horse.driver} ({dark_horse.team}) — {dark_horse.podium_pct}% podium shout
        </div>}
      {actual && <div className="predict-actual">
          <b>Actual podium:</b> {actual.map(a => `${['🥇', '🥈', '🥉'][a.position - 1]} ${a.name}`).join('   ')}
        </div>}
    </div>;
}
