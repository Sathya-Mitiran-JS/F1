import { useEffect, useState } from 'react';
export default function RacePredictions({
  weekendId
}) {
  const [data, setData] = useState(null),
    [winner, setWinner] = useState(''),
    [podium, setPodium] = useState([]),
    [confidence, setConfidence] = useState(60),
    [message, setMessage] = useState(''),
    [saving, setSaving] = useState(false);
  const load = () => fetch(`/api/experience/prediction/${weekendId}`).then(r => r.json()).then(d => {
    setData(d);
    setWinner(d.saved?.winner_id ?? '');
    setPodium(d.saved?.podium ?? []);
    setConfidence(d.saved?.confidence ?? 60);
  });
  useEffect(() => {
    setData(null);
    load().catch(() => {});
  }, [weekendId]);
  if (!data?.model?.length) return null;
  async function save() {
    setSaving(true);
    try {
      const r = await fetch(`/api/experience/prediction/${weekendId}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            winner_id: Number(winner),
            podium,
            confidence
          })
        }),
        d = await r.json();
      if (!r.ok) throw Error(d.error);
      await load();
      setMessage('Prediction saved before the race.');
    } catch (e) {
      setMessage(e.message);
    } finally {
      setSaving(false);
    }
  }
  return <section className="prediction-lab"><div><div className="experience-kicker">{data.retrospective ? 'GRID-BASED REPLAY' : 'BEFORE LIGHTS OUT'}</div><h2>{data.closed ? 'Prediction scorecard' : 'Who takes the flag?'}</h2><p>Grid position + championship form before this round. A heuristic estimate, not a calibrated forecast.{data.retrospective ? ' This was calculated after the race and is not scored as a pre-race prediction.' : ''}</p><div className="prediction-bars">{data.model.slice(0, 5).map(d => <div key={d.driver_id}><span>{d.name}<small>P{d.grid}</small></span><div><i style={{
              width: `${d.chance}%`,
              background: d.color
            }} /></div><b>{d.chance}%</b></div>)}</div></div><div className="your-prediction"><h3>Your call</h3>{data.closed ? <><strong>{data.saved ? data.correct ? 'You called the winner.' : 'This one went another way.' : 'No pre-race pick recorded.'}</strong><p>{data.saved && <>Your pick: {data.saved.winner_name} · {data.saved.confidence}% confidence<br />Podium picks matched: {data.podium_hits} / {data.saved.podium.length}<br /></>}Winner: {data.winner ?? 'Awaiting classification'}</p>{data.saved && <small>Model’s top pick: {data.model_correct ? 'correct' : 'incorrect'} · saved {new Date(data.saved.saved_at).toLocaleDateString()}</small>}</> : <><label>Race winner<select aria-label="Predicted race winner" value={winner} onChange={e => setWinner(e.target.value)}><option value="">Choose your winner</option>{data.model.map(d => <option key={d.driver_id} value={d.driver_id}>{d.name}</option>)}</select></label><label>Confidence: {confidence}%<input aria-label="Prediction confidence" type="range" min="1" max="100" value={confidence} onChange={e => setConfidence(Number(e.target.value))} /></label><details><summary>Pick up to three podium finishers</summary><div className="podium-picks">{data.model.map(d => <label key={d.driver_id}><input type="checkbox" checked={podium.includes(d.driver_id)} onChange={e => setPodium(p => e.target.checked ? p.length < 3 ? [...p, d.driver_id] : p : p.filter(id => id !== d.driver_id))} />{d.name}</label>)}</div></details><button className="btn btn--primary" disabled={!winner || saving} onClick={save}>{saving ? 'Saving…' : data.saved ? 'Update prediction' : 'Save prediction'}</button></>}{message && <p role="status">{message}</p>}</div></section>;
}
