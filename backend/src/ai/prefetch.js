import { anyProviderConfigured } from './provider.js';
import { generateSeasonArc, generatePowerRankingShow } from '../universe/expansion2.js';
const get = (db, q, ...p) => db.prepare(q).get(...p);
const all = (db, q, ...p) => db.prepare(q).all(...p);
export function aiDashboard(db) {
  const rows = all(db, "SELECT status, COUNT(*) n FROM ai_generations GROUP BY status");
  const byStatus = Object.fromEntries(rows.map(r => [r.status, r.n]));
  const total = rows.reduce((s, r) => s + r.n, 0);
  const done = byStatus.done ?? 0;
  const attempts = Number(get(db, 'SELECT COALESCE(SUM(attempts),0) a FROM ai_generations')?.a ?? 0);
  const cacheEfficiency = attempts > 0 ? Math.round(done / attempts * 100) : 100;
  return {
    queue_depth: (byStatus.pending ?? 0) + (byStatus.running ?? 0),
    by_status: byStatus,
    total_generations: total,
    cache_efficiency_pct: cacheEfficiency,
    provider_configured: anyProviderConfigured(),
    idle: (byStatus.running ?? 0) === 0 && (byStatus.pending ?? 0) === 0
  };
}
let running = false;
export async function runPrefetchOnce(db) {
  if (running || !anyProviderConfigured()) return {
    skipped: true
  };
  const d = aiDashboard(db);
  if (!d.idle) return {
    skipped: true,
    reason: 'queue busy'
  };
  running = true;
  const did = [];
  try {
    const cur = get(db, 'SELECT year FROM seasons WHERE is_current = 1')?.year;
    if (cur) {
      await generateSeasonArc(db, cur).catch(() => {});
      did.push('season_arc');
      const lastRound = get(db, `SELECT MAX(rw.round_number) r FROM race_weekends rw
        WHERE rw.season_id=(SELECT id FROM seasons WHERE year=?)
        AND EXISTS (SELECT 1 FROM session_results sr WHERE sr.race_weekend_id=rw.id AND sr.session_type='race')`, cur)?.r;
      if (lastRound) {
        generatePowerRankingShow(db, cur, lastRound);
        did.push('power_rankings');
      }
    }
  } finally {
    running = false;
  }
  return {
    prefetched: did
  };
}
export function startPrefetchRunner(db, {
  intervalMs = 90_000
} = {}) {
  if (!anyProviderConfigured()) return null;
  const timer = setInterval(() => {
    runPrefetchOnce(db).catch(() => {});
  }, intervalMs);
  if (timer.unref) timer.unref();
  return timer;
}
