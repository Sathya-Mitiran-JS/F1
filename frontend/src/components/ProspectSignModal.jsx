import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProspectDeal, counterProspect, promoteProspectApi } from '../lib/api.js';
export default function ProspectSignModal({
  prospectId,
  teamId,
  onClose,
  onSigned
}) {
  const [deal, setDeal] = useState(null);
  const [error, setError] = useState(null);
  const [ask, setAsk] = useState(null);
  const [response, setResponse] = useState(null);
  const [signing, setSigning] = useState(false);
  useEffect(() => {
    getProspectDeal(prospectId, teamId).then(d => {
      setDeal(d);
      if (d.proposed) setAsk({
        ...d.proposed
      });
    }).catch(e => setError(e.message));
  }, [prospectId, teamId]);
  const table = async () => {
    setError(null);
    try {
      setResponse(await counterProspect(prospectId, ask));
    } catch (e) {
      setError(e.message);
    }
  };
  const sign = async () => {
    setSigning(true);
    setError(null);
    try {
      onSigned(await promoteProspectApi(prospectId, teamId, response.terms));
    } catch (e) {
      setError(e.message);
      setSigning(false);
    }
  };
  return <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{
      maxWidth: 560
    }} onClick={e => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>✕</button>
        {error && <p className="nego-error">{error}</p>}
        {!deal ? <div className="loading"><div className="spinner" /></div> : <>
            <h2 style={{
          margin: 0
        }}>Sign {deal.prospect.name}</h2>
            <div className="muted" style={{
          fontSize: 12,
          marginTop: 3
        }}>
              <span className="badge badge--sprint" style={{
            marginRight: 6
          }}>{deal.prospect.series}</span>
              {deal.prospect.archetype} · {deal.prospect.nationality} · age {deal.prospect.age} · hype {deal.prospect.hype} → {deal.team.name}
            </div>

            {!deal.available ? <p className="nego-warn" style={{
          marginTop: 14
        }}>🚫 {deal.reason}</p> : <>
                {}
                {deal.displaced ? <div className={`prospect-replace${deal.displaced.notable ? ' prospect-replace--warn' : ''}`}>
                    <div>Takes the seat of{' '}
                      <Link className="link" to={`/driver/${deal.displaced.id}`}><b>{deal.displaced.name}</b></Link>
                      {' '}from <b>{deal.start_season}</b></div>
                    <div className="muted" style={{
              fontSize: 11,
              marginTop: 2
            }}>
                      Out of contract after {deal.displaced.contract_end} · {deal.displaced.titles > 0 ? `${deal.displaced.titles}× champion · ` : ''}{deal.displaced.wins} wins · ${deal.displaced.market_value}M
                    </div>
                    {deal.displaced.notable && <div className="prospect-warn">⚠ You're dropping a proven front-runner. Are you sure?</div>}
                  </div> : <div className="prospect-replace">✓ Open seat at {deal.team.name} from {deal.start_season} — nobody dropped.</div>}

                {}
                <div className="nego-counter" style={{
            marginTop: 12
          }}>
                  <label>Salary ($M/yr): <b>{ask.salary_m}</b>
                    <input type="range" min="1" max="15" step="0.5" value={ask.salary_m} onChange={e => {
                setAsk(a => ({
                  ...a,
                  salary_m: Number(e.target.value)
                }));
                setResponse(null);
              }} />
                  </label>
                  <label>Length (years): <b>{ask.years}</b>
                    <input type="range" min="1" max="4" value={ask.years} onChange={e => {
                setAsk(a => ({
                  ...a,
                  years: Number(e.target.value)
                }));
                setResponse(null);
              }} />
                  </label>
                </div>

                {!response && <div className="nego-actions">
                    <button className="btn btn--primary" onClick={table}>Table the offer</button>
                    <button className="btn" onClick={onClose}>Cancel</button>
                  </div>}
                {response && <div className={`nego-response ${response.accepted ? 'nego-response--ok' : 'nego-response--no'}`}>
                    <p>{response.accepted ? '✅ ' : '🤝 '}{response.message}</p>
                    {response.accepted ? <div className="nego-actions">
                        <button className="btn btn--primary" disabled={signing} onClick={sign}>
                          {signing ? 'Signing…' : `Confirm — sign ${deal.prospect.name.split(' ').pop()}`}
                        </button>
                        <button className="btn" onClick={() => setResponse(null)}>Adjust</button>
                      </div> : <button className="btn" onClick={() => setResponse(null)}>Revise offer</button>}
                  </div>}
              </>}
          </>}
      </div>
    </div>;
}
