import { runIngestion, sweepExpiredPostings, getFreshness, takeNewlyCreatedPostings } from './ingestion.service';
import { generateAlertsForPostings } from './jobAlert.service';
import { configuredProviders, type FetchJobsQuery } from '../providers';
import { UserCareerGoal } from '../../career/models/UserCareerGoal';
import { CareerRole } from '../../career/models/CareerRole';
import { JobSearchPreference } from '../models/JobSearchPreference';
import { INDIA_COUNTRY_CODE } from './jobRegion.service';
import logger from '../../utils/logger';

/**
 * Scheduled job refresh (spec §63).
 *
 * Postings are refreshed on an interval, NOT on page load — a candidate opening
 * /jobs must never trigger a call to every external provider. The interval is
 * configurable via JOB_REFRESH_INTERVAL_MINUTES and defaults to 6 hours.
 */

const DEFAULT_INTERVAL_MINUTES = 360;

export function refreshIntervalMinutes(): number {
  const raw = Number.parseInt(String(process.env.JOB_REFRESH_INTERVAL_MINUTES ?? ''), 10);
  if (!Number.isFinite(raw) || raw < 5) return DEFAULT_INTERVAL_MINUTES;
  return raw;
}

let timer: NodeJS.Timeout | null = null;
let lastRunAt: Date | null = null;
let running = false;

/** Maximum distinct provider searches per refresh cycle. */
export const MAX_REFRESH_QUERIES = 5;

export interface RefreshQuery {
  /** Provider search term. Empty means "no keyword filter". */
  query: string;
  /** Where the term came from — shown in the admin refresh report. */
  source: 'role' | 'keyword' | 'default';
  /** How many candidates target/asked for it. */
  candidates: number;
}

/**
 * Derive the searches a refresh should run from REAL candidate data rather than
 * pulling one generic feed.
 *
 * AETHER's postings exist to serve candidates, so the fetch terms come from what
 * candidates are actually working towards:
 *
 *   1. every ACTIVE target role (most-targeted first) — the candidate's career
 *      direction, which is derived from their profile/resume,
 *   2. the keywords candidates explicitly saved on a job search,
 *   3. ALWAYS a baseline unfiltered pull, first in the list.
 *
 * The baseline is what keeps coverage from collapsing: a role-specific search
 * only returns postings a provider can match, so a quiet week for one role must
 * not stop every other posting from being refreshed.
 *
 * Fetching is the only thing this affects: per-candidate ranking (which includes
 * resume skills and target roles) still decides what each individual sees. A
 * candidate's own search terms never leak into another candidate's results.
 *
 * Bounded to MAX_REFRESH_QUERIES so a scheduled cycle cannot fan out into an
 * unbounded number of external requests.
 */
export async function buildRefreshQueries(maxQueries = MAX_REFRESH_QUERIES): Promise<RefreshQuery[]> {
  const limit = Math.max(1, maxQueries);

  const [goals, keywordRows] = await Promise.all([
    UserCareerGoal.aggregate([
      { $match: { status: { $ne: 'ARCHIVED' } } },
      { $group: { _id: '$roleSlug', users: { $addToSet: '$userId' } } },
      { $project: { candidates: { $size: '$users' } } },
      { $sort: { candidates: -1, _id: 1 } },
      { $limit: limit },
    ]).catch(() => [] as Array<{ _id: string; candidates: number }>),
    JobSearchPreference.aggregate([
      { $unwind: '$keywords' },
      { $match: { keywords: { $ne: '' } } },
      { $group: { _id: '$keywords', users: { $addToSet: '$userId' } } },
      { $project: { candidates: { $size: '$users' } } },
      { $sort: { candidates: -1, _id: 1 } },
      { $limit: limit },
    ]).catch(() => [] as Array<{ _id: string; candidates: number }>),
  ]);

  const slugs = (goals as Array<{ _id: string }>).map(g => String(g._id).toLowerCase()).filter(Boolean);
  const roleDocs = slugs.length
    ? await CareerRole.find({ slug: { $in: slugs } }).select('slug name').lean().catch(() => [])
    : [];
  const nameBySlug = new Map((roleDocs as Array<{ slug: string; name: string }>).map(r => [r.slug, r.name]));

  const queries: RefreshQuery[] = [];
  const seen = new Set<string>();
  // One slot is reserved for the baseline pull.
  const targetedLimit = Math.max(0, limit - 1);
  const add = (query: string, source: RefreshQuery['source'], candidates: number) => {
    const trimmed = String(query ?? '').trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key) || queries.length >= targetedLimit) return;
    seen.add(key);
    queries.push({ query: trimmed, source, candidates });
  };

  for (const goal of goals as Array<{ _id: string; candidates: number }>) {
    const slug = String(goal._id).toLowerCase();
    // A role slug is a readable fallback; the display name is the better search term.
    add(nameBySlug.get(slug) ?? slug.replace(/-/g, ' '), 'role', goal.candidates ?? 0);
  }
  for (const row of keywordRows as Array<{ _id: string; candidates: number }>) {
    add(row._id, 'keyword', row.candidates ?? 0);
  }

  return [{ query: '', source: 'default', candidates: 0 }, ...queries];
}

