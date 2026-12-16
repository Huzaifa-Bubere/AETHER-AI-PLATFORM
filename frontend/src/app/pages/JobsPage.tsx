import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, RefreshCw, Search } from 'lucide-react';
import { Button } from '../components/ui/button';
import { JobCard } from '../components/jobs/JobCard';
import {
  fetchJobs,
  saveJob,
  unsaveJob,
  fetchSavedJobs,
  recordJobVisit,
  EXPERIENCE_FILTER_OPTIONS,
  INDIA_LOCATION_SUGGESTIONS,
  type JobListResponse,
  type JobSummary,
  type WorkMode,
  type JobType,
  type ExperienceLevel,
} from '../services/jobs';
import { fetchRoleGoals } from '../services/roleProgress';
import { useAuthStore } from '../stores/authStore';
import toast from 'react-hot-toast';

/**
 * AETHER Jobs (spec §57, §64).
 *
 * Lists real postings from configured providers, filtered to the candidate's
 * target roles. Filters are server-side; the page never filters client-side and
 * reorders results itself.
 */

/**
 * How often the list re-checks for newly ingested postings.
 *
 * This polls AETHER's own API over stored data — it never calls an external job
 * provider, so it cannot spend a provider's rate-limit budget. New postings only
 * arrive when the server's scheduler or an admin refresh ingests them, which is
 * why one minute is frequent enough.
 */
const JOBS_AUTO_REFRESH_MS = 60_000;

/**
 * Persisted "already acknowledged" job ids, per account.
 *
 * Only opaque posting ids are stored — no job content and no personal data — so
 * the new-jobs badge stays accurate after a reload instead of re-baselining
 * everything on screen. The list is bounded: re-checking thousands of ids on
 * every poll is wasted work and localStorage has a small quota, so the oldest
 * ids are dropped first. At 20 postings a page, 1000 ids is roughly 50 pages of
 * browsing history.
 */
const SEEN_JOBS_STORAGE_PREFIX = 'aether.jobs.seen.v1';
const MAX_PERSISTED_SEEN_IDS = 1000;

function seenJobsStorageKey(userId: string | null): string {
  return `${SEEN_JOBS_STORAGE_PREFIX}:${userId ?? 'anonymous'}`;
}

/** Null means this browser has no record yet for the account (a first visit). */
function readSeenJobIds(userId: string | null): string[] | null {
  try {
    const raw = window.localStorage.getItem(seenJobsStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ids?: unknown };
    if (!Array.isArray(parsed?.ids)) return null;
    return parsed.ids.filter((id): id is string => typeof id === 'string');
  } catch {
    // Corrupt entry or storage unavailable (private mode): behave like a new visit.
    return null;
  }
}

