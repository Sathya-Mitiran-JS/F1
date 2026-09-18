import { useEffect, useState } from 'react';
export default function RaceNoteInterpretation({
  weekendId,
  notes,
  results,
  laps
}) {
  const [state, setState] = useState(null);
  const draft = JSON.stringify({
    notes,
    results: results.map(r => ({
      driver_id: r.driver_id,
      dnf: r.dnf,
      dnf_reason: r.dnf_reason,
      finishing_position: r.finishing_position
    })),
    lap_count: laps || null
  });
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState({
      loading: true
    });
    const timer = setTimeout(() => fetch(`/api/experience/notes/${weekendId}/preview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: draft,
      signal: controller.signal
    }).then(async r => {
      if (!r.ok) throw Error('Unable to interpret the notes right now.');
      return r.json();
    }).then(d => {
      if (active) setState(d);
    }).catch(e => {
      if (active && e.name !== 'AbortError') setState({
        error: e.message
      });
    }), 350);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [weekendId, draft]);
  if (!notes.trim() && !results.some(r => /penalt|failure|crash/i.test(r.dnf_reason ?? ''))) return null;
  const describe = e => e.summary ?? (e.kind === 'penalty' ? `P${e.on_track_finish} on track → P${e.classified_finish} classified${e.seconds ? ` · ${e.seconds}s penalty` : ''}` : e.kind === 'penalty_notice' ? `${e.seconds ? `${e.seconds}s ` : ''}penalty · on-track finish not supplied` : e.kind === 'retirement' ? `${e.final_lap ? 'Final-lap' : e.lap ? `Lap ${e.lap}` : 'Unknown-lap'} retirement${e.position ? ` · reached P${e.position}` : ''}${e.cause ? ` · ${e.cause}` : ''}` : e.kind);
  return <div className="card" aria-live="polite"><div className="experience-kicker">HOW YOUR NOTES WILL SHAPE THE RACE</div>{state?.loading ? <p>Reading the notes…</p> : state?.error ? <p>{state.error}</p> : <>{state?.events?.map(e => <p key={e.id}><strong>{e.name}</strong> · {describe(e)}</p>)}{state?.flags?.map(f => <p className="entry-status" key={f}>{f}</p>)}{!state?.events?.length && !state?.flags?.length && <p>No penalty, incident or finishing-gap anchors found. Your notes are retained for the report and reactions; unrecorded lap movements remain estimates.</p>}<small>Updates automatically as you edit. These same interpretations drive reconstruction and social reactions when you save.</small></>}</div>;
}
