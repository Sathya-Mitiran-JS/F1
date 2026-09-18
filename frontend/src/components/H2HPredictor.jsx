import { useEffect, useState } from 'react';
import { getDrivers, getH2H, postPrediction, getPredictionLeaderboard } from '../lib/api.js';
export default function H2HPredictor({
  driverId
}) {
  const [drivers, setDrivers] = useState([]);
  const [rivalId, setRivalId] = useState('');
  const [h2h, setH2H] = useState(null);
  const [board, setBoard] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    getDrivers().then(setDrivers).catch(() => {});
    getPredictionLeaderboard().then(setBoard).catch(() => {});
  }, []);
  useEffect(() => {
    if (rivalId) getH2H(driverId, rivalId).then(setH2H).catch(() => setH2H(null));else setH2H(null);
  }, [rivalId, driverId]);
  const predict = async winnerId => {
    try {
      await postPrediction({
        driver_a_id: driverId,
        driver_b_id: Number(rivalId),
        predicted_id: winnerId
      });
      setMsg('✅ Prediction locked in — tracked on the leaderboard.');
      getPredictionLeaderboard().then(setBoard);
    } catch (e) {
      setMsg('⚠ ' + e.message);
    }
  };
  return <section className="card" style={{
    marginTop: 16
  }}>
      <h2 className="section-title">🎯 Head-to-Head Predictor</h2>
      <div style={{
      display: 'flex',
      gap: 8,
      alignItems: 'center',
      flexWrap: 'wrap',
      marginBottom: 10
    }}>
        <span className="muted" style={{
        fontSize: 12
      }}>Pit against:</span>
        <select value={rivalId} onChange={e => setRivalId(e.target.value)}>
          <option value="">Choose a driver…</option>
          {drivers.filter(d => d.id !== driverId).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>

      {h2h && <div>
          <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        marginBottom: 6
      }}>
            <b style={{
          minWidth: 120
        }}>{h2h.a_name}</b>
            <div style={{
          flex: 1,
          display: 'flex',
          height: 22,
          borderRadius: 6,
          overflow: 'hidden',
          background: '#2a3242'
        }}>
              <div style={{
            width: `${h2h.a_win_pct}%`,
            background: 'var(--green)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 700,
            color: '#fff'
          }}>{h2h.a_win_pct}%</div>
              <div style={{
            width: `${h2h.b_win_pct}%`,
            background: 'var(--red)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 700,
            color: '#fff'
          }}>{h2h.b_win_pct}%</div>
            </div>
            <b style={{
          minWidth: 120,
          textAlign: 'right'
        }}>{h2h.b_name}</b>
          </div>
          <div className="muted" style={{
        fontSize: 11,
        textAlign: 'center'
      }}>Career H2H {h2h.h2h_record} · recent form {h2h.recent_form.a} vs {h2h.recent_form.b} pts</div>
          <div style={{
        display: 'flex',
        gap: 8,
        justifyContent: 'center',
        marginTop: 10
      }}>
            <button className="nego-btn" style={{
          borderColor: 'var(--green)',
          color: 'var(--green)'
        }} onClick={() => predict(driverId)}>Predict {h2h.a_name?.split(' ').pop()}</button>
            <button className="nego-btn" style={{
          borderColor: 'var(--red)',
          color: 'var(--red)'
        }} onClick={() => predict(Number(rivalId))}>Predict {h2h.b_name?.split(' ').pop()}</button>
          </div>
          {msg && <div style={{
        fontSize: 12,
        textAlign: 'center',
        marginTop: 8,
        color: msg.startsWith('⚠') ? 'var(--red)' : 'var(--green)'
      }}>{msg}</div>}
        </div>}

      {board && <div className="muted" style={{
      fontSize: 11,
      marginTop: 10,
      textAlign: 'center'
    }}>
          Your prediction record: {board.you.correct}/{board.you.resolved} ({board.you.accuracy_pct ?? '—'}%) · {board.you.pending} pending
        </div>}
    </section>;
}
