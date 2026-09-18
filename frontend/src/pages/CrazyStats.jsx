import { useEffect, useState } from 'react';
import { getCrazyStats, getHighlights } from '../lib/api.js';
import HighlightFeed from '../components/HighlightFeed.jsx';
function StatRow({
  label,
  value,
  sub
}) {
  if (!value) return null;
  return <div className="crazy-stat-row">
      <div className="crazy-stat-label">{label}</div>
      <div className="crazy-stat-value">{value}</div>
      {sub && <div className="crazy-stat-sub muted">{sub}</div>}
    </div>;
}
function ageDays(days) {
  if (!days) return null;
  const y = Math.floor(days / 365);
  const d = days % 365;
  return `${y} years, ${d} days`;
}
export default function CrazyStats() {
  const [stats, setStats] = useState(null);
  const [highlights, setHighlights] = useState([]);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [tab, setTab] = useState('stats');
  const [loading, setLoading] = useState(true);
  const LIMIT = 20;
  useEffect(() => {
    getCrazyStats().then(setStats).catch(console.error).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    getHighlights(LIMIT, page * LIMIT).then(r => {
      setHighlights(r.highlights ?? []);
      setTotal(r.total ?? 0);
    }).catch(console.error);
  }, [page]);
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  const s = stats || {};
  return <div>
      <div className="page-header">
        <h1 className="page-title">Crazy Stats</h1>
      </div>

      <div className="tabs">
        <button className={`tab${tab === 'stats' ? ' active' : ''}`} onClick={() => setTab('stats')}>
          Records &amp; Stats
        </button>
        <button className={`tab${tab === 'highlights' ? ' active' : ''}`} onClick={() => setTab('highlights')}>
          Highlight Feed
        </button>
      </div>

      {tab === 'stats' && <div className="card">
          <h3 className="section-title" style={{
        marginBottom: 12
      }}>Career Records</h3>
          <div className="crazy-stats-grid">
            <StatRow label="🏆 Most Wins (all-time)" value={s.most_wins?.driver} sub={s.most_wins ? `${s.most_wins.count} wins` : null} />
            <StatRow label="🥇 Most Podiums (all-time)" value={s.most_podiums?.driver} sub={s.most_podiums ? `${s.most_podiums.count} podiums` : null} />
            <StatRow label="🎯 Most Poles (all-time)" value={s.most_poles?.driver} sub={s.most_poles ? `${s.most_poles.count} poles` : null} />
            <StatRow label="⚡ Most Fastest Laps (all-time)" value={s.most_fastest_laps?.driver} sub={s.most_fastest_laps ? `${s.most_fastest_laps.count} fastest laps` : null} />
            <StatRow label="🏅 Most Championships" value={s.most_championships?.driver} sub={s.most_championships ? `${s.most_championships.count} world title${s.most_championships.count !== 1 ? 's' : ''}` : null} />
            <StatRow label="🚦 Most Race Starts (all-time)" value={s.most_race_starts?.driver} sub={s.most_race_starts ? `${s.most_race_starts.count} starts` : null} />
            <StatRow label="📋 Most Driver of the Day" value={s.most_driver_of_day?.driver} sub={s.most_driver_of_day ? `${s.most_driver_of_day.count} awards` : null} />
            <StatRow label="💥 Most DNFs (all-time)" value={s.most_dnfs?.driver} sub={s.most_dnfs ? `${s.most_dnfs.count} retirements` : null} />
            <StatRow label="🏎 Best Win Rate" value={s.best_win_rate ? `${s.best_win_rate.driver}` : null} sub={s.best_win_rate ? `${s.best_win_rate.win_pct}% (${s.best_win_rate.wins}W from ${s.best_win_rate.starts} starts)` : null} />
            <StatRow label="📊 Best Avg Finishing Position" value={s.best_avg_finish?.driver} sub={s.best_avg_finish ? `P${s.best_avg_finish.avg_finish} avg over ${s.best_avg_finish.races} races` : null} />
            <StatRow label="🏁 Most Wins Without a Title" value={s.most_wins_no_championship?.driver} sub={s.most_wins_no_championship ? `${s.most_wins_no_championship.wins} wins, 0 championships` : null} />
          </div>

          <h3 className="section-title" style={{
        margin: '20px 0 12px'
      }}>Single-Season Records</h3>
          <div className="crazy-stats-grid">
            <StatRow label="💰 Most Points in a Season" value={s.highest_points_single_season ? `${s.highest_points_single_season.driver} (${s.highest_points_single_season.season})` : null} sub={s.highest_points_single_season ? s.highest_points_single_season.detail ?? `${s.highest_points_single_season.pts} pts` : null} />
            <StatRow label="🏆 Most Wins in a Season" value={s.most_wins_single_season ? `${s.most_wins_single_season.driver} (${s.most_wins_single_season.season})` : null} sub={s.most_wins_single_season ? s.most_wins_single_season.detail ?? `${s.most_wins_single_season.wins} wins` : null} />
            <StatRow label="🥇 Most Podiums in a Season" value={s.most_podiums_single_season ? `${s.most_podiums_single_season.driver} (${s.most_podiums_single_season.season})` : null} sub={s.most_podiums_single_season ? s.most_podiums_single_season.detail ?? `${s.most_podiums_single_season.podiums} podiums` : null} />
            <StatRow label="🎯 Most Poles in a Season" value={s.most_poles_single_season ? `${s.most_poles_single_season.driver} (${s.most_poles_single_season.season})` : null} sub={s.most_poles_single_season ? s.most_poles_single_season.detail ?? `${s.most_poles_single_season.poles} poles` : null} />
            <StatRow label="💀 Most DNFs in a Season" value={s.most_dnfs_single_season ? `${s.most_dnfs_single_season.driver} (${s.most_dnfs_single_season.season})` : null} sub={s.most_dnfs_single_season ? `${s.most_dnfs_single_season.dnfs} retirements` : null} />
            <StatRow label="📈 Most Positions Gained (season)" value={s.most_positions_gained_season ? `${s.most_positions_gained_season.driver} (${s.most_positions_gained_season.season})` : null} sub={s.most_positions_gained_season ? `+${s.most_positions_gained_season.total_gained} positions total` : null} />
          </div>

          <h3 className="section-title" style={{
        margin: '20px 0 12px'
      }}>Streak Records</h3>
          <div className="crazy-stats-grid">
            <StatRow label="🔥 Longest Win Streak" value={s.longest_win_streak ? `${s.longest_win_streak.driver} — ${s.longest_win_streak.count} wins` : null} sub={s.longest_win_streak?.detail} />
            <StatRow label="🔥 Longest Podium Streak" value={s.longest_podium_streak ? `${s.longest_podium_streak.driver} — ${s.longest_podium_streak.count} races` : null} sub={s.longest_podium_streak?.detail} />
            <StatRow label="⚡ Longest Points Streak" value={s.longest_points_streak ? `${s.longest_points_streak.driver} — ${s.longest_points_streak.count} races` : null} sub={s.longest_points_streak?.detail} />
            <StatRow label="✅ Longest Classified Streak" value={s.most_consecutive_classified ? `${s.most_consecutive_classified.driver} — ${s.most_consecutive_classified.count} races` : null} sub={s.most_consecutive_classified?.detail} />
            <StatRow label="💀 Most Consecutive DNFs" value={s.most_consecutive_dnfs ? `${s.most_consecutive_dnfs.driver} — ${s.most_consecutive_dnfs.count} in a row` : null} />
          </div>

          <h3 className="section-title" style={{
        margin: '20px 0 12px'
      }}>Iconic Moments</h3>
          <div className="crazy-stats-grid">
            <StatRow label="🚀 Biggest Single-Race Comeback" value={s.biggest_comeback ? `${s.biggest_comeback.driver} +${s.biggest_comeback.positions_gained} places` : null} sub={s.biggest_comeback ? s.biggest_comeback.detail ?? `${s.biggest_comeback.race} ${s.biggest_comeback.season} — P${s.biggest_comeback.grid} → P${s.biggest_comeback.finish}` : null} />
            <StatRow label="📈 Biggest Championship Deficit Recovered" value={s.biggest_deficit_recovered ? `${s.biggest_deficit_recovered.driver} (${s.biggest_deficit_recovered.season})` : null} sub={s.biggest_deficit_recovered?.detail} />
            <StatRow label="📉 Biggest Single-Race Drop" value={s.biggest_drop ? `${s.biggest_drop.driver} -${s.biggest_drop.positions_lost} places` : null} sub={s.biggest_drop ? `${s.biggest_drop.race} ${s.biggest_drop.season} — P${s.biggest_drop.grid} → P${s.biggest_drop.finish}` : null} />
            <StatRow label="🎯 Most Points in One Race" value={s.most_points_single_race ? `${s.most_points_single_race.driver} — ${s.most_points_single_race.points}pts` : null} sub={s.most_points_single_race ? `${s.most_points_single_race.race} ${s.most_points_single_race.season} (P${s.most_points_single_race.finish})` : null} />
            <StatRow label="🏁 Best Result from Back of Grid" value={s.back_of_grid_win ? `${s.back_of_grid_win.driver} — P${s.back_of_grid_win.finish} from P${s.back_of_grid_win.grid}` : null} sub={s.back_of_grid_win ? `+${s.back_of_grid_win.positions_gained} places · ${s.back_of_grid_win.race} ${s.back_of_grid_win.season}` : null} />
            <StatRow label="👶 Youngest Race Winner" value={s.youngest_winner?.driver} sub={s.youngest_winner ? `${s.youngest_winner.race} · Age ${ageDays(s.youngest_winner.age_days)}` : null} />
            <StatRow label="👴 Oldest Race Winner" value={s.oldest_winner?.driver} sub={s.oldest_winner ? `${s.oldest_winner.race} · Age ${ageDays(s.oldest_winner.age_days)}` : null} />
            <StatRow label="👶 Youngest Podium" value={s.youngest_podium?.driver} sub={s.youngest_podium ? `${s.youngest_podium.race} · Age ${ageDays(s.youngest_podium.age_days)}` : null} />
            <StatRow label="👴 Oldest Podium" value={s.oldest_podium?.driver} sub={s.oldest_podium ? `${s.oldest_podium.race} · Age ${ageDays(s.oldest_podium.age_days)}` : null} />
          </div>

          <h3 className="section-title" style={{
        margin: '20px 0 12px'
      }}>Championship History</h3>
          <div className="crazy-stats-grid">
            <StatRow label="📊 Closest Championship Ever" value={s.closest_championship ? `${s.closest_championship.year} — ${s.closest_championship.p1_driver} vs ${s.closest_championship.p2_driver}` : null} sub={s.closest_championship ? `Margin: ${s.closest_championship.margin} pts` : null} />
            <StatRow label="📊 Biggest Championship Margin" value={s.biggest_title_margin ? `${s.biggest_title_margin.year} — ${s.biggest_title_margin.champion}` : null} sub={s.biggest_title_margin ? `Beat ${s.biggest_title_margin.runner_up} by ${s.biggest_title_margin.margin} pts` : null} />
            <StatRow label="🏆 Most Wins in a Season (different drivers)" value={s.most_different_winners_season ? `${s.most_different_winners_season.year} season` : null} sub={s.most_different_winners_season ? `${s.most_different_winners_season.count} different race winners` : null} />
          </div>

          <h3 className="section-title" style={{
        margin: '20px 0 12px'
      }}>Efficiency & Consistency</h3>
          <div className="crazy-stats-grid">
            <StatRow label="🎯 Best Points Per Start" value={s.best_pts_per_start?.driver} sub={s.best_pts_per_start ? `${s.best_pts_per_start.pts_per_race} pts/race avg (${s.best_pts_per_start.races} starts)` : null} />
            <StatRow label="🎯 Pole-to-Win Conversions" value={s.most_pole_to_win?.driver} sub={s.most_pole_to_win ? `${s.most_pole_to_win.count} times led from pole to win` : null} />
            <StatRow label="🏁 Most Front Row Starts" value={s.most_front_row_starts?.driver} sub={s.most_front_row_starts ? `${s.most_front_row_starts.count} P1/P2 qualifying starts` : null} />
            <StatRow label="✅ Most Classified Finishes" value={s.most_classified_finishes?.driver} sub={s.most_classified_finishes ? `${s.most_classified_finishes.count} times classified` : null} />
            <StatRow label="🔟 Most Top-5 Finishes" value={s.most_top5_finishes?.driver} sub={s.most_top5_finishes ? `${s.most_top5_finishes.count} top-5 results` : null} />
            <StatRow label="🔟 Most Top-10 Finishes" value={s.most_top10_finishes?.driver} sub={s.most_top10_finishes ? `${s.most_top10_finishes.count} points finishes` : null} />
            <StatRow label="📅 Most Seasons Competed" value={s.most_seasons_competed?.driver} sub={s.most_seasons_competed ? `${s.most_seasons_competed.seasons} season${s.most_seasons_competed.seasons !== 1 ? 's' : ''}` : null} />
            <StatRow label="🏟 Most Wins at One Venue" value={s.most_wins_single_venue ? `${s.most_wins_single_venue.driver} — ${s.most_wins_single_venue.track}` : null} sub={s.most_wins_single_venue ? `${s.most_wins_single_venue.wins} wins at this circuit` : null} />
            <StatRow label="🎩 Hat Tricks (Pole + Win + FL)" value={s.most_hat_tricks?.driver} sub={s.most_hat_tricks ? `${s.most_hat_tricks.count} perfect weekend${s.most_hat_tricks.count !== 1 ? 's' : ''}` : null} />
            <StatRow label="📐 Best Avg Qualifying Position" value={s.best_quali_avg?.driver} sub={s.best_quali_avg ? `P${s.best_quali_avg.avg_quali} avg over ${s.best_quali_avg.races} weekends` : null} />
            <StatRow label="🚀 Most Sprint Wins" value={s.most_sprint_wins?.driver} sub={s.most_sprint_wins ? `${s.most_sprint_wins.count} sprint race win${s.most_sprint_wins.count !== 1 ? 's' : ''}` : null} />
            <StatRow label="⬆️ Most Overtakes in a Season" value={s.most_overtakes_season ? `${s.most_overtakes_season.driver} (${s.most_overtakes_season.season})` : null} sub={s.most_overtakes_season ? `+${s.most_overtakes_season.overtakes} positions gained` : null} />
          </div>

          <h3 className="section-title" style={{
        margin: '20px 0 12px'
      }}>Heartbreak & Hard Luck</h3>
          <div className="crazy-stats-grid">
            <StatRow label="😤 Most Points Without a Win" value={s.most_points_no_win?.driver} sub={s.most_points_no_win ? `${s.most_points_no_win.pts} pts — never stood on the top step` : null} />
            <StatRow label="😤 Most Races Without a Podium" value={s.most_races_no_podium?.driver} sub={s.most_races_no_podium ? `${s.most_races_no_podium.races} starts, 0 podiums` : null} />
            <StatRow label="4️⃣ The Nearly Man — Most P4 Finishes" value={s.most_p4_finishes?.driver} sub={s.most_p4_finishes ? `${s.most_p4_finishes.count} times finished 4th — just off the podium` : null} />
            <StatRow label="📉 Most Positions Lost (season)" value={s.most_positions_lost_season ? `${s.most_positions_lost_season.driver} (${s.most_positions_lost_season.season})` : null} sub={s.most_positions_lost_season ? `-${s.most_positions_lost_season.total_lost} positions across the season` : null} />
            <StatRow label="🥈 Best Non-Winner Race Score" value={s.best_non_winner_race ? `${s.best_non_winner_race.driver} — ${s.best_non_winner_race.points}pts` : null} sub={s.best_non_winner_race ? `P${s.best_non_winner_race.finish} at ${s.best_non_winner_race.race} ${s.best_non_winner_race.season}` : null} />
            <StatRow label="🥈 Most Runner-Up Finishes (P2)" value={s.most_runner_up?.driver} sub={s.most_runner_up ? `${s.most_runner_up.count} times finished second` : null} />
            <StatRow label="😬 Unlucky Starter" value={s.unlucky_starter?.driver} sub={s.unlucky_starter ? `${s.unlucky_starter.count} races starting top-5 but finishing P10+ or DNF` : null} />
          </div>

          <h3 className="section-title" style={{
        margin: '20px 0 12px'
      }}>Craft & Skill</h3>
          <div className="crazy-stats-grid">
            <StatRow label="📏 Most Consistent Driver" value={s.consistency_king?.driver} sub={s.consistency_king ? `±${s.consistency_king.pos_stddev} position StdDev — avg P${s.consistency_king.avg_pos} over ${s.consistency_king.races} races` : null} />
            <StatRow label="⚔️ Race Craft King" value={s.race_craft_king?.driver} sub={s.race_craft_king ? `+${s.race_craft_king.avg_gained} positions gained per race on avg (${s.race_craft_king.races} races)` : null} />
            <StatRow label="🚀 Overachiever" value={s.overachiever?.driver} sub={s.overachiever ? `${s.overachiever.count} races finishing 5+ spots better than starting position` : null} />
            <StatRow label="🏟 Circuit Specialist" value={s.circuit_specialist ? `${s.circuit_specialist.driver} — ${s.circuit_specialist.circuit}` : null} sub={s.circuit_specialist ? `P${s.circuit_specialist.avg_pos} avg at this circuit over ${s.circuit_specialist.visits} visits` : null} />
            <StatRow label="🎯 Best Pole Conversion Rate" value={s.best_pole_conversion?.driver} sub={s.best_pole_conversion ? `${s.best_pole_conversion.conversion_pct}% — converted ${s.best_pole_conversion.pole_wins} of ${s.best_pole_conversion.poles} poles into wins` : null} />
            <StatRow label="👑 Season Dominance" value={s.season_dominance ? `${s.season_dominance.driver} (${s.season_dominance.season})` : null} sub={s.season_dominance ? `${s.season_dominance.dominance_pct}% of theoretical max points — ${s.season_dominance.pts} pts` : null} />
            <StatRow label="🤝 Teammate Dominator" value={s.teammate_dominator ? `${s.teammate_dominator.driver} vs ${s.teammate_dominator.teammate}` : null} sub={s.teammate_dominator ? `${s.teammate_dominator.h2h_pct}% H2H — ${s.teammate_dominator.wins}/${s.teammate_dominator.shared} races at ${s.teammate_dominator.team}` : null} />
          </div>
        </div>}

      {tab === 'highlights' && <div className="card">
          <HighlightFeed highlights={highlights} />
          {total > LIMIT && <div style={{
        display: 'flex',
        gap: 8,
        justifyContent: 'center',
        marginTop: 16
      }}>
              <button className="btn btn--ghost" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
                ← Prev
              </button>
              <span className="muted" style={{
          lineHeight: '32px'
        }}>
                {page * LIMIT + 1}–{Math.min((page + 1) * LIMIT, total)} of {total}
              </span>
              <button className="btn btn--ghost" disabled={(page + 1) * LIMIT >= total} onClick={() => setPage(p => p + 1)}>
                Next →
              </button>
            </div>}
        </div>}
    </div>;
}
