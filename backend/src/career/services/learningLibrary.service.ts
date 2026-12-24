import mongoose from 'mongoose';
import { Course } from '../models/Course';
import { LearningTopic } from '../models/LearningTopic';
import { TopicProgress, type TopicState } from '../models/TopicProgress';
import { LearningVideo } from '../models/LearningVideo';
import { VideoProgress } from '../models/VideoProgress';
import { SavedCourse } from '../models/SavedCourse';
import { confidenceMap } from './skillProfile.service';
import { GAP_THRESHOLD } from './readiness.service';
import {
  isYoutubeConfigured,
  maybeRefreshTopicVideos,
  youtubeFallbackSearchUrl,
  type IOnDemandResult,
} from './youtube.service';
import logger from '../../utils/logger';

/**
 * AETHER Career Learning — subject/course catalogue + YouTube learning actions.
 *
 * Reuses the existing Course, LearningTopic, TopicProgress and LearningVideo
 * collections. Adds:
 *  - course catalogue browse/search and explainable weak-area recommendations
 *  - per-topic video listing with on-demand, quota-guarded YouTube refresh
 *  - explicit save / complete / view actions stored per user
 *  - a saved-learning view (videos, courses, bookmarked/in-progress topics)
 */

export function escapeRegex(value: string): string {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface ICatalogueProgress {
  completedTopics: number;
  totalTopics: number;
  percent: number;
  enrolled: boolean;
  lastAccessedAt: string | null;
}

/**
 * Progress is computed only from real persisted records. When a course has no
 * linked topics it falls back to lesson progress of role courses.
 */
export function computeCatalogueProgress(
  topicSlugs: string[],
  topicRows: Array<{ topicSlug: string; state?: TopicState; updatedAt?: Date | string }>,
  fallback?: { totalLessons: number; completedLessons: number; updatedAt?: Date | string | null },
): ICatalogueProgress {
  const states = new Map(topicRows.map(r => [String(r.topicSlug).toLowerCase(), r.state || 'NOT_STARTED']));
  const slugs = [...new Set(topicSlugs.map(s => String(s).toLowerCase()))];
  if (slugs.length > 0) {
    const completed = slugs.filter(s => states.get(s) === 'COMPLETED').length;
    const last = topicRows.reduce<string | null>((max, r) => {
      const v = r.updatedAt ? new Date(r.updatedAt).toISOString() : null;
      return v && (!max || v > max) ? v : max;
    }, null);
    return {
      completedTopics: completed,
      totalTopics: slugs.length,
      percent: Math.round((completed / slugs.length) * 100),
      enrolled: topicRows.length > 0,
      lastAccessedAt: last,
    };
  }
  const total = fallback?.totalLessons || 0;
  const completed = fallback?.completedLessons || 0;
  return {
    completedTopics: completed,
    totalTopics: total,
    percent: total ? Math.round((completed / total) * 100) : 0,
    enrolled: completed > 0,
    lastAccessedAt: fallback?.updatedAt ? new Date(fallback.updatedAt).toISOString() : null,
  };
}

/**
 * Build explainable recommendation reasons from real weak-area evidence.
 * No evidence means no personalised recommendation (never a random course).
 */
export function buildCourseReasons(input: {
  category?: string;
  weakTopics: Array<{ slug: string; title?: string; tags?: string[]; reason: 'quiz' | 'review' }>;
  weakSkills: string[];
}): { priority: number; reasons: string[] } {
  const reasons: string[] = [];
  let priority = 0;
  for (const wt of input.weakTopics.slice(0, 4)) {
    const label = wt.title || wt.slug.replace(/-/g, ' ');
    priority += 3;
    if (wt.reason === 'quiz') {
      const tags = wt.tags?.length ? ` (${wt.tags.join(', ')})` : '';
      reasons.push(`Recent practice answers in ${label} showed gaps${tags}.`);
    } else {
      reasons.push(`You marked ${label} as review needed.`);
    }
  }
  if (input.weakSkills.length > 0) {
    priority += Math.min(6, input.weakSkills.length * 2);
    reasons.push(`Your assessment skill profile shows low confidence in ${input.weakSkills.slice(0, 4).join(', ')}.`);
  }
  if (priority === 0 && input.category) {
    reasons.push(`Explore ${input.category} — no weak-area evidence yet, so this is not a personalised match.`);
  }
  return { priority: Math.min(100, priority * 10), reasons };
}

async function weakSignals(userId: string) {
  const uid = new mongoose.Types.ObjectId(userId);
  const [progressRows, conf] = await Promise.all([
    TopicProgress.find({ userId: uid }).select('topicSlug state quizAttempts').lean(),
    confidenceMap(userId).catch(() => new Map<string, { confidence: number }>()),
  ]);

  const weakTags = new Set<string>();
  const reviewSlugs: string[] = [];
  for (const row of progressRows as any[]) {
    for (const attempt of row.quizAttempts || []) {
      for (const tag of attempt.weakTags || []) weakTags.add(String(tag));
    }
    if (row.state === 'REVIEW_NEEDED') reviewSlugs.push(row.topicSlug);
  }

  const weakSkills: string[] = [];
  for (const [slug, info] of conf.entries()) {
    const value = Number((info as any)?.confidence);
    if (Number.isFinite(value) && value < GAP_THRESHOLD) weakSkills.push(slug);
  }

  const tagged = weakTags.size
    ? await LearningTopic.find({ status: 'published', 'quiz.topicTag': { $in: [...weakTags] } })
        .select('slug title quiz').lean()
    : [];
  const reviewTopics = reviewSlugs.length
    ? await LearningTopic.find({ slug: { $in: reviewSlugs }, status: 'published' }).select('slug title').lean()
    : [];

  const map = new Map<string, { slug: string; title?: string; tags: string[]; reason: 'quiz' | 'review' }>();
  for (const t of tagged as any[]) {
    const tags = (t.quiz || []).map((q: any) => q.topicTag).filter((tag: string) => weakTags.has(tag));
    map.set(t.slug, { slug: t.slug, title: t.title, tags: [...new Set(tags)], reason: 'quiz' });
  }
  for (const t of reviewTopics as any[]) {
    const existing = map.get(t.slug);
    map.set(t.slug, { slug: t.slug, title: t.title, tags: existing?.tags || [], reason: existing ? 'quiz' : 'review' });
  }
  return { weakSkills, weakTopicMap: map };
}

export interface ICatalogueCourseView {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  estimatedHours: number;
  skillsCovered: string[];
  learningObjectives: string[];
  topicSlugs: string[];
  topicCount: number;
  progress: ICatalogueProgress;
  saved: boolean;
  recommendation: { priority: number; reasons: string[] };
}

export async function listCatalogueCourses(
  userId: string,
  options: { search?: string; category?: string; recommended?: boolean; limit?: number } = {},
): Promise<{ courses: ICatalogueCourseView[]; categories: string[]; recommendationNote: string }> {
  const filter: Record<string, unknown> = { status: 'published', isCatalogue: true, isActive: { $ne: false } };
  if (options.category) filter.category = new RegExp(`^${escapeRegex(options.category)}$`, 'i');
  const search = String(options.search || '').trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { title: rx }, { description: rx }, { category: rx },
      { skillsCovered: { $elemMatch: { $regex: escapeRegex(search), $options: 'i' } } },
    ];
  }

  const [courses, categoriesRaw, signals] = await Promise.all([
    Course.find(filter).sort({ category: 1, title: 1 }).limit(Math.min(options.limit || 100, 200)).lean(),
    Course.distinct('category', { status: 'published', isCatalogue: true, isActive: { $ne: false } }),
    weakSignals(userId),
  ]);
  const categories = (categoriesRaw as string[]).filter(Boolean).sort();
  const allSlugs = [...new Set((courses as any[]).flatMap(c => c.topicSlugs || []))];
  const uid = new mongoose.Types.ObjectId(userId);

  const [topicRows, savedRows] = await Promise.all([
    allSlugs.length
      ? TopicProgress.find({ userId: uid, topicSlug: { $in: allSlugs } }).select('topicSlug state updatedAt').lean()
      : Promise.resolve([]),
    SavedCourse.find({ userId: uid }).select('courseSlug').lean(),
  ]);
  const savedSet = new Set((savedRows as any[]).map(r => r.courseSlug));
  const weakSkillLower = new Set(signals.weakSkills.map(s => s.toLowerCase()));

  let views: ICatalogueCourseView[] = (courses as any[]).map(course => {
    const slugs: string[] = course.topicSlugs || [];
    const slugLower = new Set(slugs.map(s => s.toLowerCase()));
    const rows = (topicRows as any[]).filter(r => slugLower.has(r.topicSlug));
    const weakTopics = slugs.map(s => signals.weakTopicMap.get(s)).filter(Boolean) as any[];
    const weakSkills = (course.skillsCovered || []).filter((s: string) => weakSkillLower.has(s.toLowerCase()));
    return {
      id: String(course._id),
      slug: course.slug,
      title: course.title,
      description: course.description,
      category: course.category || 'General',
      difficulty: course.difficulty,
      estimatedHours: course.estimatedHours,
      skillsCovered: course.skillsCovered || [],
      learningObjectives: course.learningObjectives || [],
      topicSlugs: slugs,
      topicCount: slugs.length,
      progress: computeCatalogueProgress(slugs, rows),
      saved: savedSet.has(course.slug),
      recommendation: buildCourseReasons({ category: course.category, weakTopics, weakSkills }),
    };
  });

  if (options.recommended) {
    views = views
      .filter(v => v.recommendation.priority > 0)
      .sort((a, b) => b.recommendation.priority - a.recommendation.priority);
  }

  const recommendationNote = options.recommended && views.length === 0
    ? 'No assessment or practice gap currently maps to a course. Complete an assessment or topic quiz to get personalised recommendations.'
    : 'Recommendations come from your assessment skill profile, topic quiz weak areas and review-needed topics.';

  return { courses: views, categories, recommendationNote };
}

