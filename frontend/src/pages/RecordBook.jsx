import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
const number = v => typeof v === 'number' ? v.toLocaleString('en-US', {
  maximumFractionDigits: 2
}) : v;
export default function RecordBook({
  initialCategory = 'Career'
}) {
  const [scope, setScope] = useState('real'),
    [category, setCategory] = useState(initialCategory),
    [query, setQuery] = useState(''),
    [data, setData] = useState(null),
    [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError('');
    setData(null);
    fetch(`/api/history/records?scope=${scope}`).then(r => {
      if (!r.ok) throw Error('Unable to load records.');
      return r.json();
    }).then(d => {
      if (live) setData(d);
    }).catch(e => {
      if (live) setError(e.message);
    });
    return () => {
      live = false;
    };
  }, [scope]);
  useEffect(() => setCategory(initialCategory), [initialCategory]);
  const categories = ['Career', 'Seasons', 'Milestones', 'Races', 'Streaks', 'Constructors', 'Racecraft', 'Reliability', 'Championships'];
  const cards = data?.cards.filter(c => query ? `${c.title} ${c.category}`.toLowerCase().includes(query.toLowerCase()) : c.category === category) ?? [];
  return <div className="archive-page">
  <div className="archive-eyebrow">THE RECORD BOOK <span>1950 — MONZA 2026</span></div>
  <header className="archive-hero"><div><h1>History, measured.</h1><p>Every era. Every contender. A complete historical foundation for your alternate Formula 1 timeline.</p></div><div className="archive-cutoff"><span>REAL-WORLD CUTOFF</span><strong>06 SEP 2026</strong><small>Italian Grand Prix · Monza</small></div></header>
  <div className="archive-toolbar"><div className="archive-segment" aria-label="Record scope">{[['real', 'Real history'], ['combined', 'History + game career']].map(([key, label]) => <button key={key} aria-pressed={scope === key} className={scope === key ? 'selected' : ''} onClick={() => setScope(key)}>{label}</button>)}</div><label className="archive-search"><span>Find a record</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Wins, poles, age…" type="search" /></label></div>
  <div className={`archive-scope-note ${scope === 'combined' ? 'is-sim' : ''}`}><i />{scope === 'real' ? 'Verified results through Monza 2026. Played and simulated achievements are excluded.' : 'Real history through Monza 2026, plus your saved results after Monza. Locking a result does not change its origin.'}</div>
  <nav className="archive-categories" aria-label="Record categories">{categories.map(c => <button key={c} className={category === c && !query ? 'selected' : ''} onClick={() => {
        setCategory(c);
        setQuery('');
      }}>{c}<span>{data?.cards.filter(x => x.category === c).length ?? '—'}</span></button>)}</nav>
  {error ? <div role="alert" className="info-banner">{error} Refresh to retry.</div> : !data ? <div className="loading"><div className="spinner" />Loading the record book…</div> : <>
   <div className="archive-section-heading"><h2>{query ? 'Search results' : category} records</h2><span>{cards.length} leaderboards · Top 10 places, including ties</span></div>
   <div className="record-grid">{cards.map((c, index) => <article className="record-card" key={c.id}><header><span className="record-index">{String(index + 1).padStart(2, '0')}</span><h3>{c.title}</h3><span className="record-unit">{c.unit}</span></header><p className="record-definition">{c.note}</p><div className="record-table-wrap"><table className="record-table"><thead><tr><th scope="col">Rank</th><th scope="col">{c.category === 'Constructors' ? 'Constructor' : 'Driver'}</th><th scope="col">{c.unit}</th></tr></thead><tbody>{c.rows.map((r, i) => <tr key={`${r.name}-${i}`} className={r.rank === 1 ? 'record-leader' : ''}><td>{String(r.rank).padStart(2, '0')}</td><td><div className="record-name">{r.driver_id ? <Link to={`/driver/${r.driver_id}`}>{r.name}</Link> : r.name}{r.source !== 'real' && <span className="origin-tag origin-sim">{r.source === 'played' ? 'PLAYED' : r.source === 'simulation' ? 'SIM' : 'GAME'}</span>}</div>{r.detail && <small>{r.detail}</small>}{scope === 'combined' && (r.simulated > 0 || r.played > 0 || r.game > 0) && <small>{number(r.real)} real{r.game > 0 ? ` + ${number(r.game)} game career` : ''}{r.played > 0 ? ` + ${number(r.played)} played` : ''}{r.simulated > 0 ? ` + ${number(r.simulated)} ${r.played === undefined ? 'game career' : 'simulated'}` : ''}</small>}</td><td>{r.display ?? number(r.value)}</td></tr>)}</tbody></table></div>{c.rows.length === 0 && <p className="record-definition">No qualifying results in this scope.</p>}</article>)}</div>
   {cards.length === 0 && <p className="muted">No matching record categories.</p>}
   <footer className="archive-sources"><div><strong>Built from the full historical field.</strong><p>{number(data.historyRaces)} championship Grands Prix, including the 1950–1960 Indianapolis 500. {data.cards.length} leaderboards. {scope === 'combined' ? `${data.playedRaces ?? 0} played + ${data.simulatedRaces} generated Grands Prix added.` : 'Historical totals are frozen at the cutoff.'}</p><p>Equal values share a competition rank (1, 1, 3). Ties at tenth place are retained. Fewer than ten qualifying subjects are shown without placeholders.</p></div><div><strong>Sources & methodology</strong>{data.sources.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.label} ↗</a>)}<small>Verified {new Date(data.verifiedAt).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'short',
              year: 'numeric'
            })}</small></div></footer>
  </>}
 </div>;
}
