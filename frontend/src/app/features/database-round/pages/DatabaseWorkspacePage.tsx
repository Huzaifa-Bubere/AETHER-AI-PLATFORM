import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Clock, Database, Save, Send, X } from 'lucide-react';
import { databaseRoundApi } from '../services/databaseRound';
import { DB_ENGINE_LABELS, formatClock } from '../utils';
import type { DatabaseAttempt } from '../types';
import { SqlWorkspace } from '../components/SqlWorkspace';
import { DesignWorkspace } from '../components/DesignWorkspace';

function savedSnapshot(a: DatabaseAttempt | null): string {
  if (!a) return '';
  return JSON.stringify({
    query: a.query || '',
    queryTabs: a.queryTabs || [],
    activeTabId: a.activeTabId || 'tab-1',
    visualSchema: a.visualSchema || {},
    generatedDDL: a.generatedDDL || '',
    ddlEdited: Boolean(a.ddlEdited),
    explanation: a.explanation || '',
  });
}

export function DatabaseWorkspacePage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState<DatabaseAttempt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [remaining, setRemaining] = useState(0);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState('');
  const [working, setWorking] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  const attemptRef = useRef<DatabaseAttempt | null>(null);
  const deadlineRef = useRef(0);
  const savingRef = useRef(false);
  const lastSavedRef = useRef('');

  attemptRef.current = attempt;

  const pushError = useCallback((message: string) => {
    setErrorBanner(message);
    toast.error(message);
    setTimeout(() => setErrorBanner((current) => (current === message ? '' : current)), 8000);
  }, []);
  const pushMessage = useCallback((message: string) => {
    toast.success(message);
  }, []);

  useEffect(() => {
    if (!attemptId) return;
    (async () => {
      try {
        const data = await databaseRoundApi.getAttempt(attemptId);
        const next = data.attempt;
        setAttempt(next);
        attemptRef.current = next;
        lastSavedRef.current = savedSnapshot(next);
        deadlineRef.current = Date.now() + Number(next.timeRemainingSeconds || 0) * 1000;
        setRemaining(Number(next.timeRemainingSeconds || 0));
        setSaveStatus('saved');
        setLoading(false);
      } catch (e: any) {
        setError(e?.message || 'Failed to load workspace');
        setLoading(false);
      }
    })();
  }, [attemptId]);

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining(Math.max(0, Math.floor((deadlineRef.current - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (savedSnapshot(attemptRef.current) !== lastSavedRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  const persistDirty = useCallback(async (): Promise<boolean> => {
    const current = attemptRef.current;
    if (!current) return false;
    const snapshot = savedSnapshot(current);
    if (snapshot === lastSavedRef.current) {
      setSaveStatus('saved');
      return true;
    }
    if (savingRef.current) return false;
    if (!navigator.onLine) {
      setSaveStatus('error');
      pushError('You are offline. Changes are stored in this tab but not saved.');
      return false;
    }
    savingRef.current = true;
    setSaveStatus('saving');
    try {
      const res = await databaseRoundApi.save(current.id, {
        query: current.query,
        queryTabs: current.queryTabs,
        activeTabId: current.activeTabId,
        visualSchema: current.visualSchema,
        generatedDDL: current.generatedDDL,
        ddlEdited: current.ddlEdited,
        explanation: current.explanation,
        timeSpentSeconds: Math.max(0, Math.floor((Date.now() - new Date(current.startedAt).getTime()) / 1000)),
      });
      lastSavedRef.current = snapshot;
      setLastSavedAt(new Date(res?.savedAt || Date.now()).toLocaleTimeString());
      setSaveStatus('saved');
      return true;
    } catch (e: any) {
      setSaveStatus('error');
      pushError(e?.message || 'Autosave failed');
      return false;
    } finally {
      savingRef.current = false;
    }
  }, [pushError]);

  const patchAttempt = useCallback((patch: Partial<DatabaseAttempt>) => {
    setAttempt((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch } as DatabaseAttempt;
      attemptRef.current = next;
      return next;
    });
  }, []);

  // Debounced autosave whenever candidate work changes.
  const snapshotForEffect = savedSnapshot(attempt);
  useEffect(() => {
    if (loading || !attempt) return;
    if (snapshotForEffect === lastSavedRef.current) return;
    setSaveStatus('dirty');
    const timer = setTimeout(() => { void persistDirty(); }, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotForEffect, loading, attempt?.id]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void persistDirty();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [persistDirty]);

  const submit = async () => {
    const current = attemptRef.current;
    if (!current) return;
    if (!window.confirm('Submit this attempt for evaluation? You cannot edit it after submission.')) return;
    if (remaining <= 0 && !window.confirm('The timer has reached zero. Submit the saved work anyway?')) return;
    setWorking('Submitting and evaluating against hidden tests...');
    try {
      await persistDirty();
      const latest = attemptRef.current || current;
      await databaseRoundApi.submit(latest.id, {
        query: latest.query,
        queryTabs: latest.queryTabs,
        visualSchema: latest.visualSchema,
        generatedDDL: latest.generatedDDL,
        ddlEdited: latest.ddlEdited,
        explanation: latest.explanation,
        timeSpentSeconds: Math.max(0, Math.floor((Date.now() - new Date(latest.startedAt).getTime()) / 1000)),
      });
      navigate(`/database-round/attempts/${latest.id}/result`);
    } catch (e: any) {
      pushError(e?.message || 'Submission failed');
      setWorking('');
    }
  };

  const exit = async () => {
    await persistDirty();
    if (window.confirm('Exit the workspace? You can resume this attempt later before it expires.')) {
      navigate('/database-round');
    }
  };

  if (loading) return <div className="p-6">Loading Database Round workspace...</div>;
  if (error || !attempt) return <div className="p-6 text-red-600">{error || 'Attempt not found'}</div>;

  const assessment = attempt.assessment || {};
  const isDesign = assessment.assessmentType === 'DESIGN' || assessment.assessmentType === 'NORMALIZATION';
  const dirty = snapshotForEffect !== lastSavedRef.current;
  const saveLabel = saveStatus === 'saving' ? 'Saving...' : saveStatus === 'error' ? 'Save failed' : dirty ? 'Unsaved changes' : lastSavedAt ? `Saved ${lastSavedAt}` : 'Saved';

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="mr-2 min-w-0">
          <div className="truncate text-sm font-semibold">{assessment.title || 'Database Round'}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>{assessment.category}</span><span>·</span>
            <span className="inline-flex items-center gap-1"><Database className="h-3 w-3" /> {DB_ENGINE_LABELS[assessment.databaseEngine] || assessment.databaseEngine}</span><span>·</span>
            <span>{assessment.difficulty}</span><span>·</span>
            <span>Attempt #{attempt.attemptNumber || 1}</span>
          </div>
        </div>
        <div className={`flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-sm ${remaining <= 300 ? 'border-red-400 text-red-600' : ''}`}>
          <Clock className="h-4 w-4" /> {formatClock(remaining)}
        </div>
        <span className={`rounded px-2 py-1 text-xs ${saveStatus === 'error' ? 'bg-red-100 text-red-800' : dirty ? 'bg-amber-100 text-amber-800' : 'bg-muted'}`}>{saveLabel}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button onClick={() => persistDirty()} disabled={saveStatus === 'saving'} className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50"><Save className="h-3.5 w-3.5" /> Save</button>
          <button onClick={submit} disabled={!!working} className="flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"><Send className="h-3.5 w-3.5" /> Submit</button>
          <button onClick={exit} disabled={!!working} className="rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50"><X className="mr-1 inline h-3.5 w-3.5" />Exit</button>
        </div>
      </header>
      {working && <div className="border-b bg-muted px-3 py-1 text-xs text-muted-foreground">{working}</div>}
      {errorBanner && <div className="flex items-center justify-between border-b border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700"><span>{errorBanner}</span><button onClick={() => setErrorBanner('')}><X className="h-3.5 w-3.5" /></button></div>}
      {isDesign ? (
        <DesignWorkspace attempt={attempt} onPatch={patchAttempt} persist={persistDirty} pushError={pushError} />
      ) : (
        <SqlWorkspace attempt={attempt} onPatch={patchAttempt} persist={persistDirty} pushError={pushError} pushMessage={pushMessage} />
      )}
    </div>
  );
}

export default DatabaseWorkspacePage;
