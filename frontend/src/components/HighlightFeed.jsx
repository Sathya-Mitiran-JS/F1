import { Link } from 'react-router-dom';
const CATEGORY_ICONS = {
  race_win: '🏆',
  milestone_win: '🏆',
  podium_result: '🥈',
  milestone_podium: '🥈',
  fastest_lap: '⚡',
  driver_of_day: '⭐',
  comeback: '🚀',
  dnf_from_lead: '💥',
  first_dnf: '💥',
  team_1_2: '🤝',
  win_streak: '🔥',
  podium_streak: '🔥',
  points_streak: '📈',
  championship_lead: '🏅',
  personal_best: '✨',
  milestone_points: '💰',
  hat_trick: '🎩',
  back_of_grid_win: '🚀',
  from_back_to_points: '🚀',
  max_points: '💯',
  race_notes: '📋',
  win: '🏆',
  podium: '🥈',
  dnf: '💥',
  pole: '🎯'
};
export default function HighlightFeed({
  highlights
}) {
  if (!highlights?.length) return <p className="muted">No highlights yet.</p>;
  return <div className="highlight-list">
      {highlights.map(h => <div key={h.id} className="highlight-item">
          <div className="highlight-icon">
            {CATEGORY_ICONS[h.category] ?? '📌'}
          </div>
          <div className="highlight-body">
            <div className="highlight-headline">{h.headline}</div>
            {h.detail && <div className="highlight-detail">{h.detail}</div>}
            <div className="highlight-meta">
              {h.driver_name && <Link to={`/driver/${h.driver_id}`} className="link">
                  {h.driver_name}
                </Link>}
              {h.driver_name && h.race_name && ' · '}
              {h.race_name && <Link to={`/race/${h.race_weekend_id}`} className="link">
                  {h.race_name}
                </Link>}
            </div>
          </div>
        </div>)}
    </div>;
}
