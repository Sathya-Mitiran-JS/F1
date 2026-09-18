import { useEffect, useState } from 'react';
import { getTeams, getTeamSponsors, getTeamCompare } from '../lib/api.js';
const DEPTS = ['aero', 'strategy', 'pit_crew', 'engineering', 'budget', 'reliability'];
const TIER_COLOR = {
  title: 'var(--yellow)',
  primary: 'var(--accent,#0090ff)',
  secondary: 'var(--text-2)'
};
function DeptRow({
  dept,
  a,
  b,
  edge,
  colorA,
  colorB
}) {
  const max = Math.max(a, b, 1);
  return <div style={{
    display: 'grid',
    gridTemplateColumns: '1fr 90px 1fr',
    alignItems: 'center',
    gap: 8,
    margin: '4px 0'
  }}>
      <div style={{
      display: 'flex',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: 6
    }}>
        <b style={{
        fontSize: 12,
        color: edge === 'a' ? colorA : 'var(--text-1)'
      }}>{a}</b>
        <div style={{
        width: `${a / max * 100}%`,
        height: 8,
        background: colorA,
        borderRadius: 3,
        minWidth: 4
      }} />
      </div>
      <div className="muted" style={{
      fontSize: 10,
      textAlign: 'center',
      textTransform: 'uppercase'
    }}>{dept.replace('_', ' ')}</div>
      <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 6
    }}>
        <div style={{
        width: `${b / max * 100}%`,
        height: 8,
        background: colorB,
        borderRadius: 3,
        minWidth: 4
      }} />
        <b style={{
        fontSize: 12,
        color: edge === 'b' ? colorB : 'var(--text-1)'
      }}>{b}</b>
      </div>
    </div>;
}
export default function TeamExtras({
  teamId
}) {
  const [teams, setTeams] = useState([]);
  const [sponsors, setSponsors] = useState(null);
  const [rivalId, setRivalId] = useState('');
  const [cmp, setCmp] = useState(null);
  useEffect(() => {
    getTeams().then(setTeams).catch(() => {});
    getTeamSponsors(teamId).then(r => setSponsors(r.sponsors)).catch(() => {});
    setCmp(null);
    setRivalId('');
  }, [teamId]);
  useEffect(() => {
    if (rivalId) getTeamCompare(teamId, rivalId).then(setCmp).catch(() => setCmp(null));
  }, [rivalId, teamId]);
  return <>
      {}
      {sponsors && sponsors.length > 0 && <section className="card" style={{
      marginTop: 16
    }}>
          <h2 className="section-title">🤝 Sponsors</h2>
          <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8
      }}>
            {sponsors.map(s => <div key={s.id} style={{
          padding: '6px 12px',
          borderRadius: 8,
          border: `1px solid ${TIER_COLOR[s.tier] ?? '#333'}`
        }}>
                <b style={{
            fontSize: 13
          }}>{s.sponsor_name}</b>
                <div className="muted" style={{
            fontSize: 10,
            textTransform: 'uppercase'
          }}>{s.tier} · ${s.revenue_base}M base</div>
              </div>)}
          </div>
        </section>}

      {}
      <section className="card" style={{
      marginTop: 16
    }}>
        <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap'
      }}>
          <h2 className="section-title" style={{
          margin: 0
        }}>⚔️ Head-to-Head</h2>
          <select value={rivalId} onChange={e => setRivalId(e.target.value)}>
            <option value="">Compare against…</option>
            {teams.filter(t => t.id !== Number(teamId)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        {!cmp && <p className="muted" style={{
        fontSize: 12,
        marginTop: 8
      }}>Pick a rival team to compare departments, car strength, and recent form.</p>}
        {cmp && <div style={{
        marginTop: 10
      }}>
            <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 90px 1fr',
          textAlign: 'center',
          marginBottom: 8
        }}>
              <b style={{
            color: cmp.a.color
          }}>{cmp.a.name}{cmp.a.epithet ? ` · "${cmp.a.epithet}"` : ''}</b>
              <span className="muted" style={{
            fontSize: 10
          }}>vs</span>
              <b style={{
            color: cmp.b.color
          }}>{cmp.b.name}{cmp.b.epithet ? ` · "${cmp.b.epithet}"` : ''}</b>
            </div>
            {DEPTS.map(d => {
          const edge = cmp.department_edges.find(e => e.dept === d);
          return <DeptRow key={d} dept={d} a={cmp.a.departments[d] ?? 0} b={cmp.b.departments[d] ?? 0} edge={edge?.leader} colorA={cmp.a.color || 'var(--green)'} colorB={cmp.b.color || 'var(--accent,#0090ff)'} />;
        })}
            <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 90px 1fr',
          textAlign: 'center',
          marginTop: 10,
          fontSize: 12
        }}>
              <div><b>{cmp.a.car_strength}</b><div className="muted" style={{
              fontSize: 10
            }}>car · {cmp.a.recent_form_points} recent pts</div></div>
              <span className="muted" style={{
            fontSize: 10,
            alignSelf: 'center'
          }}>STRENGTH</span>
              <div><b>{cmp.b.car_strength}</b><div className="muted" style={{
              fontSize: 10
            }}>car · {cmp.b.recent_form_points} recent pts</div></div>
            </div>
          </div>}
      </section>
    </>;
}