/** One refresh cycle: fetch from every configured provider, then age out stale postings. */
export async function refreshJobsOnce(): Promise<{
  ranAt: string;
  reports: unknown[];
  queries: RefreshQuery[];
  deactivated: number;
  alerts: { created: number; skipped: number; threshold: number } | null;
}> {
  if (running) {
    // Guard against overlapping cycles when ingestion is slower than the interval.
    logger.info('[jobs] refresh already running, skipping this tick');
    return { ranAt: new Date().toISOString(), reports: [], queries: [], deactivated: 0, alerts: null };
  }
  running = true;
  try {
    // Searches derived from candidates' target roles and saved keywords, so the
    // store fills with postings someone is actually looking for.
    const queries = await buildRefreshQueries();
    const reports: unknown[] = [];
    for (const q of queries) {
      const fetchQuery: FetchJobsQuery = { limit: 50, country: INDIA_COUNTRY_CODE };
      if (q.query) fetchQuery.query = q.query;
      const runReports = await runIngestion(fetchQuery);
      // Each report carries the search that produced it, for the admin view.
      reports.push(...runReports.map(report => ({ ...report, query: q.query || null, querySource: q.source })));
    }
    logger.info(`[jobs] refresh fetched for ${queries.length} search(es): ${queries.map(q => q.query || '(all)').join(', ')}`);
    const deactivated = await sweepExpiredPostings(30);

    // Alerts are raised ONLY for postings this run actually created, so an
    // unchanged provider re-run produces no new notifications (spec §G1).
    let alerts: { created: number; skipped: number; threshold: number } | null = null;
    const created = takeNewlyCreatedPostings();
    if (created.length > 0) {
      try {
        const report = await generateAlertsForPostings(created);
        alerts = { created: report.created, skipped: report.skipped, threshold: report.threshold };
      } catch (error) {
        // Alerting is best-effort and must never fail a successful ingestion.
        logger.warn('[jobs] alert generation failed', { err: (error as Error).message });
      }
    }

    lastRunAt = new Date();
    return { ranAt: lastRunAt.toISOString(), reports, queries, deactivated, alerts };
  } finally {
    running = false;
  }
}

/** Start the interval timer. Safe to call more than once. */
export function startJobRefreshScheduler(): void {
  if (timer) return;
  const minutes = refreshIntervalMinutes();
  const ms = minutes * 60_000;

  logger.info(`[jobs] scheduler started — refreshing every ${minutes} minutes`);
  timer = setInterval(() => {
    void refreshJobsOnce().catch(error => logger.warn('[jobs] scheduled refresh failed', { err: (error as Error).message }));
  }, ms);

  // Do not hold the process open purely for this timer.
  timer.unref?.();
}

export function stopJobRefreshScheduler(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}

/** How long the FIRST-STARTUP ingest may take before it is left running in the background. */
export function startupIngestionBudgetMs(): number {
  const raw = Number.parseInt(String(process.env.JOB_STARTUP_INGESTION_BUDGET_MS ?? ''), 10);
  return Number.isFinite(raw) && raw >= 1000 ? raw : 25000;
}

/**
 * First-startup ingestion (spec Part AY).
 *
 * A brand-new deployment has an empty job store and, with only an interval
 * timer, would show "no jobs" for up to six hours. This closes that gap without
 * either of the two things the spec forbids:
 *
 *   - it does NOT delay server startup indefinitely: the work is raced against
 *     JOB_STARTUP_INGESTION_BUDGET_MS and startup proceeds either way;
 *   - it does NOT run on candidate page loads — it runs once, at boot, and only
 *     when there is genuinely nothing stored yet.
 *
 * A refresh that outlives the budget keeps running in the background; the
 * caller is simply told that it did not wait for it.
 */
export async function runStartupIngestionIfEmpty(): Promise<{ ran: boolean; reason: string }> {
  const { totalActive } = await getFreshness();
  if (totalActive > 0) {
    return { ran: false, reason: `job store already has ${totalActive} active posting(s)` };
  }

  const configured = configuredProviders();
  if (configured.length === 0) {
    return { ran: false, reason: 'no provider is configured, so there is nothing to ingest' };
  }

  const budgetMs = startupIngestionBudgetMs();
  const refresh = refreshJobsOnce();
  // Never reject unhandled if the budget wins the race.
  refresh.catch(error => logger.warn('[jobs] background startup refresh failed', { err: (error as Error).message }));

  const finished = await Promise.race([
    refresh.then(() => true).catch(() => true),
    new Promise<boolean>(resolve => setTimeout(() => resolve(false), budgetMs)),
  ]);

  return finished
    ? { ran: true, reason: `completed within ${budgetMs} ms using: ${configured.map(p => p.name).join(', ')}` }
    : { ran: true, reason: `still running after the ${budgetMs} ms startup budget; continuing in the background` };
}

export function schedulerStatus() {
  return {
    intervalMinutes: refreshIntervalMinutes(),
    lastRunAt: lastRunAt?.toISOString() ?? null,
    running,
  };
}

export { getFreshness };