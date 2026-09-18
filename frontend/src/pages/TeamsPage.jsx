import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getTeams } from '../lib/api.js';
export default function TeamsPage() {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getTeams().then(setTeams).catch(console.error).finally(() => setLoading(false));
  }, []);
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  return <div>
      <div className="page-header">
        <h1 className="page-title">Teams</h1>
      </div>

      <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
      gap: 12
    }}>
        {teams.map(t => <Link key={t.id} to={`/team/${t.id}`} className="team-card-link">
            <div className="card team-card" style={{
          borderTop: `3px solid ${t.color_primary}`
        }}>
              <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12
          }}>
                <div style={{
              width: 36,
              height: 36,
              borderRadius: 4,
              flexShrink: 0,
              background: `linear-gradient(135deg, ${t.color_primary}, ${t.color_secondary})`
            }} />
                <div>
                  <div style={{
                fontWeight: 700,
                color: t.color_primary
              }}>{t.name}</div>
                  <div className="muted" style={{
                fontSize: '0.78rem'
              }}>
                    {t.country}
                    {t.is_fictional ? ' · 🎮 Fictional' : ''}
                  </div>
                </div>
              </div>
            </div>
          </Link>)}
      </div>
    </div>;
}