export async function getCatalogueCourseDetail(userId: string, slug: string) {
  const course = await Course.findOne({
    slug: String(slug).toLowerCase(), status: 'published', isCatalogue: true, isActive: { $ne: false },
  }).lean();
  if (!course) return null;
  const c = course as any;
  const slugs: string[] = c.topicSlugs || [];
  const uid = new mongoose.Types.ObjectId(userId);

  const [topics, progressRows, videoRows, savedDoc] = await Promise.all([
    slugs.length
      ? LearningTopic.find({ slug: { $in: slugs }, status: 'published' })
          .select('slug title shortDescription group level estimatedMinutes order').lean()
      : Promise.resolve([]),
    slugs.length ? TopicProgress.find({ userId: uid, topicSlug: { $in: slugs } }).lean() : Promise.resolve([]),
    slugs.length ? LearningVideo.find({ topicSlug: { $in: slugs }, active: true }).select('topicSlug').lean() : Promise.resolve([]),
    SavedCourse.findOne({ userId: uid, courseSlug: c.slug }).lean(),
  ]);

  const progressMap = new Map((progressRows as any[]).map(p => [p.topicSlug, p]));
  const hasVideoSet = new Set((videoRows as any[]).map(v => v.topicSlug));
  const bySlug = new Map((topics as any[]).map(t => [t.slug, t]));
  const ordered = slugs.map(s => bySlug.get(s)).filter(Boolean) as any[];
  const lastAccessed = (progressRows as any[])
    .slice()
    .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime())[0];
  const nextTopic = ordered.find(t => progressMap.get(t.slug)?.state !== 'COMPLETED') || ordered[0] || null;

  const courseView: ICatalogueCourseView = {
    id: String(c._id),
    slug: c.slug,
    title: c.title,
    description: c.description,
    category: c.category || 'General',
    difficulty: c.difficulty,
    estimatedHours: c.estimatedHours,
    skillsCovered: c.skillsCovered || [],
    learningObjectives: c.learningObjectives || [],
    topicSlugs: slugs,
    topicCount: slugs.length,
    progress: computeCatalogueProgress(slugs, progressRows as any[]),
    saved: !!savedDoc,
    recommendation: { priority: 0, reasons: [] },
  };

  return {
    course: courseView,
    topics: ordered.map(t => {
      const p = progressMap.get(t.slug) as any;
      return {
        slug: t.slug,
        title: t.title,
        shortDescription: t.shortDescription,
        group: t.group || courseView.category,
        level: t.level,
        estimatedMinutes: t.estimatedMinutes,
        order: t.order,
        state: (p?.state || 'NOT_STARTED') as TopicState,
        bookmarked: !!p?.bookmarked,
        hasVideo: hasVideoSet.has(t.slug),
        bestQuizScore: p?.bestQuizScore ?? null,
      };
    }),
    saved: !!savedDoc,
    lastAccessedTopic: lastAccessed?.topicSlug || null,
    nextTopic: nextTopic ? { slug: nextTopic.slug, title: nextTopic.title } : null,
  };
}