function writeSeenJobIds(userId: string | null, ids: Set<string>): void {
  try {
    const bounded = [...ids].slice(-MAX_PERSISTED_SEEN_IDS);
    window.localStorage.setItem(
      seenJobsStorageKey(userId),
      JSON.stringify({ ids: bounded, savedAt: new Date().toISOString() }),
    );
  } catch {
    // Quota exceeded or storage blocked — the in-memory set still works for this session.
  }
}
export function JobsPage() {
  const navigate = useNavigate();
  // Filters live in the URL so refresh, back/forward and shared links all work.
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<JobListResponse | null>(null);
  const [roles, setRoles] = useState<Array<{ roleSlug: string; roleName: string; isPrimary: boolean }>>([]);
  const [role, setRole] = useState(() => searchParams.get('role') ?? '');
  const [qInput, setQInput] = useState(() => searchParams.get('q') ?? '');
  // `q` is the DEBOUNCED value that actually triggers a request.
  const [q, setQ] = useState(qInput);
  const [location, setLocation] = useState(() => searchParams.get('location') ?? '');
  // Location scope (spec §54). DEFAULTS TO INDIA: the only provider that works
  // without credentials is a global remote board with no country data, so an
  // unscoped list reads as a wall of foreign listings. 'all' is stored
  // explicitly, so choosing "All locations" survives a refresh instead of
  // snapping back to India.
  const [country, setCountry] = useState(() => searchParams.get('country') ?? 'in');
  const [workMode, setWorkMode] = useState<WorkMode | ''>(() => (searchParams.get('workMode') as WorkMode) ?? '');
  const [jobType, setJobType] = useState<JobType | ''>(() => (searchParams.get('jobType') as JobType) ?? '');
  const [experience, setExperience] = useState<ExperienceLevel | ''>(
    () => (searchParams.get('experience') as ExperienceLevel) ?? '',
  );
  const [postedWithinDays, setPostedWithinDays] = useState(() => searchParams.get('postedWithinDays') ?? '');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  // Real count of jobs newer than the candidate's previous visit. Null means
  // there is no honest baseline yet, so NO badge is shown (spec §F1).
  const [newJobs, setNewJobs] = useState<number | null>(null);
  // True while a BACKGROUND refresh is running. Distinct from `loading` so a
  // poll never replaces the list with a skeleton.
  const [refreshing, setRefreshing] = useState(false);
  /** Identifies the newest request; responses from older ones are discarded. */
  const requestSeq = useRef(0);
  const inFlight = useRef(0);
  // Zoomed-out scope for the persistence key: ids are per ACCOUNT, so one
  // candidate's history can never mark another's postings as read.
  const currentUserId = useAuthStore.getState().user?.id ?? null;

  // Read the stored set ONCE per mount, so a reload resumes where it left off.
  // `existed` distinguishes "first ever visit" from "returning visit with an
  // empty set", which is what keeps a new candidate from seeing a fake badge.
  const [storedSeen] = useState(() => {
    const ids = readSeenJobIds(currentUserId);
    return { ids: new Set(ids ?? []), existed: ids !== null };
  });
  /** Postings this candidate has already acknowledged as seen. */
  const seenIdsRef = useRef<Set<string>>(storedSeen.ids);
  const seenExistedRef = useRef(storedSeen.existed);
  /** Postings that arrived and are still unacknowledged. */
  const freshIdsRef = useRef<Set<string>>(new Set());
  const [freshCount, setFreshCount] = useState(0);
  /** False until the FIRST request of this mount has completed. */
  const initialLoadDoneRef = useRef(false);

  const persistSeenJobs = useCallback(() => {
    writeSeenJobIds(currentUserId, seenIdsRef.current);
  }, [currentUserId]);

  // Set once the candidate chooses a location scope themselves, so the
  // default correction below never overrules an explicit choice.
  const scopeTouched = useRef(false);

  // Track whether the role filter came from the user/URL so the primary-role
  // default never fights an explicit choice.
  const roleFromUrl = useRef(searchParams.get('role') != null);

  useEffect(() => {
    fetchRoleGoals()
      .then(goals => setRoles(goals.map(g => ({ roleSlug: g.roleSlug, roleName: g.roleName, isPrimary: g.isPrimary }))))
      .catch(() => setRoles([]));
  }, []);

  // Keyword input is debounced so a request is not fired on every keystroke.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setQ(qInput);
      setPage(1);
    }, 400);
    return () => window.clearTimeout(t);
  }, [qInput]);

  // PART 5: when /jobs opens without an explicit role in the URL, prefer the
  // candidate's PRIMARY role. This is only a search view preference -- it never
  // writes to the stored primaryRole.
  useEffect(() => {
    if (roleFromUrl.current || role) return;
    const primary = roles.find(r => r.isPrimary);
    if (primary) setRole(primary.roleSlug);
  }, [roles, role]);

  // Mirror filter state into the URL (replace, so history is not spammed).
  useEffect(() => {
    const next: Record<string, string> = {};
    if (role) next.role = role;
    if (q) next.q = q;
    if (location) next.location = location;
    next.country = country;
    if (workMode) next.workMode = workMode;
    if (jobType) next.jobType = jobType;
    if (experience) next.experience = experience;
    if (postedWithinDays) next.postedWithinDays = postedWithinDays;
    if (page > 1) next.page = String(page);
    setSearchParams(next, { replace: true });
  }, [role, q, location, country, workMode, jobType, experience, postedWithinDays, page, setSearchParams]);

  /**
   * Fetch the current page of postings.
   *
   * `silent` is the auto-refresh path: it keeps the existing cards on screen
   * while it runs and does not raise a transient error banner, so a momentary
   * network blip never replaces a usable list with an error.
   */
  const load = useCallback(async (options: { silent?: boolean } = {}) => {
    const silent = options.silent === true;
    // A poll never stacks on top of a request already running; a filter change
    // always goes through, and its response supersedes any in-flight poll.
    if (silent && inFlight.current > 0) return;
    const seq = ++requestSeq.current;
    inFlight.current += 1;

    if (silent) setRefreshing(true);
    else { setLoading(true); setError(null); }

    try {
      const response = await fetchJobs({
        role: role || undefined,
        q: q || undefined,
        location: location || undefined,
        country,
        workMode: workMode || undefined,
        jobType: jobType || undefined,
        experience: experience || undefined,
        postedWithinDays: postedWithinDays ? Number(postedWithinDays) : undefined,
        page,
      });
      // Discard a response that a newer request has already superseded, so a
      // slow poll can never overwrite results for a filter just applied.
      if (seq === requestSeq.current) {
        const ids = response.jobs.map(job => job.id);
        const unseen = ids.filter(
          id => !seenIdsRef.current.has(id) && !freshIdsRef.current.has(id),
        );
        const isFirstRequest = !initialLoadDoneRef.current;
        initialLoadDoneRef.current = true;

        if (!seenExistedRef.current) {
          // First ever visit for this account in this browser: what is on screen
          // is the baseline, not "new", so no badge is shown.
          for (const id of ids) seenIdsRef.current.add(id);
          seenExistedRef.current = true;
          persistSeenJobs();
        } else if (isFirstRequest || silent) {
          // Returning visit: postings absent from the persisted set are unseen,
          // whether the page was just reopened (first request) or the postings
          // arrived through auto-refresh.
          for (const id of unseen) freshIdsRef.current.add(id);
          if (unseen.length > 0) setFreshCount(freshIdsRef.current.size);
        } else {
          // Paging or a filter change shows a DIFFERENT slice of the same store.
          // Those postings are on screen now, so record them as seen rather than
          // reporting the user's own navigation as "new jobs arrived".
          for (const id of ids) seenIdsRef.current.add(id);
          persistSeenJobs();
        }
        setData(response);
      }
    } catch (err) {
      if (seq === requestSeq.current && !silent) {
        setError(err instanceof Error ? err.message : 'Could not load jobs.');
      }
    } finally {
      inFlight.current = Math.max(0, inFlight.current - 1);
      if (silent) setRefreshing(false);
      else setLoading(false);
    }
  }, [role, q, location, country, workMode, jobType, experience, postedWithinDays, page]);

  /** Clear the unseen-jobs badge and remember it across reloads. */
  const acknowledgeFreshJobs = useCallback(() => {
    for (const id of freshIdsRef.current) seenIdsRef.current.add(id);
    freshIdsRef.current.clear();
    persistSeenJobs();
    setFreshCount(0);
  }, [persistSeenJobs]);

  useEffect(() => {
    void load();
  }, [load]);

  // Auto-refresh: poll the stored postings so newly ingested jobs appear without
  // a manual reload. Paused while the tab is hidden (no wasted requests) and
  // caught up immediately when the candidate returns to it. The interval resets
  // whenever the filters change, because `load` is rebuilt for the new query.
  useEffect(() => {
    const poll = () => {
      if (document.visibilityState === 'hidden') return;
      void load({ silent: true });
    };
    const timer = window.setInterval(poll, JOBS_AUTO_REFRESH_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void load({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [load]);

  // India is the default scope, but when NO configured provider can return
  // country-specific postings that default can only ever produce an empty page.
  // In that case fall back to "All locations" once — the filters, ranking and
  // resume matching still apply, and the selector shows the scope in use.
  useEffect(() => {
    if (scopeTouched.current || !data || country !== 'in') return;
    if ((data.locationScope.countryAwareProviders?.length ?? 0) > 0) return;
    if (data.jobs.length > 0) return;
    setCountry('all');
  }, [data, country]);

  // Saved state comes from the SERVER, not local component state, so a job
  // saved in a previous session still shows as saved after refresh (spec §11).
  const loadSaved = useCallback(async () => {
    try {
      const saved = await fetchSavedJobs();
      setSavedIds(new Set(saved.items.map(i => i.job?.id).filter((id): id is string => Boolean(id))));
    } catch {
      // Leave the set untouched; the list is still usable without it.
    }
  }, []);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  // Record the visit and learn how much is new. The backend reads the previous
  // timestamp before writing the new one, so the count is never measured against
  // a stamp this request just moved (spec §F2).
  useEffect(() => {
    recordJobVisit(role || null)
      .then(result => setNewJobs(result.newJobs))
      .catch(() => setNewJobs(null));
  }, [role]);

  const toggleSave = async (job: JobSummary) => {
    const wasSaved = savedIds.has(job.id);
    // Optimistic, then reconciled against the server so a failed write is undone.
    setSavedIds(prev => {
      const next = new Set(prev);
      if (wasSaved) next.delete(job.id); else next.add(job.id);
      return next;
    });
    try {
      if (wasSaved) {
        await unsaveJob(job.id);
        toast.success('Removed from saved jobs');
      } else {
        await saveJob(job.id);
        toast.success('Saved');
      }
      void loadSaved();
    } catch {
      setSavedIds(prev => {
        const next = new Set(prev);
        if (wasSaved) next.add(job.id); else next.delete(job.id);
        return next;
      });
      toast.error('Could not update saved jobs');
    }
  };

  const inputClass = 'rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary';

  const isAdmin = (useAuthStore.getState().user?.auth as { role?: string } | undefined)?.role === 'admin';
  // India scope is selected but NO configured provider can even return
  // country-specific postings. That is an infrastructure fact, not an empty
  // search result, and the two must never be presented as the same thing
  // (spec Part BB).
  const indiaSourceMissing = country === 'in' && (data?.locationScope.countryAwareProviders?.length ?? 0) === 0;
  const emptyHeadline = indiaSourceMissing
    ? 'Live India job data is temporarily unavailable'
    : data?.locationScope.country
      ? 'No India postings matched these filters'
      : 'No jobs matched these filters';

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-bold text-foreground">Jobs</h1>
        <p className="text-sm text-muted-foreground">
          {data?.freshness.lastFetchedRelative
            ? `Updated ${data.freshness.lastFetchedRelative} · ${data.freshness.totalActive} active postings`
            : 'Current job postings from configured providers.'}
          {country === 'all' && data && (data.locationScope.countryAwareProviders?.length ?? 0) === 0
            ? ' · No India-specific job source is configured yet, so all locations are shown.'
            : ''}
          {refreshing && (
            <span className="ml-2 inline-flex items-center gap-1 text-xs text-primary">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Checking for new jobs…
            </span>
          )}
        </p>
      </header>

      {/* Real "new since last visit" count. Rendered only when the count is real. */}
      {newJobs != null && newJobs > 0 && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm text-foreground">
          {newJobs} new job{newJobs === 1 ? '' : 's'} matching this search since your last visit.
        </div>
      )}

      {/*
        Postings this candidate has not acknowledged yet, whether they arrived
        during this visit or while the page was closed. The list has already
        been updated in place, so this is an attention marker rather than a
        hidden reveal; acknowledging it only clears the count.
      */}
      {freshCount > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 text-sm text-foreground"
        >
          <span className="inline-flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-primary" />
            {freshCount} new job{freshCount === 1 ? '' : 's'} you haven't seen yet.
          </span>
          <Button variant="ghost" size="sm" onClick={acknowledgeFreshJobs}>
            Mark as seen
          </Button>
        </div>
      )}

      {/* Filters */}
      <section className="rounded-xl border border-border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs font-medium text-muted-foreground sm:col-span-2">
            Search
            <input
              className={`${inputClass} w-full`}
              value={qInput}
              onChange={e => { setQInput(e.target.value); setPage(1); }}
              placeholder="Job title, skill or company"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            Target role
            <select
              className={`${inputClass} w-full`}
              value={role}
              onChange={e => { setRole(e.target.value); setPage(1); }}
            >
              <option value="">All my roles</option>
              {roles.map(r => (
                <option key={r.roleSlug} value={r.roleSlug}>
                  {r.roleName}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            Location scope
            {/*
              Defaults to India. "All locations" is a deliberate opt-in, not a
              fallback, so the page never silently mixes markets.
            */}
            <select
              className={`${inputClass} w-full`}
              value={country}
              onChange={e => { scopeTouched.current = true; setCountry(e.target.value); setPage(1); }}
            >
              <option value="in">India</option>
              <option value="all">All locations</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            Location
            {/*
              Advisory suggestions only. The input stays a free-text field, so
              any location a provider returns is still searchable — the list is
              never treated as a whitelist (spec §54).
            */}
            <input
              className={`${inputClass} w-full`}
              value={location}
              onChange={e => { setLocation(e.target.value); setPage(1); }}
              placeholder="City or country"
              list="aether-location-suggestions"
            />
            <datalist id="aether-location-suggestions">
              {INDIA_LOCATION_SUGGESTIONS.map(city => (
                <option key={city} value={city} />
              ))}
            </datalist>
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            Work mode
            <select
              className={`${inputClass} w-full`}
              value={workMode}
              onChange={e => { setWorkMode(e.target.value as WorkMode | ''); setPage(1); }}
            >
              <option value="">Any</option>
              <option value="REMOTE">Remote</option>
              <option value="HYBRID">Hybrid</option>
              <option value="ONSITE">On-site</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            Job type
            <select
              className={`${inputClass} w-full`}
              value={jobType}
              onChange={e => { setJobType(e.target.value as JobType | ''); setPage(1); }}
            >
              <option value="">Any</option>
              <option value="FULL_TIME">Full-time</option>
              <option value="PART_TIME">Part-time</option>
              <option value="INTERNSHIP">Internship</option>
              <option value="CONTRACT">Contract</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            Experience
            <select
              className={`${inputClass} w-full`}
              value={experience}
              onChange={e => { setExperience(e.target.value as ExperienceLevel | ''); setPage(1); }}
            >
              {EXPERIENCE_FILTER_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            Date posted
            <select
              className={`${inputClass} w-full`}
              value={postedWithinDays}
              onChange={e => { setPostedWithinDays(e.target.value); setPage(1); }}
            >
              <option value="">Any time</option>
              <option value="1">Last 24 hours</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
            </select>
          </label>
        </div>

        {/*
          Quick chips (spec Part BC). Each one only sets filters that already
          exist, so a chip is exactly a shortcut and never a hidden query mode.
        */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Quick filters</span>
          {([
            { label: 'Internships', active: jobType === 'INTERNSHIP', apply: () => { setJobType('INTERNSHIP'); setExperience(''); setPage(1); } },
            { label: 'Fresher', active: experience === 'ENTRY', apply: () => { setExperience('ENTRY'); setJobType(''); setPage(1); } },
            { label: 'Remote', active: workMode === 'REMOTE', apply: () => { setWorkMode('REMOTE'); setPage(1); } },
            { label: 'Posted today', active: postedWithinDays === '1', apply: () => { setPostedWithinDays('1'); setPage(1); } },
            { label: 'Posted this week', active: postedWithinDays === '7', apply: () => { setPostedWithinDays('7'); setPage(1); } },
          ] as const).map(chip => (
            <button
              key={chip.label}
              type="button"
              aria-pressed={chip.active}
              onClick={() => {
                if (chip.active) {
                  // Toggling the chip off clears only the filter it owns.
                  if (chip.label === 'Internships') setJobType('');
                  if (chip.label === 'Fresher') setExperience('');
                  if (chip.label === 'Remote') setWorkMode('');
                  if (chip.label.startsWith('Posted')) setPostedWithinDays('');
                  setPage(1);
                } else {
                  chip.apply();
                }
              }}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                chip.active
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border text-muted-foreground hover:border-primary/40'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div role="alert" className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {error}
          </span>
          <Button variant="ghost" size="sm" onClick={() => void load()}>
            <RefreshCw className="mr-1 h-4 w-4" />
            Retry
          </Button>
        </div>
      )}

      {/* No provider configured — say so plainly rather than inventing listings */}
      {data?.noProviderConfigured && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">No live job provider is configured.</p>
          <p className="mt-1">
            {data.providers.map(p => `${p.name}: ${p.hint}`).join(' · ')} — AETHER will not show
            invented postings in the meantime.
          </p>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : data && data.jobs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <Search className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">{emptyHeadline}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {/* The server's reason explains WHY (e.g. no India-capable provider
                is configured) rather than leaving a bare empty list. */}
            {indiaSourceMissing
              ? 'No configured source currently returns India-specific postings. Your filters are unchanged — this is a data-availability issue, not an empty search. Showing all locations will include global remote postings.'
              : data.locationScope.emptyReason
                ?? (data.noProviderConfigured
                  ? 'Configure a job provider to start receiving current postings.'
                  : 'Try widening your filters or clearing the search term.')}
          </p>
          {/* Configuration guidance is for ADMIN eyes only: a candidate must never
              see environment variable names or internal setup state. */}
          {isAdmin && indiaSourceMissing && (
            <p className="mx-auto mt-3 max-w-xl rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Admin: configure ADZUNA_APP_ID, ADZUNA_APP_KEY and ADZUNA_COUNTRY=in in the backend
              environment, then run Refresh Now from the admin dashboard. RemoteOK is a global remote
              board and cannot supply India-specific postings.
            </p>
          )}
          {data.locationScope.country && (
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => { setCountry('all'); setPage(1); }}
            >
              Show all locations
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {data?.jobs.map(job => (
            <JobCard
              key={job.id}
              job={job}
              saved={savedIds.has(job.id)}
              onSave={toggleSave}
              onAnalyze={() => navigate(`/job-fit?jobId=${job.id}`)}
            />
          ))}
        </div>
      )}

      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {data.page} of {data.pages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= data.pages} onClick={() => setPage(p => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}