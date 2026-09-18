import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
const STATIC_NAV_GROUPS = [{
  label: 'Competitors',
  links: [{
    to: '/drivers',
    label: 'Drivers'
  }, {
    to: '/teams',
    label: 'Teams'
  }, {
    to: '/teammates',
    label: 'Teammate Battles'
  }]
}, {
  label: 'Stats',
  links: [{
    to: '/stats',
    label: 'Stats Engine'
  }, {
    to: '/crazy-stats',
    label: 'Records & Stats'
  }, {
    to: '/records',
    label: 'All-Time Records'
  }, {
    to: '/rankings',
    label: 'Top 10 Rankings'
  }]
}, {
  label: 'Universe',
  links: [{
    to: '/paddock',
    label: 'The Paddock'
  }, {
    to: '/universe',
    label: 'The Universe'
  }, {
    to: '/news',
    label: 'Paddock News'
  }, {
    to: '/museum',
    label: 'F1 Museum'
  }, {
    to: '/awards',
    label: 'Awards'
  }, {
    to: '/hall-of-fame',
    label: 'Hall of Fame'
  }]
}, {
  label: 'Manage',
  links: [{
    to: '/entry',
    label: 'Enter Results'
  }, {
    to: '/elimination',
    label: 'Team Elimination'
  }]
}];
export default function Layout() {
  const [seasonInfo, setSeasonInfo] = useState(null);
  const [archivedSeasons, setArchivedSeasons] = useState([]);
  const location = useLocation();
  useEffect(() => {
    fetch('/api/seasons').then(r => r.json()).then(seasons => {
      const current = seasons.find(s => s.is_current);
      const archived = seasons.filter(s => !s.is_current).sort((a, b) => b.year - a.year);
      setSeasonInfo(current ?? seasons[0] ?? null);
      setArchivedSeasons(archived);
    }).catch(() => {});
  }, [location.pathname]);
  return <div className="shell">
      <nav className="topnav">
        <span className="topnav-logo">Grid26</span>
        <div className="topnav-divider" />
        <span className="topnav-sub">THE FORMULA 1 ARCHIVE</span>
        <div className="topnav-right">
          {seasonInfo && <span className={`season-pill season-pill--${seasonInfo.locked ? 'locked' : 'live'}`}>
              {seasonInfo.year} · GAME CAREER
            </span>}
        </div>
      </nav>

      <aside className="sidebar">
        {}
        <div>
          <div className="sidebar-section">Season</div>
          {[{
          to: '/',
          label: 'Home',
          end: true
        }, {
          to: '/standings',
          label: 'Standings'
        }, {
          to: `/season/${seasonInfo?.year ?? ''}`,
          label: `${seasonInfo?.year ?? '…'} Season`
        }, {
          to: '/calendar',
          label: 'Calendar'
        }, {
          to: `/season/${seasonInfo?.year ?? ''}`,
          label: 'Season Control'
        }].map(({
          to,
          label: lbl,
          end
        }) => <NavLink key={lbl} to={to} end={end} className={({
          isActive
        }) => `sidebar-link${isActive ? ' active' : ''}`}>
              <span className="sidebar-dot" />
              {lbl}
            </NavLink>)}
        </div>

        {}
        {archivedSeasons.length > 0 && <div>
            <div className="sidebar-section">Season library</div>
            {archivedSeasons.map(s => <NavLink key={s.year} to={`/season/${s.year}`} className={({
          isActive
        }) => `sidebar-link${isActive ? ' active' : ''}`}>
                <span className="sidebar-dot" />
                {s.year} <span className={`sidebar-origin ${s.origin === 'real' ? 'real' : 'sim'}`}>{s.origin === 'real' ? 'REAL' : s.origin === 'mixed' ? 'MIXED' : 'SIM'}</span>
              </NavLink>)}
          </div>}

        {STATIC_NAV_GROUPS.map(({
        label,
        links
      }) => <div key={label}>
            <div className="sidebar-section">{label}</div>
            {links.map(({
          to,
          label: lbl,
          end
        }) => <NavLink key={to} to={to} end={end} className={({
          isActive
        }) => `sidebar-link${isActive ? ' active' : ''}`}>
                <span className="sidebar-dot" />
                {lbl}
              </NavLink>)}
          </div>)}

        {}
      </aside>

      <main className="main-content">
        <div className="timeline-boundary"><span><i />REAL HISTORY THROUGH MONZA 2026</span><span>YOUR GAME CAREER CONTINUES AFTER ROUND 13</span></div>
        <Outlet />
      </main>
    </div>;
}