export async function toggleSavedCourse(userId: string, slug: string, saved?: boolean): Promise<{ courseSlug: string; saved: boolean } | null> {
  const course = await Course.findOne({
    slug: String(slug).toLowerCase(), status: 'published', isCatalogue: true, isActive: { $ne: false },
  }).select('slug').lean();
  if (!course) return null;
  const uid = new mongoose.Types.ObjectId(userId);
  const existing = await SavedCourse.findOne({ userId: uid, courseSlug: course.slug });
  const nextSaved = saved === undefined ? !existing : !!saved;
  if (nextSaved) {
    await SavedCourse.findOneAndUpdate(
      { userId: uid, courseSlug: course.slug },
      { $setOnInsert: { userId: uid, courseSlug: course.slug, savedAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  } else {
    await SavedCourse.deleteOne({ userId: uid, courseSlug: course.slug });
  }
  return { courseSlug: course.slug, saved: nextSaved };
}

export async function listLibraryTopics(userId: string, options: { search?: string; courseSlug?: string } = {}) {
  const query: Record<string, unknown> = { status: 'published' };
  if (options.courseSlug) {
    const course = await Course.findOne({
      slug: String(options.courseSlug).toLowerCase(), status: 'published', isCatalogue: true,
    }).select('topicSlugs').lean();
    if (!course) return [];
    query.slug = { $in: (course as any).topicSlugs || [] };
  }
  const search = String(options.search || '').trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ title: rx }, { shortDescription: rx }, { group: rx }];
  }
  const topics = await LearningTopic.find(query)
    .select('slug title shortDescription group level estimatedMinutes order').sort({ order: 1, title: 1 }).limit(100).lean();
  const slugs = (topics as any[]).map(t => t.slug);
  if (slugs.length === 0) return [];
  const uid = new mongoose.Types.ObjectId(userId);
  const [progressRows, videoRows] = await Promise.all([
    TopicProgress.find({ userId: uid, topicSlug: { $in: slugs } }).select('topicSlug state bookmarked').lean(),
    LearningVideo.find({ topicSlug: { $in: slugs }, active: true }).select('topicSlug').lean(),
  ]);
  const pm = new Map((progressRows as any[]).map(p => [p.topicSlug, p]));
  const vm = new Set((videoRows as any[]).map(v => v.topicSlug));
  return (topics as any[]).map(t => ({
    slug: t.slug,
    title: t.title,
    shortDescription: t.shortDescription,
    group: t.group || 'General',
    level: t.level,
    estimatedMinutes: t.estimatedMinutes,
    state: (pm.get(t.slug)?.state || 'NOT_STARTED') as TopicState,
    bookmarked: !!pm.get(t.slug)?.bookmarked,
    hasVideo: vm.has(t.slug),
  }));
}

