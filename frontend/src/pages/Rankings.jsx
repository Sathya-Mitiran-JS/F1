import { useEffect, useState } from 'react';
import { getRankings } from '../lib/api.js';
function RankTable({
  title,
  rows,
  valueLabel
}) {
  if (!rows?.length) return null;
  return <div className="ranking-block">
      <h3 className="ranking-title">{title}</h3>
      <table className="grid-table">
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Driver / Subject</th>
            <th>{valueLabel}</th>
            <th className="muted">Detail</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>
              <td className="num" style={{
            color: i === 0 ? 'var(--accent)' : undefined,
            fontWeight: i < 3 ? 700 : 400
          }}>
                {i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}`}
              </td>
              <td style={{
            fontWeight: i === 0 ? 600 : 400
          }}>{r.driver}</td>
              <td style={{
            color: i === 0 ? 'var(--accent)' : undefined
          }}>{r.value ?? '—'}</td>
              <td className="muted" style={{
            fontSize: '0.78rem'
          }}>{r.detail ?? ''}</td>
            </tr>)}
        </tbody>
      </table>
    </div>;
}
export default function Rankings() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState('career');
  useEffect(() => {
    getRankings().then(setData).catch(console.error).finally(() => setLoading(false));
  }, []);
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (!data) return <p className="muted">Could not load rankings.</p>;
  return <div>
      <div className="page-header">
        <h1 className="page-title">Top 10 Rankings</h1>
        <p className="muted">All-time records across every era of the sport</p>
      </div>

      <div className="tabs" style={{
      flexWrap: 'wrap'
    }}>
        {[['career', 'Career Records'], ['age', 'Age Records'], ['single', 'Single Race'], ['season', 'Season Records'], ['misc', 'Records & More'], ['craft', 'Craft & Skill'], ['teams', 'Team Records']].map(([id, lbl]) => <button key={id} className={`tab${section === id ? ' active' : ''}`} onClick={() => setSection(id)}>{lbl}</button>)}
      </div>

      {section === 'career' && <div className="rankings-grid">
          <RankTable title="🏆 Most Race Wins" rows={data.most_race_wins} valueLabel="Wins" />
          <RankTable title="🥇 Most Podiums" rows={data.most_podiums} valueLabel="Podiums" />
          <RankTable title="🎯 Most Pole Positions" rows={data.most_poles} valueLabel="Poles" />
          <RankTable title="⚡ Most Fastest Laps" rows={data.most_fastest_laps} valueLabel="FL" />
          <RankTable title="💰 Most Career Points" rows={data.most_career_points} valueLabel="Points" />
          <RankTable title="🚦 Most Race Starts" rows={data.most_race_starts} valueLabel="Starts" />
          <RankTable title="🏅 Most Championships" rows={data.most_championships} valueLabel="Titles" />
          <RankTable title="⭐ Driver of the Day" rows={data.most_dotd} valueLabel="Awards" />
          <RankTable title="💥 Most Career DNFs" rows={data.most_dnfs} valueLabel="DNFs" />
          <RankTable title="🎯 Best Win Rate" rows={data.best_win_rate} valueLabel="Win %" />
          <RankTable title="📊 Best Avg Finish (Grid26)" rows={data.best_avg_finish} valueLabel="Avg Pos" />
          <RankTable title="🥂 Best Podium Rate" rows={data.best_podium_rate} valueLabel="Pod %" />
          <RankTable title="🔟 Most Top-10 Finishes" rows={data.most_career_top10} valueLabel="Top-10s" />
          <RankTable title="5️⃣ Most Top-5 Finishes" rows={data.most_top5_career} valueLabel="Top-5s" />
          <RankTable title="🏆 Most Grand Slams" rows={data.most_grand_slams} valueLabel="Slams" />
          <RankTable title="🎩 Most Hat Tricks" rows={data.most_hat_tricks} valueLabel="Tricks" />
          <RankTable title="⚖️ Best Points per Start" rows={data.best_points_per_start} valueLabel="Pts/Start" />
          <RankTable title="🥈 Most Title Runner-Ups" rows={data.most_title_runner_ups} valueLabel="P2s" />
          <RankTable title="🏅 Most Top-3 Title Finishes" rows={data.most_top3_title_finishes} valueLabel="Top-3s" />
          <RankTable title="🏃 Most Sprint Podiums" rows={data.most_sprint_podiums} valueLabel="Podiums" />
          <RankTable title="🚥 Most Front-Row Starts" rows={data.most_front_row_starts} valueLabel="Starts" />
        </div>}

      {section === 'age' && <div className="rankings-grid">
          <RankTable title="👶 Youngest Race Winners" rows={data.youngest_race_winners} valueLabel="Age at Win" />
          <RankTable title="👴 Oldest Race Winners" rows={data.oldest_race_winners} valueLabel="Age at Win" />
          <RankTable title="👶 Youngest Pole Sitters" rows={data.youngest_pole_sitters} valueLabel="Age at Pole" />
          <RankTable title="👴 Oldest Pole Sitters" rows={data.oldest_pole_sitters} valueLabel="Age at Pole" />
          <RankTable title="👶 Youngest Podium" rows={data.youngest_podium} valueLabel="Age at Podium" />
          <RankTable title="👴 Oldest Podium" rows={data.oldest_podium} valueLabel="Age at Podium" />
          <RankTable title="🏆 Youngest Champion" rows={data.youngest_champion} valueLabel="Age at Title" />
          <RankTable title="🏆 Oldest Champion" rows={data.oldest_champion} valueLabel="Age at Title" />
          <RankTable title="⚡ Youngest Grand Slam" rows={data.youngest_grand_slam} valueLabel="Age" />
        </div>}

      {section === 'single' && <div className="rankings-grid">
          <RankTable title="🚀 Biggest Single-Race Comeback" rows={data.biggest_single_race_comeback} valueLabel="Places Gained" />
          <RankTable title="📉 Biggest Position Loss" rows={data.biggest_position_loss} valueLabel="Places Lost" />
          <RankTable title="🗺 Most Different Tracks Won" rows={data.most_different_tracks_won} valueLabel="Circuits" />
          <RankTable title="⚡ Most Sprint Wins" rows={data.most_sprint_wins} valueLabel="Wins" />
          <RankTable title="💰 Highest Single-Race Points" rows={data.highest_single_race_points} valueLabel="Points" />
          <RankTable title="🎢 Wins from Deepest on the Grid" rows={data.deepest_grid_win} valueLabel="Grid Slot" />
        </div>}

      {section === 'season' && <div className="rankings-grid">
          <RankTable title="🏆 Most Wins in a Season" rows={data.most_wins_single_season} valueLabel="Wins" />
          <RankTable title="💰 Most Points in a Season" rows={data.most_points_single_season} valueLabel="Points" />
          <RankTable title="🥇 Most Podiums in a Season" rows={data.most_podiums_single_season} valueLabel="Podiums" />
          <RankTable title="🎯 Most Poles in a Season" rows={data.most_poles_single_season} valueLabel="Poles" />
          <RankTable title="⚡ Most Fastest Laps in a Season" rows={data.most_fl_single_season} valueLabel="FL" />
          <RankTable title="⬆️ Most Positions Gained (Season)" rows={data.most_positions_gained_season} valueLabel="Places" />
          <RankTable title="💥 Most DNFs in a Season" rows={data.most_dnfs_single_season} valueLabel="DNFs" />
          <RankTable title="🏔 Biggest Title Margin" rows={data.biggest_title_margin} valueLabel="Pts Gap" />
          <RankTable title="🤏 Closest Title Fight" rows={data.closest_title_fight} valueLabel="Pts Gap" />
          <RankTable title="🎯 Best Single-Season Win %" rows={data.best_season_win_pct} valueLabel="Win %" />
        </div>}

      {section === 'misc' && <div className="rankings-grid">
          <RankTable title="⬆️ Most Positions Gained (Career)" rows={data.most_positions_gained_career} valueLabel="Places" />
          <RankTable title="😤 Most Wins, No Title" rows={data.most_wins_no_championship} valueLabel="Wins" />
          <RankTable title="😔 Most Points, No Win" rows={data.most_points_no_win} valueLabel="Points" />
          <RankTable title="🏎 Most Starts, No Podium" rows={data.most_starts_no_podium} valueLabel="Starts" />
          <RankTable title="📅 Most Different Winners / Season" rows={data.most_different_winners_seasons} valueLabel="Winners" />
          <RankTable title="🔥 Longest Winning Streak" rows={data.longest_win_streak} valueLabel="Wins" />
          <RankTable title="🥉 Longest Podium Streak" rows={data.longest_podium_streak} valueLabel="Races" />
          <RankTable title="💯 Longest Points Streak" rows={data.longest_points_streak} valueLabel="Races" />
          <RankTable title="😩 Most Poles Without the Win" rows={data.most_poles_lost} valueLabel="Poles" />
        </div>}

      {section === 'craft' && <div className="rankings-grid">
          <RankTable title="📏 Consistency Index" rows={data.consistency_index} valueLabel="Pos StdDev" />
          <RankTable title="⚔️ Race Craft (avg places gained)" rows={data.race_craft} valueLabel="Avg Gained" />
          <RankTable title="🚀 Overachiever" rows={data.overachiever_ranking} valueLabel="Races" />
          <RankTable title="🏟 Circuit Specialists" rows={data.circuit_specialists} valueLabel="Avg Pos" />
          <RankTable title="🎯 Pole Conversion Rate" rows={data.pole_conversion} valueLabel="Rate" />
          <RankTable title="🚦 Most Lights-to-Flag Wins" rows={data.most_wins_from_pole} valueLabel="Wins" />
          <RankTable title="⏱ Best Average Grid Slot" rows={data.best_avg_grid} valueLabel="Avg Grid" />
          <RankTable title="⚔️ Teammate Head-to-Head" rows={data.best_teammate_h2h} valueLabel="Ahead %" />
          <RankTable title="💫 Most Win + Fastest Lap Doubles" rows={data.most_win_fl_doubles} valueLabel="Doubles" />
          <RankTable title="🔧 Most Reliable (lowest DNF %)" rows={data.most_reliable} valueLabel="DNF %" />
          <RankTable title="👑 Season Dominance" rows={data.season_dominance_ranking} valueLabel="% of Max" />
          <RankTable title="😬 Most Underperformances" rows={data.most_underperformances} valueLabel="Races" />
        </div>}

      {section === 'teams' && <div className="rankings-grid">
          <RankTable title="🏆 Most Race Wins (Team)" rows={data.team_most_wins} valueLabel="Wins" />
          <RankTable title="🥇 Most Podiums (Team)" rows={data.team_most_podiums} valueLabel="Podiums" />
          <RankTable title="🎯 Most Poles (Team)" rows={data.team_most_poles} valueLabel="Poles" />
          <RankTable title="💰 Most Points (Team)" rows={data.team_most_points} valueLabel="Points" />
          <RankTable title="👑 Constructors' Titles" rows={data.team_constructor_titles} valueLabel="Titles" />
          <RankTable title="🥇🥈 Most 1-2 Finishes" rows={data.team_most_one_twos} valueLabel="1-2s" />
          <RankTable title="🏆🏆 Most Double Podiums" rows={data.team_most_double_podiums} valueLabel="Races" />
          <RankTable title="💵 Most Double Points Hauls" rows={data.team_most_double_points} valueLabel="Races" />
          <RankTable title="📊 Best Average Finish (Team)" rows={data.team_best_avg_finish} valueLabel="Avg Pos" />
          <RankTable title="🎯 Best Win Rate (Team)" rows={data.team_win_rate} valueLabel="Win %" />
          <RankTable title="🔥 Longest Win Streak (Team)" rows={data.team_longest_win_streak} valueLabel="Wins" />
          <RankTable title="💥 Most Retirements (Team)" rows={data.team_most_dnfs} valueLabel="DNFs" />
        </div>}
    </div>;
}
