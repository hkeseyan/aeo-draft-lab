// Server-side bridge for AEO Draft Lab's NBA/NHL player pools, sport/category
// config, and pure roto forecast engines. Imports the same classic-script
// modules served to the browser from public/, so worker routes, MCP tools,
// scheduled jobs, and the browser UI always share one single source of truth.
import './public/player-pools.js';
import './public/sport-config.js';
import './public/roto-input.js';
import './public/roto-forecast.js';
import './public/category-gaps.js';
import './public/category-fit.js';
import './public/trade-partners.js';
import './public/auction-review.js';
import './public/roto-progression.js';

export const PlayerPools = globalThis.PlayerPools;
export const SportConfig = globalThis.SportConfig;
export const RotoInput = globalThis.RotoInput;
export const RotoForecast = globalThis.RotoForecast;
export const CategoryGaps = globalThis.CategoryGaps;
export const CategoryFit = globalThis.CategoryFit;
export const TradePartners = globalThis.TradePartners;
export const AuctionReview = globalThis.AuctionReview;
export const RotoProgression = globalThis.RotoProgression;

const DEFAULT_POOL_CACHE = new Map();

function clonePool(players) {
  return players.map((p) => ({
    ...p,
    posEligible: p.posEligible ? [...p.posEligible] : [],
    eligibility: p.eligibility
      ? Object.fromEntries(Object.entries(p.eligibility).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v]))
      : {},
    st: p.st ? { ...p.st } : {},
  }));
}

// Parse an NBA or NHL player pool on the server. Uses a league's own
// playersCsv when provided; otherwise parses and caches the embedded pool
// from public/player-pools.js. Applies optional platformEligibility overrides
// onto a fresh copy so per-league overrides never leak across leagues.
export function loadSportPool(sportId, { playersCsv, platformEligibility } = {}) {
  let players;
  if (playersCsv && String(playersCsv).trim()) {
    players = SportConfig.parsePlayers(playersCsv, sportId, PlayerPools);
  } else {
    if (!DEFAULT_POOL_CACHE.has(sportId)) {
      const csv = PlayerPools.csvForSport(sportId);
      DEFAULT_POOL_CACHE.set(sportId, csv ? SportConfig.parsePlayers(csv, sportId, PlayerPools) : []);
    }
    players = clonePool(DEFAULT_POOL_CACHE.get(sportId));
  }
  if (platformEligibility) {
    SportConfig.applyPlatformEligibility(players, sportId, platformEligibility);
  }
  return players;
}

function remainingDatesFromSchedule(schedulesByTeam, team, throughDate, today) {
  const games = schedulesByTeam && schedulesByTeam[team];
  if (!Array.isArray(games)) return null;
  const start = today || new Date().toISOString().slice(0, 10);
  return games.filter((d) => d >= start && (!throughDate || d <= throughDate));
}

function remainingWeeksFromSchedule(schedulesByTeam, team, throughDate, today) {
  const remaining = remainingDatesFromSchedule(schedulesByTeam, team, throughDate, today);
  if (!remaining) return null;
  const weeks = new Set(
    remaining.map((d) => {
      const dt = new Date(d + 'T00:00:00Z');
      const day = (dt.getUTCDay() + 6) % 7;
      const monday = new Date(dt);
      monday.setUTCDate(dt.getUTCDate() - day);
      return monday.toISOString().slice(0, 10);
    })
  );
  return weeks.size;
}

// Build RotoInput server-side using the same SportConfig + PlayerPools +
// RotoInput.buildInput assembly as public/roto-ui.js, with zero browser globals.
export function buildServerRotoInput({
  league,
  sportId,
  rawTeams,
  players,
  schedulesByTeam = null,
  overrides = {},
  snapshot = null,
  today = null,
}) {
  const resolvedSport = sportId || league?.sport || 'nba';
  const spec = SportConfig.sportSpec(resolvedSport);
  const pool = players || loadSportPool(resolvedSport, {
    playersCsv: league?.playersCsv,
    platformEligibility: league?.platformEligibility,
  });
  const platform = league?.platform || 'fallback';
  return RotoInput.buildInput({
    league,
    sportId: resolvedSport,
    horizonDefault: spec.horizonDefault || (resolvedSport === 'nhl' ? 84 : 82),
    rawTeams,
    findPlayer: (name, pos) => SportConfig.findPlayer(pool, name, pos, platform, PlayerPools),
    statGames: SportConfig.statGames,
    categories: SportConfig.rotoCategories(resolvedSport, league),
    scaledStats: (p, games, gp) => SportConfig.scaledStats(resolvedSport, p, games, gp),
    eligibleSlots: (p, row, slots) => SportConfig.eligibleSlotsFor(resolvedSport, p, row, slots, platform),
    group: (p) => (resolvedSport === 'nba' ? 'player' : SportConfig.catGroup(resolvedSport, p)),
    priority: (p) => 100 / Math.sqrt(p.myRank || p.ecr || p.adp || 999),
    scheduleDates: (team, throughDate) => remainingDatesFromSchedule(schedulesByTeam, team, throughDate, today),
    weeksRemaining: (team, throughDate) => remainingWeeksFromSchedule(schedulesByTeam, team, throughDate, today),
    overrides,
    snapshot,
  });
}

// End-to-end server-side roto standings projection (matches roto-ui.js's
// rotoForecastModel()): switches to exact day-by-day calendar simulation when
// every rostered player's schedule is resolved and the league isn't weekly.
export function projectServerRoto(params) {
  const input = buildServerRotoInput(params);
  const coverage = input.weekly
    ? 1
    : (params.coverage ?? (params.league?.lineupPeriod === 'weekly' ? 0.5 : 0.75));
  const calendarReady = !input.weekly && input.teams.every((t) => t.players.every((p) => Array.isArray(p.scheduleDates)));
  const teams = input.teams.map((t) =>
    calendarReady
      ? RotoForecast.projectTeamByCalendar(t, input.slots, input.categories)
      : RotoForecast.projectTeam(t, input.slots, input.categories, coverage)
  );
  const standings = RotoForecast.standings(teams, input.categories);
  return { ...input, coverage, calendarMode: calendarReady, teams, standings };
}
