import { useEffect, useState } from 'react';
import { getAwardsCeremony } from '../lib/api.js';
const ICON = {
  official: '🏆',
  performance: '🎖️',
  fun: '🃏'
};
export default function AwardsCeremony({
  year
}) {
  const [ceremony, setCeremony] = useState(null);
  const [live, setLive] = useState(false);
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (year) getAwardsCeremony(year).then(r => setCeremony(r.ceremony)).catch(() => setCeremony([]));
    setLive(false);
    setIdx(0);
  }, [year]);
  if (!ceremony || !ceremony.length) return null;
  const current = ceremony[idx];
  const revealed = ceremony.slice(0, idx + 1);
  if (!live) {
    return <section className="card" style={{
      marginBottom: 16,
      textAlign: 'center',
      background: 'linear-gradient(135deg, #1a1030, #10151f)'
    }}>
        <h2 className="section-title" style={{
        margin: '0 0 4px'
      }}>🏆 The {year} Awards Ceremony</h2>
        <p className="muted" style={{
        fontSize: 12
      }}>{ceremony.length} awards — revealed one at a time, the big ones first.</p>
        <button className="btn btn--primary" onClick={() => {
        setLive(true);
        setIdx(0);
      }}>▶ Begin the ceremony</button>
      </section>;
  }
  return <section className="card" style={{
    marginBottom: 16,
    background: 'linear-gradient(135deg, #1a1030, #10151f)'
  }}>
      <div style={{
      textAlign: 'center',
      minHeight: 130,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center'
    }}>
        <div style={{
        fontSize: 44
      }}>{ICON[current.category] ?? '🏅'}</div>
        <div className="muted" style={{
        fontSize: 10,
        letterSpacing: 2,
        textTransform: 'uppercase'
      }}>{current.category} award {idx + 1} of {ceremony.length}</div>
        <div style={{
        fontSize: 22,
        fontWeight: 800
      }}>{current.award_name}</div>
        <div style={{
        fontSize: 18,
        color: 'var(--yellow)',
        fontWeight: 700
      }}>🎉 {current.winner_name}</div>
        {current.explanation && <p className="muted" style={{
        fontSize: 12.5,
        maxWidth: 520,
        margin: '6px auto 0'
      }}>{current.explanation}</p>}
      </div>
      <div style={{
      display: 'flex',
      justifyContent: 'center',
      gap: 8,
      marginTop: 10
    }}>
        {idx < ceremony.length - 1 ? <button className="btn btn--primary" onClick={() => setIdx(i => i + 1)}>Next award →</button> : <button className="btn btn--ghost" onClick={() => setLive(false)}>✓ Ceremony complete</button>}
      </div>
      {}
      <div style={{
      display: 'flex',
      flexWrap: 'wrap',
      gap: 4,
      marginTop: 12,
      justifyContent: 'center'
    }}>
        {revealed.map((a, i) => <span key={i} className="badge" style={{
        fontSize: 9,
        opacity: i === idx ? 1 : 0.5
      }}>{ICON[a.category]} {a.winner_name?.split(' ').pop()}</span>)}
      </div>
    </section>;
}
