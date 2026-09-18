import { fileURLToPath } from 'node:url';
import express from 'express';
import { initExperience } from './experience.js';
import { experienceRouter } from './routes/experience.js';
import { migrateHistory } from './history.js';
import { historyRouter } from './routes/history.js';
import cors from 'cors';
import { getDb, initSchema, reconcileChampionNumber } from './database.js';
import { driversRouter } from './routes/drivers.js';
import { teamsRouter } from './routes/teams.js';
import { seasonsRouter } from './routes/seasons.js';
import { racesRouter } from './routes/races.js';
import { crazyStatsRouter } from './routes/crazy-stats.js';
import { entryRouter } from './routes/entry.js';
import { narrativeRouter } from './routes/narrative.js';
import { extrapolationRouter } from './routes/extrapolation.js';
import { rankingsRouter } from './routes/rankings.js';
import { teammatesRouter } from './routes/teammates.js';
import { universeRouter } from './routes/universe.js';
import { weekendRouter } from './routes/weekend.js';
import { statsRouter } from './routes/stats.js';
import { awardsRouter } from './routes/awards.js';
import { directorRouter } from './routes/director.js';
import { museumRouter } from './routes/museum.js';
import { eliminationRouter } from './routes/elimination.js';
import { intelRouter } from './routes/intel.js';
import { marketRouter } from './routes/market.js';
import { fiaRouter } from './routes/fia.js';
import { extrasRouter } from './routes/extras.js';
import { auditIntegrity } from './universe/integrity.js';
import { expansion2Router } from './routes/expansion2.js';
import { startPrefetchRunner } from './ai/prefetch.js';
import { seedTeamStaff } from './universe/expansion2.js';
import { sillySeasonRouter } from './routes/sillyseason.js';
const app = express();
const PORT = Number(process.env.PORT || 3002);
process.on('unhandledRejection', reason => {
  console.error('[unhandledRejection]', reason);
});
process.on('uncaughtException', err => {
  console.error('[uncaughtException]', err);
});
app.use(cors({
  origin: ['http://localhost:5173', 'http://localhost:5174']
}));
app.use(express.json());
const db = getDb();
initSchema(db);
migrateHistory(db);
reconcileChampionNumber(db);
initExperience(db);
app.use(experienceRouter(db));
app.use(historyRouter(db));
try {
  auditIntegrity(db);
} catch (e) {
  console.error('[integrity]', e.message);
}
app.get('/api/integrity', (_req, res) => res.json(auditIntegrity(db)));
app.use(driversRouter(db));
app.use(teamsRouter(db));
app.use(seasonsRouter(db));
app.use(racesRouter(db));
app.use(crazyStatsRouter(db));
app.use(entryRouter(db));
app.use(narrativeRouter(db));
app.use('/api/extrapolate', extrapolationRouter(db));
app.use(rankingsRouter(db));
app.use(teammatesRouter(db));
app.use(universeRouter(db));
app.use(weekendRouter(db));
app.use(statsRouter(db));
app.use(awardsRouter(db));
app.use(directorRouter(db));
app.use(museumRouter(db));
app.use(eliminationRouter(db));
app.use(intelRouter(db));
app.use(marketRouter(db));
app.use(fiaRouter(db));
app.use(extrasRouter(db));
app.use(expansion2Router(db));
app.use(sillySeasonRouter(db));
try {
  seedTeamStaff(db);
} catch (e) {
  console.error('[staff-seed]', e.message);
}
startPrefetchRunner(db, {
  intervalMs: 120_000
});
app.get('/api/health', (_req, res) => {
  const q = sql => db.prepare(sql).get();
  const counts = {
    drivers: q('SELECT COUNT(*) AS n FROM drivers').n,
    teams: q('SELECT COUNT(*) AS n FROM teams').n,
    seasons: q('SELECT COUNT(*) AS n FROM seasons').n,
    weekends: q('SELECT COUNT(*) AS n FROM race_weekends').n,
    results: q('SELECT COUNT(*) AS n FROM session_results').n,
    highlights: q('SELECT COUNT(*) AS n FROM race_highlights').n
  };
  res.json({
    status: 'ok',
    counts
  });
});
const publicDir = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
app.use(express.static(publicDir));
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({
    error: 'Not found'
  });
  res.sendFile('index.html', {
    root: publicDir
  });
});
app.listen(PORT, () => console.log(`Grid26 API → http://localhost:${PORT}`));
