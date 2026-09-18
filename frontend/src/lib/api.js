const BASE = '/api';
async function request(path, opts = {}) {
  const res = await fetch(BASE + path, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({
      error: res.statusText
    }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}
export const getSeasons = () => request('/seasons');
export const getCurrentYear = () => getSeasons().then(seasons => {
  const cur = seasons.find(s => s.is_current);
  return (cur ?? seasons[0])?.year ?? 2026;
});
export const getDriverStandings = (year, throughRound) => request(`/standings/drivers/${year}${throughRound != null ? `?through_round=${throughRound}` : ''}`);
export const getConstructorStandings = (year, throughRound) => request(`/standings/constructors/${year}${throughRound != null ? `?through_round=${throughRound}` : ''}`);
export const getSeasonRaces = year => request(`/season/${year}/races`);
export const getSeasonProgression = year => request(`/season/${year}/progression`);
export const getDrivers = () => request('/drivers');
export const getDriver = id => request(`/driver/${id}`);
export const getDriverH2H = (id, year) => request(`/driver/${id}/h2h/${year}`);
export const getTeams = () => request('/teams');
export const getTeam = id => request(`/team/${id}`);
export const getTracks = () => request('/tracks');
export const getRaceWeekend = id => request(`/race/${id}`);
export const getRaceResults = id => request(`/race/${id}/results`);
export const getRaceNarrative = id => request(`/race/${id}/narrative`);
export const generateRaceNarrative = (id, debug = false) => request(`/race/${id}/narrative`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    debug
  })
});
export const getCrazyStats = () => request('/crazy-stats');
export const getHighlights = (limit = 20, offset = 0) => request(`/highlights?limit=${limit}&offset=${offset}`);
export const getExtrapolationStatus = () => request('/extrapolate/status');
export const getSeasonDrivers = year => request(`/extrapolate/${year}/drivers`);
export const clearExtrapolation = year => request(`/extrapolate/${year}`, {
  method: 'DELETE'
});
export const runExtrapolation = (year, options = null) => request(`/extrapolate/${year}`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: options ? JSON.stringify({
    options
  }) : undefined
});
export const simulateSingleRace = (year, raceWeekendId, options = null) => request(`/extrapolate/${year}/race/${raceWeekendId}`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: options ? JSON.stringify({
    options
  }) : undefined
});
export const lockRace = (year, raceWeekendId, lock = true) => request(`/extrapolate/${year}/race/${raceWeekendId}/lock`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    lock
  })
});
export const getEntrySeasons = () => request('/entry/seasons');
export const getEntryTracks = () => request('/entry/tracks');
export const getEntryWeekend = year => request(`/entry/weekend/${year}`);
export const createEntryWeekend = data => request('/entry/weekend', {
  method: 'POST',
  body: JSON.stringify(data),
  headers: {
    'Content-Type': 'application/json'
  }
});
export const getEntryResults = id => request(`/entry/results/${id}`);
export const getEntryRelationshipEvents = id => request(`/entry/relationship-events/${id}`);
export const getEntryWeekendById = id => request(`/entry/weekend-by-id/${id}`);
export const saveEntryResults = data => request('/entry/results', {
  method: 'POST',
  body: JSON.stringify(data),
  headers: {
    'Content-Type': 'application/json'
  }
});
export const regenerateHighlights = id => request(`/entry/highlights/${id}`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  }
});
export const getRankings = () => request('/rankings');
export const getTeammates = () => request('/teammates');
export const getUniverseDriver = id => request(`/universe/driver/${id}`);
export const getDriverTimeline = id => request(`/universe/timeline/${id}`);
export const getRelationships = () => request('/universe/relationships');
export const getRivalry = (a, b) => request(`/universe/rivalry/${a}/${b}`);
export const getUniverseEvents = (season, limit = 50) => request(`/universe/events?${season ? `season=${season}&` : ''}limit=${limit}`);
export const getHallOfFame = () => request('/universe/hall-of-fame');
export const getLegendaryRaces = () => request('/universe/legendary-races');
export const getCircuitRecords = () => request('/universe/circuit-records');
export const getContracts = () => request('/universe/contracts');
export const transferDriver = data => request('/universe/transfer', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(data)
});
export const retireDriver = data => request('/universe/retire', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(data)
});
export const getUniverseSaves = () => request('/universe/saves');
export const createUniverseSave = name => request('/universe/saves', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    name
  })
});
export const restoreUniverseSave = name => request(`/universe/saves/${name}/restore`, {
  method: 'POST'
});
export const getSeasonDocumentary = year => request(`/season/${year}/documentary`);
export const generateSeasonDocumentary = (year, force = false) => request(`/season/${year}/documentary`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    force
  })
});
export const getWeekendHub = id => request(`/weekend/${id}/hub`);
export const getWeekendPreview = id => request(`/weekend/${id}/preview`);
export const getWeekendPost = id => request(`/weekend/${id}/post`);
export const simulateQualifying = (id, options = null) => request(`/weekend/${id}/qualifying/simulate`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(options ? {
    options
  } : {})
});
export const saveManualQualifying = (id, results) => request(`/weekend/${id}/qualifying/manual`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    results
  })
});
export const simulateWeekendRace = (id, options = null) => request(`/weekend/${id}/race/simulate`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(options ? {
    options
  } : {})
});
export const getSeasonStats = year => request(`/stats/season/${year}`);
export const getCareerStats = () => request('/stats/careers');
export const getAllTimeStats = () => request('/stats/alltime');
export const getTeamStats = () => request('/stats/teams');
export const getAllAwards = () => request('/awards');
export const getSeasonAwards = year => request(`/awards/${year}`);
export const computeAwards = year => request(`/awards/${year}/compute`, {
  method: 'POST'
});
export const getStorylines = () => request('/director/storylines');
export const createStoryline = data => request('/director/storylines', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(data)
});
export const updateStoryline = (id, data) => request(`/director/storylines/${id}`, {
  method: 'PATCH',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(data)
});
export const injectEvent = data => request('/director/events', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(data)
});
export const getNews = (opts = {}) => {
  const q = new URLSearchParams();
  if (opts.season) q.set('season', opts.season);
  if (opts.source) q.set('source', opts.source);
  if (opts.category) q.set('category', opts.category);
  if (opts.limit) q.set('limit', opts.limit);
  return request(`/news?${q}`);
};
export const getGoat = () => request('/goat');
export const getEras = () => request('/stats/eras');
export const getMuseum = () => request('/museum');
export const getDriverEvolution = id => request(`/driver/${id}/evolution`);
export const getDriverDossier = id => request(`/driver/${id}/dossier`);
export const getSeasonRecords = () => request('/records/seasons');
export const getRaceRecords = () => request('/records/races');
export const getTopRivalries = () => request('/teammates/rivalries');
export const getHofFull = () => request('/hof/full');
export const getDriverSocial = id => request(`/driver/${id}/social`);
export const getGridSocial = () => request('/social/grid');
export const getPowerRankings = () => request('/paddock/power-rankings');
export const getPaddockForm = () => request('/paddock/form');
export const getSillySeason = () => request('/paddock/silly-season');
export const getNegotiation = id => request(`/negotiation/${id}`);
export const counterOffer = (id, offer, ask) => request(`/negotiation/${id}/counter`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    offer,
    ask
  })
});
export const signContract = (id, terms) => request(`/negotiation/${id}/sign`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(terms)
});
export const getProspects = () => request('/prospects');
export const getProspectDeal = (id, teamId) => request(`/prospects/${id}/deal?team_id=${teamId}`);
export const counterProspect = (id, ask) => request(`/prospects/${id}/counter`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(ask)
});
export const promoteProspectApi = (id, teamId, terms) => request(`/prospects/${id}/promote`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    team_id: teamId,
    terms
  })
});
export const getExpansion = () => request('/expansion');
export const negotiateExpansion = (id, fee) => request(`/expansion/${id}/negotiate`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    fee
  })
});
export const admitExpansion = (id, fee) => request(`/expansion/${id}/admit`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    fee
  })
});
export const getFia = season => request(`/fia${season ? `?season=${season}` : ''}`);
export const getRaceTelemetry = id => request(`/race/${id}/telemetry`);
export const getRacePrediction = id => request(`/race/${id}/prediction`);
const post = (path, body) => request(path, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: body ? JSON.stringify(body) : undefined
});
export const getEliminationRecs = season => request(`/elimination/recommendations${season ? `?season=${season}` : ''}`);
export const placeTeamOnNotice = (teamId, season) => post(`/teams/${teamId}/notice`, {
  season
});
export const clearTeamNotice = (teamId, season) => post(`/teams/${teamId}/notice/clear`, {
  season
});
export const eliminateTeam = (teamId, force = false, season) => post(`/teams/${teamId}/eliminate`, {
  force,
  season
});
export const getTeamLifecycle = teamId => request(`/teams/${teamId}/lifecycle`);
export const getReentryCandidates = () => request('/reentry/candidates');
export const admitReentry = (teamId, fee, season) => post(`/reentry/${teamId}/admit`, {
  fee,
  season
});
export const getDriverIntel = id => request(`/driver/${id}/intel`);
export const getDriverStory = id => request(`/driver/${id}/story`);
export const regenDriverStory = id => post(`/driver/${id}/story/regenerate`, {
  force: true
});
export const getTeamCompare = (id, rivalId) => request(`/team/${id}/compare/${rivalId}`);
export const genTeamEpithets = season => post('/teams/epithets', {
  season
});
export const getThreads = (opts = {}) => {
  const q = new URLSearchParams();
  if (opts.driver_id) q.set('driver_id', opts.driver_id);
  if (opts.team_id) q.set('team_id', opts.team_id);
  if (opts.status) q.set('status', opts.status);
  return request(`/messages/threads?${q}`);
};
export const getThread = id => request(`/messages/thread/${id}`);
export const markThreadRead = id => post(`/messages/thread/${id}/read`);
export const recruitDriver = (team_id, driver_id, offer_terms) => post('/recruit', {
  team_id,
  driver_id,
  offer_terms
});
export const replyThread = (id, situation) => post(`/messages/thread/${id}/reply`, {
  situation
});
export const dropDriver = (teamId, driverId, season) => post(`/teams/${teamId}/drop/${driverId}`, {
  season
});
export const respondToDrop = (threadId, branch) => post(`/messages/thread/${threadId}/drop-response`, {
  branch
});
export const assignAcademy = (prospectId, team_id) => post(`/prospects/${prospectId}/academy`, {
  team_id
});
export const getFiaFull = season => request(`/fia/full${season ? `?season=${season}` : ''}`);
export const applyFia = raceId => post(`/race/${raceId}/fia/apply`);
export const reopenApplyFia = raceId => post(`/race/${raceId}/fia/reopen-apply`);
export const getRaceLaps = id => request(`/race/${id}/laps`);
export const genRaceLaps = id => post(`/race/${id}/laps/generate`);
export const getRacePress = id => request(`/race/${id}/press`);
export const genRacePress = (id, driverId) => post(`/race/${id}/press/${driverId}`);
export const getRaceForum = id => request(`/race/${id}/forum`);
export const genRaceForum = id => post(`/race/${id}/forum/generate`);
export const getTeamSponsors = id => request(`/team/${id}/sponsors`);
export const getInjuries = () => request('/injuries');
export const getFarewellTours = () => request('/farewell-tours');
export const setRaceSetup = (id, bias) => post(`/race/${id}/setup`, {
  bias
});
export const setRegulationEra = (year, era) => post(`/seasons/${year}/regulation`, {
  era
});
export const getDriverProfilePlus = id => request(`/driver/${id}/profile-plus`);
export const getRivalryDoc = (a, b) => request(`/driver/${a}/rivalry-doc/${b}`);
export const genDriverPodcast = id => post(`/driver/${id}/podcast`);
export const getTeamProfilePlus = id => request(`/team/${id}/profile-plus`);
export const buildThreadMcqApi = id => post(`/messages/thread/${id}/mcq`);
export const chooseMcq = (id, option) => post(`/messages/thread/${id}/choose`, {
  option
});
export const getRacePitwall = id => request(`/race/${id}/pitwall`);
export const getHighlightReel = id => request(`/race/${id}/highlight-reel`);
export const getOvertakeIndex = () => request('/meta/overtake-index');
export const getSeasonArc = year => request(`/season/${year}/arc`);
export const getRivalryStandings = year => request(`/season/${year}/rivalry-standings`);
export const getDynasties = () => request('/meta/dynasties');
export const getAwardsCeremony = year => request(`/season/${year}/awards-ceremony`);
export const getSeasonPowerRanking = year => request(`/season/${year}/power-ranking`);
export const getWiki = (opts = {}) => {
  const q = new URLSearchParams();
  if (opts.season) q.set('season', opts.season);
  if (opts.type) q.set('type', opts.type);
  return request(`/wiki?${q}`);
};
export const postPrediction = data => post('/predictions', data);
export const getPredictionLeaderboard = () => request('/predictions/leaderboard');
export const getAiDashboard = () => request('/meta/ai-dashboard');
export const getH2H = (a, b) => request(`/h2h/${a}/${b}`);
export const scoutSillySeason = (season, tick, force) => post('/sillyseason/scout', {
  season,
  tick,
  force
});
export const driverReachOut = (id, team_id) => post(`/driver/${id}/reach-out`, {
  team_id
});
export const getSillyDashboard = () => request('/sillyseason/dashboard');
export const getHealth = () => request('/health');
