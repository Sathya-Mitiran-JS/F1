import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getNews, getSeasons } from '../lib/api.js';
const SOURCE_STYLE = {
  formula1: {
    label: 'Formula1.com',
    color: '#e10600'
  },
  espn: {
    label: 'ESPN F1',
    color: '#cc0000'
  },
  sky: {
    label: 'Sky Sports F1',
    color: '#4fc3f7'
  },
  motorsport: {
    label: 'Motorsport.com',
    color: '#f5c518'
  },
  tabloid: {
    label: 'The Paddock Insider',
    color: '#ff87bc'
  }
};
const CATEGORIES = ['race_report', 'championship', 'rivalry', 'technical', 'controversy', 'record', 'transfer_rumor', 'driver_spotlight'];
const catLabel = c => c.replace(/_/g, ' ');
export default function News() {
  const [items, setItems] = useState(null);
  const [seasons, setSeasons] = useState([]);
  const [season, setSeason] = useState('');
  const [source, setSource] = useState('');
  const [category, setCategory] = useState('');
  useEffect(() => {
    getSeasons().then(setSeasons).catch(() => {});
  }, []);
  useEffect(() => {
    getNews({
      season: season || undefined,
      source: source || undefined,
      category: category || undefined,
      limit: 80
    }).then(setItems).catch(console.error);
  }, [season, source, category]);
  return <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Paddock News</h1>
          <p className="muted">The Grid26 media world — five outlets, five agendas, one championship.</p>
        </div>
        <div style={{
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap'
      }}>
          <select className="input-field" style={{
          width: 'auto',
          fontSize: 12
        }} value={season} onChange={e => setSeason(e.target.value)}>
            <option value="">All seasons</option>
            {seasons.map(s => <option key={s.year} value={s.year}>{s.year}</option>)}
          </select>
          <select className="input-field" style={{
          width: 'auto',
          fontSize: 12
        }} value={source} onChange={e => setSource(e.target.value)}>
            <option value="">All sources</option>
            {Object.entries(SOURCE_STYLE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select className="input-field" style={{
          width: 'auto',
          fontSize: 12
        }} value={category} onChange={e => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{catLabel(c)}</option>)}
          </select>
        </div>
      </div>

      {!items ? <div className="loading"><div className="spinner" /></div> : <div className="news-feed">
          {items.length === 0 && <p className="muted">No stories match — race results generate news automatically.</p>}
          {items.map(n => {
        const src = SOURCE_STYLE[n.source] ?? {
          label: n.source,
          color: 'var(--text-1)'
        };
        return <article key={n.id} className={`news-card${n.importance >= 5 ? ' news-card--breaking' : ''}`}>
                <div className="news-meta">
                  <span className="news-source" style={{
              color: src.color,
              borderColor: `${src.color}55`
            }}>{src.label}</span>
                  <span className="badge badge--locked">{catLabel(n.category)}</span>
                  {n.importance >= 5 && <span className="news-breaking">BREAKING</span>}
                  <span className="muted" style={{
              marginLeft: 'auto',
              fontSize: 10
            }}>
                    {n.season}{n.round_number ? ` · R${n.round_number}` : ''}{n.race_name ? ` · ${n.race_name}` : ''}
                  </span>
                </div>
                <h2 className="news-headline">{n.headline}</h2>
                {n.summary && <p className="news-summary">{n.summary}</p>}
                {n.drivers?.length > 0 && <div className="news-tags">
                    {n.drivers.map(d => <Link key={d.id} to={`/driver/${d.id}`} className="news-tag">{d.name}</Link>)}
                    {n.team_name && <span className="news-tag">{n.team_name}</span>}
                  </div>}
              </article>;
      })}
        </div>}
    </div>;
}
