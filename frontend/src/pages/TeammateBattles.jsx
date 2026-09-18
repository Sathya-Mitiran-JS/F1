import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getTeammates } from '../lib/api.js';
function H2HBar({
  label,
  a,
  b,
  color,
  fmt
}) {
  const av = a ?? 0,
    bv = b ?? 0;
  const total = av + bv;
  const aPct = total > 0 ? av / total * 100 : 50;
  const f = fmt ?? (v => v);
  const winA = av > bv,
    winB = bv > av;
  return <div style={{
    display: 'grid',
    gridTemplateColumns: '92px 52px 1fr 52px',
    gap: 10,
    alignItems: 'center',
    marginBottom: 7
  }}>
      <span style={{
      fontSize: 11,
      color: 'var(--text-2)'
    }}>{label}</span>
      <span style={{
      fontSize: 13,
      textAlign: 'right',
      fontWeight: winA ? 700 : 400,
      color: winA ? '#fff' : 'var(--text-2)'
    }}>
        {f(av)}
      </span>
      <div style={{
      height: 10,
      borderRadius: 5,
      overflow: 'hidden',
      display: 'flex',
      background: 'rgba(255,255,255,0.05)'
    }}>
        {total > 0 && <>
            <div style={{
          width: `${aPct}%`,
          background: color,
          transition: 'width .3s'
        }} />
            <div style={{
          flex: 1,
          background: color,
          opacity: 0.32
        }} />
          </>}
      </div>
      <span style={{
      fontSize: 13,
      fontWeight: winB ? 700 : 400,
      color: winB ? '#fff' : 'var(--text-2)'
    }}>
        {f(bv)}
      </span>
    </div>;
}
function Chip({
  icon,
  label,
  value
}) {
  if (!value) return null;
  return <span style={{
    fontSize: 11,
    color: 'var(--text-2)',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 12,
    padding: '3px 10px'
  }}>
      {icon} {value} {label}
    </span>;
}
function garageBattle(p) {
  const share = (a, b) => a + b > 0 ? a / (a + b) : 0.5;
  const score = share(p.quali.a, p.quali.b) * 0.30 + share(p.race_h2h.a, p.race_h2h.b) * 0.40 + share(p.points.a, p.points.b) * 0.30;
  return Math.round(score * 100);
}
function PairCard({
  p
}) {
  const seasonRange = p.seasons.length > 1 ? `${p.seasons[0]}–${p.seasons[p.seasons.length - 1]}` : `${p.seasons[0]}`;
  const battle = garageBattle(p);
  const leader = battle > 52 ? p.a : battle < 48 ? p.b : null;
  const leaderPct = battle > 50 ? battle : 100 - battle;
  return <div className="card" style={{
    borderLeft: `3px solid ${p.team_color || '#888'}`
  }}>
      <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 4
    }}>
        <div style={{
        fontSize: 15,
        fontWeight: 700
      }}>
          <Link to={`/driver/${p.a.id}`} className="link">{p.a.name}</Link>
          <span style={{
          color: 'var(--text-2)',
          fontWeight: 400,
          margin: '0 8px'
        }}>vs</span>
          <Link to={`/driver/${p.b.id}`} className="link">{p.b.name}</Link>
        </div>
        <div style={{
        fontSize: 11,
        color: 'var(--text-2)'
      }}>
          <span style={{
          color: p.team_color,
          fontWeight: 600
        }}>{p.team}</span>
          {' · '}{seasonRange}{' · '}{p.races} races together
        </div>
      </div>

      {}
      <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      margin: '8px 0 12px',
      padding: '8px 12px',
      borderRadius: 8,
      background: 'rgba(255,255,255,0.03)',
      border: '1px solid rgba(255,255,255,0.07)'
    }}>
        <span style={{
        fontSize: 10,
        letterSpacing: '.08em',
        textTransform: 'uppercase',
        color: 'var(--text-2)'
      }}>Garage battle</span>
        <div style={{
        flex: 1,
        height: 8,
        borderRadius: 4,
        overflow: 'hidden',
        display: 'flex',
        background: 'rgba(255,255,255,0.06)'
      }}>
          <div style={{
          width: `${battle}%`,
          background: p.team_color
        }} />
          <div style={{
          flex: 1,
          background: p.team_color,
          opacity: 0.28
        }} />
        </div>
        <b style={{
        fontSize: 12,
        whiteSpace: 'nowrap'
      }}>
          {leader ? `${leader.name.split(' ').pop()} leads ${leaderPct}–${100 - leaderPct}` : 'Dead even'}
        </b>
      </div>

      {p.avg_gap != null && <div style={{
      fontSize: 11,
      color: 'var(--text-2)',
      marginBottom: 6
    }}>
          Average finishing gap: <b style={{
        color: '#fff'
      }}>
            {Math.abs(p.avg_gap).toFixed(2)} places
          </b> in favour of {p.avg_gap < 0 ? p.a.name.split(' ').pop() : p.b.name.split(' ').pop()}
          {p.championship_finishes?.length > 0 && <> · Championship finishes: {p.championship_finishes.map(c => `${c.season}: P${c.a ?? '—'} vs P${c.b ?? '—'}`).join(' · ')}</>}
        </div>}

      <H2HBar label="Qualifying" a={p.quali.a} b={p.quali.b} color={p.team_color} />
      <H2HBar label="Race" a={p.race_h2h.a} b={p.race_h2h.b} color={p.team_color} />
      {p.sprints > 0 && <H2HBar label="Sprints" a={p.sprint_h2h.a} b={p.sprint_h2h.b} color={p.team_color} />}
      <H2HBar label="Wins" a={p.wins.a} b={p.wins.b} color={p.team_color} />
      <H2HBar label="Podiums" a={p.podiums.a} b={p.podiums.b} color={p.team_color} />
      <H2HBar label="Poles" a={p.poles.a} b={p.poles.b} color={p.team_color} />
      <H2HBar label="Points" a={p.points.a} b={p.points.b} color={p.team_color} fmt={v => Math.round(v)} />

      <div style={{
      display: 'flex',
      gap: 8,
      flexWrap: 'wrap',
      marginTop: 10
    }}>
        <Chip icon="🥇🥈" label="team 1-2 finishes" value={p.one_twos} />
        <Chip icon="🏆🏆" label="double podiums" value={p.double_podiums} />
        <Chip icon="💰" label="double points hauls" value={p.double_points} />
        <Chip icon="💥" label="double DNFs" value={p.double_dnfs} />
      </div>
    </div>;
}
export default function TeammateBattles() {
  const [pairs, setPairs] = useState(null);
  const [team, setTeam] = useState('');
  useEffect(() => {
    getTeammates().then(setPairs).catch(console.error);
  }, []);
  if (!pairs) return <div className="loading"><div className="spinner" /></div>;
  const teams = [...new Set(pairs.map(p => p.team))].sort();
  const shown = pairs.filter(p => !team || p.team === team);
  return <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Teammate Battles</h1>
          <p className="muted">Head-to-head only while sharing a garage — stats cover the seasons each pair actually raced together (Grid26 era, 2026–)</p>
        </div>
        <select className="input-field" style={{
        width: 'auto',
        fontSize: 12,
        padding: '6px 10px'
      }} value={team} onChange={e => setTeam(e.target.value)}>
          <option value="">All teams</option>
          {teams.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))',
      gap: 16
    }}>
        {shown.map((p, i) => <PairCard key={i} p={p} />)}
      </div>
    </div>;
}