// ── YouTube videos for learning ───────────────────────────────────────────────

function videoLabel(video: { viewCount: number | null }): string {
  if (video.viewCount != null && video.viewCount >= 500_000) return 'Highly viewed, relevant video';
  if (video.viewCount != null && video.viewCount >= 50_000) return 'Popular recommended video';
  return 'Recommended for this topic';
}

export async function getTopicLearningVideos(
  userId: string,
  slug: string,
  options: { refresh?: boolean; now?: number } = {},
) {
  const topic = await LearningTopic.findOne({ slug: String(slug).toLowerCase(), status: 'published' }).lean();
  if (!topic) return null;
  const t = topic as any;

  let refreshResult: IOnDemandResult | null = null;
  if (isYoutubeConfigured()) {
    try {
      refreshResult = await maybeRefreshTopicVideos(t, { force: !!options.refresh, now: options.now });
    } catch (err: any) {
      refreshResult = { refreshed: false, configured: true, reason: err?.message || 'YouTube refresh failed' };
    }
  }

  const rows = await LearningVideo.find({ topicSlug: t.slug, active: true }).sort({ rankingScore: -1 }).limit(8).lean();
  const progressRows = rows.length
    ? await VideoProgress.find({
        userId: new mongoose.Types.ObjectId(userId),
        youtubeVideoId: { $in: (rows as any[]).map(v => v.youtubeVideoId) },
      }).lean()
    : [];
  const pm = new Map((progressRows as any[]).map(p => [p.youtubeVideoId, p]));

  const configured = isYoutubeConfigured();
  const message = !configured
    ? 'YouTube video search is not configured on this server. Use the YouTube search link below to find videos for this topic.'
    : rows.length === 0
      ? (refreshResult?.reason || 'No videos are stored for this topic yet.')
      : null;

  return {
    topic: { slug: t.slug, title: t.title, group: t.group || 'General', level: t.level },
    videos: (rows as any[]).map(v => {
      const p = pm.get(v.youtubeVideoId) as any;
      return {
        youtubeVideoId: v.youtubeVideoId,
        title: v.title,
        channelTitle: v.channelTitle,
        thumbnail: v.thumbnail,
        duration: v.duration,
        durationSeconds: v.durationSeconds ?? null,
        viewCount: v.viewCount ?? null,
        likeCount: v.likeCount ?? null,
        publishedAt: v.publishedAt ?? null,
        rankingScore: v.rankingScore,
        rankingReasons: v.rankingReasons || [],
        fetchedAt: v.fetchedAt,
        label: videoLabel(v),
        saved: !!p?.saved,
        completed: !!p?.completed,
        lastWatchedAt: p?.lastWatchedAt ?? null,
      };
    }),
    status: {
      configured,
      available: rows.length > 0,
      credentialRequest: configured ? null : 'Set YOUTUBE_API_KEY on the backend to enable video recommendations.',
      lastFetchedAt: rows.length ? (rows[0] as any).fetchedAt : null,
      message,
      fallbackUrl: youtubeFallbackSearchUrl(t),
      refresh: refreshResult,
    },
  };
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;

export async function setVideoAction(
  userId: string,
  slug: string,
  videoId: string,
  action: 'save' | 'unsave' | 'complete' | 'uncomplete' | 'view',
) {
  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  const topic = await LearningTopic.findOne({ slug: String(slug).toLowerCase(), status: 'published' }).select('slug').lean();
  if (!topic) return null;
  const video = await LearningVideo.findOne({
    topicSlug: (topic as any).slug, youtubeVideoId: videoId, active: true,
  }).lean();
  if (!video) return null;
  const v = video as any;
  const uid = new mongoose.Types.ObjectId(userId);
  const now = new Date();
  const update: Record<string, unknown> = {
    title: v.title || '',
    channelTitle: v.channelTitle || '',
    thumbnail: v.thumbnail || '',
    duration: v.duration || '',
  };
  if (action === 'save') Object.assign(update, { saved: true, savedAt: now });
  if (action === 'unsave') update.saved = false;
  if (action === 'complete') Object.assign(update, { completed: true, completedAt: now });
  if (action === 'uncomplete') Object.assign(update, { completed: false, completedAt: null });
  if (action === 'view') update.lastWatchedAt = now;

  const saved = await VideoProgress.findOneAndUpdate(
    { userId: uid, youtubeVideoId: videoId },
    { $set: update, $setOnInsert: { userId: uid, topicSlug: (topic as any).slug, youtubeVideoId: videoId } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  const doc = saved as any;
  return {
    youtubeVideoId: videoId,
    saved: !!doc?.saved,
    completed: !!doc?.completed,
    lastWatchedAt: doc?.lastWatchedAt ?? null,
  };
}

export async function listSavedLearning(userId: string) {
  const uid = new mongoose.Types.ObjectId(userId);
  const [videos, topicRows, savedCourses] = await Promise.all([
    VideoProgress.find({
      userId: uid,
      $or: [{ saved: true }, { completed: true }, { lastWatchedAt: { $ne: null } }],
    }).sort({ updatedAt: -1 }).limit(100).lean(),
    TopicProgress.find({
      userId: uid,
      $or: [{ state: { $in: ['IN_PROGRESS', 'REVIEW_NEEDED'] } }, { bookmarked: true }],
    }).sort({ updatedAt: -1 }).limit(100).lean(),
    SavedCourse.find({ userId: uid }).sort({ savedAt: -1 }).lean(),
  ]);

  const courseDocs = savedCourses.length
    ? await Course.find({ slug: { $in: (savedCourses as any[]).map(c => c.courseSlug) }, status: 'published' })
        .select('slug title description category difficulty estimatedHours topicSlugs').lean()
    : [];
  const courseMap = new Map((courseDocs as any[]).map(c => [c.slug, c]));

  const topicSlugs = [...new Set((topicRows as any[]).map(t => t.topicSlug))];
  const topicDocs = topicSlugs.length
    ? await LearningTopic.find({ slug: { $in: topicSlugs }, status: 'published' })
        .select('slug title group level estimatedMinutes').lean()
    : [];
  const topicMap = new Map((topicDocs as any[]).map(t => [t.slug, t]));
  const progressRows = topicSlugs.length
    ? await TopicProgress.find({ userId: uid, topicSlug: { $in: topicSlugs } })
        .select('topicSlug state bestQuizScore updatedAt').lean()
    : [];
  const pm = new Map((progressRows as any[]).map(p => [p.topicSlug, p]));

  const mapVideo = (v: any) => ({
    youtubeVideoId: v.youtubeVideoId,
    topicSlug: v.topicSlug,
    title: v.title,
    channelTitle: v.channelTitle,
    thumbnail: v.thumbnail,
    duration: v.duration,
    saved: !!v.saved,
    completed: !!v.completed,
    savedAt: v.savedAt ?? null,
    completedAt: v.completedAt ?? null,
    lastWatchedAt: v.lastWatchedAt ?? null,
    watchUrl: `https://www.youtube.com/watch?v=${v.youtubeVideoId}`,
  });

  const savedVideos = (videos as any[]).filter(v => v.saved).map(mapVideo);
  const completedVideos = (videos as any[]).filter(v => v.completed).map(mapVideo);
  const recentVideos = (videos as any[]).filter(v => !v.saved && !v.completed && v.lastWatchedAt).slice(0, 20).map(mapVideo);

  return {
    savedVideos,
    completedVideos,
    recentVideos,
    topics: (topicRows as any[]).map(t => {
      const doc = topicMap.get(t.topicSlug) as any;
      const prog = pm.get(t.topicSlug) as any;
      return {
        slug: t.topicSlug,
        title: doc?.title || t.topicSlug,
        group: doc?.group || 'General',
        level: doc?.level || 'beginner',
        estimatedMinutes: doc?.estimatedMinutes || 0,
        state: prog?.state || t.state || 'IN_PROGRESS',
        bookmarked: !!t.bookmarked,
        bestQuizScore: prog?.bestQuizScore ?? null,
        updatedAt: t.updatedAt,
      };
    }),
    savedCourses: (savedCourses as any[]).map(sc => {
      const c = courseMap.get(sc.courseSlug) as any;
      if (!c) return null;
      return {
        slug: c.slug,
        title: c.title,
        description: c.description,
        category: c.category || 'General',
        difficulty: c.difficulty,
        estimatedHours: c.estimatedHours,
        topicCount: (c.topicSlugs || []).length,
        savedAt: sc.savedAt,
      };
    }).filter(Boolean),
    counts: {
      savedVideos: savedVideos.length,
      completedVideos: completedVideos.length,
      topics: (topicRows as any[]).length,
      savedCourses: (savedCourses as any[]).length,
    },
  };
}
