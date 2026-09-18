import { useEffect, useState } from 'react';
const fmt = n => Number(n ?? 0).toLocaleString();
const icons = {
  driver: '🏎',
  fan: '💬',
  pundit: '🎙',
  team: '🏁'
};
export default function DriverRaceSocial({
  driver,
  onLoaded
}) {
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null),
    [weekend, setWeekend] = useState(''),
    [voice, setVoice] = useState('all'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true,
      timer;
    setBusy(true);
    setError('');
    const read = () => fetch(`/api/driver/${driver.id}/social${weekend ? `?weekendId=${weekend}` : ''}`).then(async r => {
      if (!r.ok) throw Error('Unable to load this race’s social feed.');
      return r.json();
    }).then(d => {
      if (!active) return;
      setData(d);
      onLoaded?.(d);
      if (d.writing?.status === 'pending') timer = setTimeout(read, 5000);
    }).catch(e => {
      if (active) setError(e.message);
    }).finally(() => {
      if (active) setBusy(false);
    });
    read();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [driver.id, weekend, onLoaded, revision]);
  const [consentOpen, setConsentOpen] = useState(false),
    [consentBusy, setConsentBusy] = useState(false);
  const enableWriting = async () => {
    setConsentBusy(true);
    try {
      const res = await fetch('/api/social/writing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          enabled: true,
          consent: 'race-social-groq'
        })
      });
      if (!res.ok) throw Error('Could not enable AI writing.');
      setConsentOpen(false);
      const next = await fetch(`/api/driver/${driver.id}/social${weekend ? `?weekendId=${weekend}` : ''}`).then(r => r.json());
      setData(next);
      onLoaded?.(next);
      setWeekend(String(next.selected_race.weekend_id));
      setRevision(v => v + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setConsentBusy(false);
    }
  };
  if (!data) return <div className="card" role="status">{error || 'Opening the post-race conversation…'}</div>;
  const r = data.selected_race,
    p = data.performance,
    posts = data.feed.filter(p => voice === 'all' || p.kind === voice),
    aud = data.audience;
  if (!r) return <div className="card">Social coverage starts with the first recorded race.</div>;
  return <section className="driver-race-social" style={{
    '--team-color': r.team_color ?? '#C491FF'
  }}>
  <div className="card race-social-header"><div className="experience-kicker">THE POST-RACE CONVERSATION</div><h2>{driver.name} · Social</h2><div className="race-social-controls"><label>Race<select className="input-field" aria-label="Social race" value={weekend || r.weekend_id} onChange={e => {
            setWeekend(e.target.value);
            setVoice('all');
          }}>{[...new Set(data.races.map(x => x.year))].map(y => <optgroup key={y} label={`${y} season`}>{data.races.filter(x => x.year === y).map(x => <option key={x.weekend_id} value={x.weekend_id}>R{x.round_number} · {x.race_name} · {x.dnf ? 'DNF' : `P${x.finish}`}</option>)}</optgroup>)}</select></label><label>Voices<select className="input-field" aria-label="Social voices" value={voice} onChange={e => setVoice(e.target.value)}><option value="all">All voices</option>{['driver', 'fan', 'pundit', 'team'].map(v => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}</select></label></div>
   {error && <p role="alert">{error}</p>}{busy && <p role="status">Loading the selected race…</p>}
   <div className="race-social-score"><div><small>QUALIFYING</small><b>{r.qualifying ? `P${r.qualifying}` : '—'}</b></div><div><small>START → FINISH</small><b>{r.grid ? `P${r.grid}` : '—'} → {r.dnf ? 'DNF' : `P${r.finish}`}</b></div><div><small>RACE POINTS</small><b>{r.points}</b></div><div><small>{data.post_count} POSTS</small><b>{p.label}</b></div></div>
  {(p.incidents ?? []).map(e => <p className="entry-status" key={e.id}>{e.summary ?? (e.kind === 'penalty_notice' ? `${e.seconds ? e.seconds + 's ' : ''}penalty · classified P${e.classified_finish ?? '?'} · on-track finish not supplied` : e.kind === 'penalty' ? `P${e.on_track_finish} on track → P${e.classified_finish} classified${e.seconds ? ' · ' + e.seconds + 's penalty' : ''}` : `${e.final_lap ? 'Final-lap retirement' : e.lap ? 'Retired on lap ' + e.lap : 'Retirement'}${e.position ? ' after reaching P' + e.position : ''}${e.cause ? ' · ' + e.cause : ''}`)}</p>)}
  </div>
  <div className="race-social-context"><div className="card"><div className="experience-kicker">EARNED SIGNATURE</div><h3>{data.signature?.name}</h3><p>{data.signature?.blurb}</p></div><div className="card"><div className="experience-kicker">AUDIENCE AFTER THIS RACE</div>{aud ? <><h3>{fmt(aud.followers)} <span style={{
              color: aud.delta < 0 ? '#FF807A' : '#52E0BC'
            }}>{aud.delta >= 0 ? '+' : ''}{fmt(aud.delta)}</span></h3><p>{aud.reason}</p></> : <p>Race-by-race audience tracking begins with your post-Monza game career.</p>}<small>Modeled in-universe audience. Qualifying, grid-to-finish change, result, recorded mistakes and standout moments affect growth.</small></div></div>
  {(data.note_flags ?? []).map(f => <p className="entry-status" key={f}>{f}</p>)}
  {data.note_facts?.length > 0 && <details className="card race-social-notes"><summary>Race notes behind these reactions</summary>{data.note_facts.map((n, i) => <p key={i}>{n}</p>)}</details>}
  <div className="social-community-toolbar"><p className="social-fiction-label">A fictional fan conversation · {posts.length} posts{data.writing?.ready ? ' · AI-written' : ''}</p>{!data.writing?.enabled && <button className="btn btn-secondary" onClick={() => setConsentOpen(v => !v)}>Enable AI writing</button>}{data.writing?.status === 'pending' && <small role="status">Fresh conversation is being written. These reactions stay available.</small>}{data.writing?.status === 'paused' && <small>AI writing is paused. Local conversations remain available.</small>}</div>
  {consentOpen && <div className="card social-writing-consent"><h3>Write more varied conversations with Groq</h3><p>This uses your configured Groq API. Driver names, teams, race results, qualifying, race notes and recent form are sent to Groq to write fictional posts, then saved in your game. This enables writing for driver race feeds you open and the latest race across the grid.</p><button className="btn btn-primary" disabled={consentBusy} onClick={enableWriting}>{consentBusy ? 'Enabling…' : 'Allow race details to Groq'}</button> <button className="btn btn-secondary" onClick={() => setConsentOpen(false)}>Keep local</button></div>}
  <div className="social-feed" aria-busy={busy}>{posts.map(p => <article key={p.id} className={`social-post social-post--${p.kind}${p.reply_to !== null && p.reply_to !== undefined ? ' social-post--reply' : ''}`}><div className="social-post__avatar">{icons[p.kind]}</div><div className="social-post__body"><div className="social-post__head"><b className="social-post__author">{p.author}</b><span className="social-post__handle">@{p.handle}</span><span className="social-post__tag">{p.kind}</span></div>{p.reply_author && <div className="social-reply-context"><span>↳ Replying to @{p.reply_author}</span><q>{p.reply_excerpt}</q></div>}<div className="social-post__text">{p.text}</div><div className="social-post__context">{p.time}</div><div className="social-post__stats"><span title="replies">💬 {p.replies_fmt}</span><span title="reposts">🔁 {p.reposts_fmt}</span><span title="likes">♡ {p.likes_fmt}</span></div></div></article>)}</div>
 </section>;
}
