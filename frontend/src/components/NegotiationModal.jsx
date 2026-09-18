import { useEffect, useState } from 'react';
import { getNegotiation, counterOffer, signContract } from '../lib/api.js';
const ROLES = ['Support', 'Race Driver', 'Co-Lead (alongside a star)', 'Team Leader'];
const EAGER_LABEL = e => e >= 80 ? {
  t: 'Desperate for you',
  c: 'var(--green)'
} : e >= 55 ? {
  t: 'Keen',
  c: 'var(--blue)'
} : e >= 35 ? {
  t: 'Interested',
  c: 'var(--yellow)'
} : {
  t: 'Lukewarm',
  c: 'var(--text-1)'
};
function OfferCard({
  offer,
  driverId,
  maxRounds,
  onSigned
}) {
  const [mode, setMode] = useState('view');
  const [working, setWorking] = useState(offer);
  const [ask, setAsk] = useState({
    salary_m: offer.salary_m,
    years: offer.years,
    role: offer.role
  });
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [withdrawn, setWithdrawn] = useState(false);
  const [signing, setSigning] = useState(false);
  const [countering, setCountering] = useState(false);
  const [error, setError] = useState(null);
  const terms = response?.terms ?? {
    salary_m: working.salary_m,
    years: working.years,
    role: working.role
  };
  const eager = EAGER_LABEL(offer.eagerness ?? 50);
  const doCounter = async () => {
    if (countering || signing) return;
    setCountering(true);
    setError(null);
    try {
      const r = await counterOffer(driverId, {
        ...working,
        eagerness: offer.eagerness
      }, {
        ...ask,
        attempt,
        maxRounds
      });
      setAttempt(a => a + 1);
      if (r.withdrawn) {
        setWithdrawn(true);
        setResponse(r);
        return;
      }
      setResponse(r);
      if (r.terms) setWorking(w => ({
        ...w,
        ...r.terms
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setCountering(false);
    }
  };
  const doSign = async t => {
    setSigning(true);
    setError(null);
    try {
      const r = await signContract(driverId, {
        team_id: offer.team_id,
        salary_m: t.salary_m,
        years: t.years,
        role: t.role
      });
      onSigned(r);
    } catch (e) {
      setError(e.message);
      setSigning(false);
    }
  };
  if (withdrawn) {
    return <div className="nego-offer nego-offer--dead">
        <div className="nego-offer__head">
          <span className="nego-offer__bar" style={{
          background: '#555'
        }} />
          <div className="nego-offer__team" style={{
          color: 'var(--text-1)'
        }}>{offer.team} <span className="nego-tag" style={{
            background: 'rgba(230,70,70,.2)',
            color: '#ff9270'
          }}>OFFER PULLED</span></div>
        </div>
        <p className="nego-response nego-response--no" style={{
        margin: 0
      }}>🚪 {response?.message}</p>
      </div>;
  }
  return <div className={`nego-offer${offer.is_current ? ' nego-offer--stay' : ''}`}>
      <div className="nego-offer__head">
        <span className="nego-offer__bar" style={{
        background: offer.team_color || '#888'
      }} />
        <div style={{
        flex: 1
      }}>
          <div className="nego-offer__team">
            {offer.team}
            {offer.is_current ? <span className="nego-tag nego-tag--stay">RENEWAL</span> : <span className="nego-tag nego-tag--move">POACH</span>}
          </div>
          <div className="nego-offer__prestige">
            {offer.prestige} · car {offer.strength} · <span style={{
            color: eager.c,
            fontWeight: 700
          }}>{eager.t}</span>
          </div>
        </div>
      </div>

      <div className="nego-terms">
        <div><b>${terms.salary_m}M</b><span>per year</span></div>
        <div><b>{terms.years}yr</b><span>length</span></div>
        <div><b>{terms.role.replace(' (alongside a star)', '')}</b><span>role</span></div>
      </div>
      {offer.start_season && <div className="nego-start">Deal begins <b>{offer.start_season}</b></div>}
      <p className="nego-pitch">“{offer.pitch}”</p>
      {offer.displaces ? <p className="nego-displace">↔ {offer.displaces.name} (out of contract) makes way for you.</p> : !offer.is_current && offer.open_seat && <p className="nego-displace" style={{
      color: 'var(--green)'
    }}>✓ Open seat — nobody bumped.</p>}

      {mode === 'view' && !response && <div className="nego-actions">
          <button className="btn btn--primary" disabled={signing} onClick={() => doSign(terms)}>
            {signing ? 'Signing…' : `Accept ${offer.is_current ? 'renewal' : 'move'}`}
          </button>
          <button className="btn" onClick={() => setMode('counter')}>Negotiate ▸</button>
        </div>}

      {mode === 'counter' && !response && <div className="nego-counter">
          <label>Salary ($M/yr): <b>{ask.salary_m}</b>
            <input type="range" min={working.salary_m} max={Math.ceil(working.salary_m * 2.4)} step="0.5" value={ask.salary_m} onChange={e => setAsk(a => ({
          ...a,
          salary_m: Number(e.target.value)
        }))} />
          </label>
          <label>Length (years): <b>{ask.years}</b>
            <input type="range" min="1" max="6" value={ask.years} onChange={e => setAsk(a => ({
          ...a,
          years: Number(e.target.value)
        }))} />
          </label>
          <label>Role:
            <select value={ask.role} onChange={e => setAsk(a => ({
          ...a,
          role: e.target.value
        }))}>
              {ROLES.map(r => <option key={r} value={r}>{r.replace(' (alongside a star)', '')}</option>)}
            </select>
          </label>
          <div className="nego-actions">
            <button className="btn btn--primary" disabled={countering} onClick={doCounter}>{countering ? 'Waiting for reply…' : 'Send demands'}</button>
            <button className="btn" disabled={countering} onClick={() => setMode('view')}>Cancel</button>
          </div>
        </div>}

      {response && !withdrawn && <div className={`nego-response ${response.accepted ? 'nego-response--ok' : 'nego-response--no'}`}>
          <p>{response.accepted ? '✅ ' : '🤝 '}{response.message}</p>
          <div className="nego-actions">
            <button className="btn btn--primary" disabled={signing} onClick={() => doSign(response.terms)}>
              {signing ? 'Signing…' : `Accept: $${response.terms.salary_m}M × ${response.terms.years}yr`}
            </button>
            {!response.accepted && <button className="btn" onClick={() => {
          setAsk({
            ...response.terms
          });
          setResponse(null);
          setMode('counter');
        }}>Push again</button>}
          </div>
        </div>}
      {error && <p className="nego-error">{error}</p>}
    </div>;
}
export default function NegotiationModal({
  driverId,
  onClose,
  onSigned
}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    setDone(null);
    getNegotiation(driverId).then(d => {
      if (!d?.driver?.name || !Array.isArray(d.offers)) throw Error('Contract offers could not be loaded. Please try again.');
      if (active) setData(d);
    }).catch(e => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
    };
  }, [driverId, retry]);
  return <div className="modal-backdrop" onClick={onClose}>
      <div className="modal nego-modal" role="dialog" aria-modal="true" aria-label="Contract negotiations" onClick={e => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close contract negotiations" onClick={onClose}>✕</button>

        {done ? <div className="nego-done">
            <div className="nego-done__icon">{done.kind === 'transfer' ? '🚀' : '✍️'}</div>
            <h2>{done.kind === 'transfer' ? 'Transfer complete!' : 'Deal done!'}</h2>
            <p><b>{done.driver}</b> will race for <b>{done.team}</b> from {done.from_season} through {done.to_season}
              {' '}— ${done.salary_m}M/yr as {done.role.replace(' (alongside a star)', '')}.</p>
            {done.displaced && <p className="muted">{done.displaced} makes way in the swap.</p>}
            <p className="muted" style={{
          fontSize: 12
        }}>The deal is signed for {done.from_season} and the paddock news has broken. Advance the season to see it take the grid.</p>
            <button className="btn btn--primary" onClick={onClose}>Done</button>
          </div> : error ? <div><p className="nego-error" role="alert">{error}</p><button className="btn" onClick={() => setRetry(r => r + 1)}>Retry offers</button></div> : !data ? <div className="loading" role="status" aria-label="Loading contract offers"><div className="spinner" /></div> : <>
            <div className="nego-header">
              <h2 style={{
            margin: 0
          }}>Contract Talks · {data.driver.name}</h2>
              <div className="muted" style={{
            fontSize: 12,
            marginTop: 3
          }}>
                {data.driver.tier} · market value ${data.driver.market_value}M · negotiating leverage {data.driver.leverage}%
                {data.current_contract && ` · current deal at ${data.current_contract.team} runs to ${data.current_contract.end_season}`}
              </div>
              {!data.eligible && <p className="nego-warn">This driver's deal isn't up yet — any move would still start {data.next_season}.</p>}
              {data.retention_only && <p className="muted">Your current team is prioritizing a renewal. The protected-driver rule currently limits these talks to staying with your team.</p>}
            </div>
            <div className="nego-grid">
              {data.offers.map(o => <OfferCard key={`${o.team_id}-${o.start_season}`} offer={o} driverId={driverId} maxRounds={data.max_rounds} onSigned={result => {
            setDone(result);
            onSigned?.(result);
          }} />)}
              {!data.offers.length && <p>No teams have a suitable offer available right now.</p>}
            </div>
          </>}
      </div>
    </div>;
}
