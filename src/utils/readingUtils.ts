import {
  AiChatMessage,
  AiPersona,
  BookStatus,
  EpisodeNote,
  MediaType,
  ReadingAiLog,
  ReadingBook,
  ShortStoryNote,
  TmdbSeasonSummary,
} from '../types/reading';

export const MEDIA_TYPES: MediaType[] = ['book', 'movie', 'drama', 'other'];

export function normalizeMediaType(raw: unknown): MediaType {
  if (raw === 'movie' || raw === 'drama' || raw === 'other' || raw === 'book') {
    return raw;
  }
  return 'book';
}

export function normalizeStatus(raw: unknown): BookStatus {
  if (raw === 'completed') return 'completed';
  if (raw === 'dropped') return 'dropped';
  // Legacy 'reading' and any unknown value normalize cleanly to 'in_progress'
  return 'in_progress';
}

export function getMediaType(book?: Pick<ReadingBook, 'mediaType'> | null): MediaType {
  return normalizeMediaType(book?.mediaType);
}

export function isVideoMedia(mediaType: MediaType): boolean {
  return mediaType === 'movie' || mediaType === 'drama';
}

export function getMediaLabel(mediaType: MediaType): string {
  switch (mediaType) {
    case 'movie':
      return '영화';
    case 'drama':
      return '드라마';
    case 'other':
      return '기타';
    case 'book':
    default:
      return '도서';
  }
}

export function getStatusLabel(status: BookStatus, context: MediaType | 'all' = 'all'): string {
  if (context === 'book') {
    if (status === 'in_progress') return '읽는중';
    if (status === 'completed') return '완독';
    return '중단';
  }
  if (context === 'movie' || context === 'drama') {
    if (status === 'in_progress') return '시청중';
    if (status === 'completed') return '완주';
    return '하차';
  }
  if (context === 'other') {
    if (status === 'in_progress') return '시청중';
    if (status === 'completed') return '완주';
    return '하차';
  }
  if (status === 'in_progress') return '진행중';
  if (status === 'completed') return '완료';
  return '중단';
}

export function getMediaActionLabels(mediaType: MediaType) {
  if (mediaType === 'book') {
    return {
      completeAction: '완독 처리',
      completeVerb: '완독',
      completeSave: '완독 저장하기',
      completeDateLabel: '완독일 (종료일)',
      dropAction: '중단 처리',
      dropVerb: '중단',
      dropSave: '중단으로 보관하기',
      dropDateLabel: '중단일',
      dropPointLabel: '중단 지점 (페이지/챕터)',
      dropPointPlaceholder: '예: p.142 / 3장',
      resumeAction: '다시 읽기',
      startDateLabel: '독서 시작일',
      creatorLabel: '작가',
      publisherLabel: '출판사',
      unit: '권',
      itemNoun: '책',
    };
  }
  if (mediaType === 'movie') {
    return {
      completeAction: '완주 처리',
      completeVerb: '완주',
      completeSave: '완주 저장하기',
      completeDateLabel: '시청 완료일',
      dropAction: '하차 처리',
      dropVerb: '하차',
      dropSave: '하차로 보관하기',
      dropDateLabel: '하차일',
      dropPointLabel: '하차 지점 (시간/장면)',
      dropPointPlaceholder: '예: 45분 / 중반부',
      resumeAction: '다시 보기',
      startDateLabel: '시청 시작일',
      creatorLabel: '감독',
      publisherLabel: '플랫폼/배급',
      unit: '편',
      itemNoun: '영화',
    };
  }
  if (mediaType === 'drama') {
    return {
      completeAction: '완주 처리',
      completeVerb: '완주',
      completeSave: '완주 저장하기',
      completeDateLabel: '완주일 (종료일)',
      dropAction: '하차 처리',
      dropVerb: '하차',
      dropSave: '하차로 보관하기',
      dropDateLabel: '하차일',
      dropPointLabel: '하차 지점 (시즌/회차)',
      dropPointPlaceholder: '예: 시즌1 4화',
      resumeAction: '다시 보기',
      startDateLabel: '시청 시작일',
      creatorLabel: '연출/크리에이터',
      publisherLabel: '방송/플랫폼',
      unit: '편',
      itemNoun: '드라마',
    };
  }
  return {
    completeAction: '완주 처리',
    completeVerb: '완주',
    completeSave: '완주 저장하기',
    completeDateLabel: '완료일 (종료일)',
    dropAction: '하차 처리',
    dropVerb: '하차',
    dropSave: '하차로 보관하기',
    dropDateLabel: '하차일',
    dropPointLabel: '하차 지점 (회차/구간)',
    dropPointPlaceholder: '예: 2부 / 30분',
    resumeAction: '다시 감상하기',
    startDateLabel: '감상 시작일',
    creatorLabel: '제작/출연',
    publisherLabel: '플랫폼/장소',
    unit: '편',
    itemNoun: '작품',
  };
}

/**
 * 단편소설 모음집 데이터 정규화 — 기존 도서(Firestore 문서·localStorage·백업)에
 * isShortStoryCollection / shortStories 필드가 없어도 undefined/빈 배열 문제 없이 동작하게 한다.
 */
export function normalizeShortStories(raw: unknown): ShortStoryNote[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Partial<ShortStoryNote> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `story_${idx + 1}`,
      title: typeof item.title === 'string' ? item.title : '',
      characters: typeof item.characters === 'string' ? item.characters : '',
      plot: typeof item.plot === 'string' ? item.plot : '',
      memo: typeof item.memo === 'string' ? item.memo : '',
      order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : idx,
    }));
}

export function normalizeEpisodes(raw: unknown): EpisodeNote[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Partial<EpisodeNote> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `ep_${idx + 1}`,
      seasonNumber:
        typeof item.seasonNumber === 'number' && Number.isFinite(item.seasonNumber)
          ? item.seasonNumber
          : undefined,
      episodeNumber:
        typeof item.episodeNumber === 'number' && Number.isFinite(item.episodeNumber)
          ? item.episodeNumber
          : undefined,
      title: typeof item.title === 'string' ? item.title : '',
      airDate: typeof item.airDate === 'string' ? item.airDate : undefined,
      summary: typeof item.summary === 'string' ? item.summary : '',
      thoughts: typeof item.thoughts === 'string' ? item.thoughts : '',
      order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : idx,
    }));
}

export function normalizeSeasons(raw: unknown): TmdbSeasonSummary[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Partial<TmdbSeasonSummary> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      seasonNumber:
        typeof item.seasonNumber === 'number' && Number.isFinite(item.seasonNumber)
          ? item.seasonNumber
          : idx + 1,
      name: typeof item.name === 'string' ? item.name : `시즌 ${idx + 1}`,
      episodeCount:
        typeof item.episodeCount === 'number' && Number.isFinite(item.episodeCount)
          ? item.episodeCount
          : 0,
      airDate: typeof item.airDate === 'string' ? item.airDate : undefined,
    }));
}

export function normalizeBook(raw: ReadingBook): ReadingBook {
  const mediaType = normalizeMediaType(raw.mediaType);
  const status = normalizeStatus((raw as { status?: unknown }).status);
  const aiChatPersona = (raw as { aiChatPersona?: unknown }).aiChatPersona;
  return {
    ...raw,
    mediaType,
    status,
    type: raw.type === 'nonfiction' ? 'nonfiction' : 'literature',
    characters: Array.isArray(raw.characters) ? raw.characters : [],
    events: Array.isArray(raw.events) ? raw.events : [],
    chapters: Array.isArray(raw.chapters) ? raw.chapters : [],
    quotes: Array.isArray(raw.quotes) ? raw.quotes : [],
    fullPlot: typeof raw.fullPlot === 'string' ? raw.fullPlot : '',
    review: typeof raw.review === 'string' ? raw.review : '',
    isShortStoryCollection: Boolean(raw.isShortStoryCollection),
    shortStories: normalizeShortStories(raw.shortStories),
    episodes: normalizeEpisodes(raw.episodes),
    seasons: normalizeSeasons(raw.seasons),
    overview: typeof raw.overview === 'string' ? raw.overview : '',
    releaseDate: typeof raw.releaseDate === 'string' ? raw.releaseDate : '',
    // 대화 내역 필드가 없는 기존(레거시) 작품도 오류 없이 빈 배열로 정규화된다.
    aiChatHistory: normalizeAiChatHistory((raw as { aiChatHistory?: unknown }).aiChatHistory),
    aiChatPersona:
      aiChatPersona === 'warm_partner' || aiChatPersona === 'sharp_questioner'
        ? (aiChatPersona as AiPersona)
        : undefined,
    aiChatSpoilerFree:
      typeof (raw as { aiChatSpoilerFree?: unknown }).aiChatSpoilerFree === 'boolean'
        ? Boolean(raw.aiChatSpoilerFree)
        : undefined,
    aiChatUpdatedAt:
      typeof (raw as { aiChatUpdatedAt?: unknown }).aiChatUpdatedAt === 'number' &&
      Number.isFinite(raw.aiChatUpdatedAt)
        ? (raw.aiChatUpdatedAt as number)
        : undefined,
  };
}

/** 작품별 AI 토론 대화 내역 보관 상한 */
export const AI_CHAT_HISTORY_LIMIT = 100;
/** Firestore 문서 1MB 한도와 동기화 부담을 피하기 위한 전체 글자 수 상한(대략 360KB UTF-8 이하) */
export const AI_CHAT_HISTORY_MAX_CHARS = 120000;

/**
 * AI 토론 대화 내역을 안전하게 정리한다.
 * - 잘못된 항목은 버리고 role/text/timestamp 형태를 보정
 * - 최근 AI_CHAT_HISTORY_LIMIT개 메시지만 유지
 * - 전체 글자 수가 상한을 넘으면 오래된 메시지부터 덜어낸다
 */
export function capAiChatHistory(messages: AiChatMessage[]): AiChatMessage[] {
  const list = (Array.isArray(messages) ? messages : []).slice(-AI_CHAT_HISTORY_LIMIT);
  let totalChars = list.reduce((sum, m) => sum + (m.text?.length || 0), 0);
  let start = 0;
  while (totalChars > AI_CHAT_HISTORY_MAX_CHARS && start < list.length - 1) {
    totalChars -= list[start].text?.length || 0;
    start += 1;
  }
  return start > 0 ? list.slice(start) : list;
}

export function normalizeAiChatHistory(raw: unknown): AiChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: AiChatMessage[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Partial<AiChatMessage>;
    if (rec.role !== 'user' && rec.role !== 'model') return;
    const text = typeof rec.text === 'string' ? rec.text : '';
    if (!text.trim()) return;
    cleaned.push({
      id: typeof rec.id === 'string' && rec.id ? rec.id : `msg_legacy_${idx + 1}`,
      role: rec.role,
      text,
      timestamp:
        typeof rec.timestamp === 'number' && Number.isFinite(rec.timestamp) ? rec.timestamp : 0,
    });
  });
  return capAiChatHistory(cleaned);
}

/** 문학 템플릿 중 '단편소설 모음집' 옵션이 켜진 도서인지 */
export function isShortStoryBook(book: ReadingBook): boolean {
  return (
    getMediaType(book) === 'book' &&
    book.type === 'literature' &&
    Boolean(book.isShortStoryCollection)
  );
}

/** 단편을 order 순서대로 정렬해 반환 (원본 배열은 건드리지 않음) */
export function getSortedShortStories(book: ReadingBook): ShortStoryNote[] {
  const list = Array.isArray(book.shortStories) ? book.shortStories : [];
  return list
    .map((story, idx) => ({ story, idx }))
    .sort((a, b) => {
      const ao = Number.isFinite(a.story.order) ? a.story.order : a.idx;
      const bo = Number.isFinite(b.story.order) ? b.story.order : b.idx;
      if (ao !== bo) return ao - bo;
      return a.idx - b.idx;
    })
    .map(({ story }) => story);
}

export function getSortedEpisodes(book: ReadingBook): EpisodeNote[] {
  const list = Array.isArray(book.episodes) ? book.episodes : [];
  return list
    .map((ep, idx) => ({ ep, idx }))
    .sort((a, b) => {
      const ao = Number.isFinite(a.ep.order) ? a.ep.order : a.idx;
      const bo = Number.isFinite(b.ep.order) ? b.ep.order : b.idx;
      if (ao !== bo) return ao - bo;
      return a.idx - b.idx;
    })
    .map(({ ep }) => ep);
}

/** 검색어와 맞는 단편 한 편을 찾아 검색 결과 힌트로 보여 준다 */
export function findShortStoryMatch(book: ReadingBook, rawQuery: string): ShortStoryNote | null {
  if (!isShortStoryBook(book)) return null;
  const tokens = rawQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;
  const stories = getSortedShortStories(book);
  const storyText = (s: ShortStoryNote) =>
    [s.title, s.characters, s.plot, s.memo || ''].join('\n').toLowerCase();
  const allMatch = stories.find((s) => {
    const text = storyText(s);
    return tokens.every((t) => text.includes(t));
  });
  if (allMatch) return allMatch;
  const anyMatch = stories.find((s) => {
    const text = storyText(s);
    return tokens.some((t) => text.includes(t));
  });
  return anyMatch || null;
}

export function todayDateKey(): string {
  const d = new Date();
  return formatDateKey(d);
}

export function formatDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateKey(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function diffDaysInclusive(startStr?: string | null, endStr?: string | null): number {
  const s = parseDateKey(startStr);
  const e = parseDateKey(endStr || todayDateKey());
  if (!s || !e) return 1;
  const ms = e.getTime() - s.getTime();
  const days = Math.floor(ms / 86400000) + 1;
  return Math.max(1, days);
}

export function formatKoreanDate(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  return `${match[1]}.${match[2]}.${match[3]}`;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getBookActivityEndDate(book: ReadingBook): string {
  if (book.status === 'completed' && book.endDate) return book.endDate;
  if (book.status === 'dropped' && book.droppedDate) return book.droppedDate;
  return book.startDate;
}

export function buildOneClickReviewText(book: ReadingBook, bookAiLogs: ReadingAiLog[]): string {
  const parts: string[] = [];
  const mediaType = getMediaType(book);
  const icon =
    mediaType === 'movie'
      ? '🎬'
      : mediaType === 'drama'
        ? '📺'
        : mediaType === 'other'
          ? '🎞️'
          : '📚';
  const creatorFallback = mediaType === 'book' ? '저자 미상' : '';
  const creatorStr = book.author || creatorFallback;

  parts.push(`${icon} 《${book.title}》${creatorStr ? ` — ${creatorStr}` : ''}`);

  const metaBits: string[] = [getMediaLabel(mediaType)];
  if (book.genre) metaBits.push(book.genre);
  if (book.status === 'completed') {
    const days = diffDaysInclusive(book.startDate, book.endDate);
    const label = getStatusLabel('completed', mediaType);
    metaBits.push(`${label} (${formatKoreanDate(book.startDate)} ~ ${formatKoreanDate(book.endDate)}, ${days}일)`);
  } else if (book.status === 'dropped') {
    const label = getStatusLabel('dropped', mediaType);
    metaBits.push(
      `${label} (${formatKoreanDate(book.droppedDate)}${book.droppedPoint ? ` · ${book.droppedPoint}` : ''})`
    );
  } else {
    const label = getStatusLabel('in_progress', mediaType);
    metaBits.push(`${label} (${formatKoreanDate(book.startDate)} ~ D+${diffDaysInclusive(book.startDate)})`);
  }
  if (book.rating != null) {
    metaBits.push(`★ ${book.rating.toFixed(1)} / 5.0`);
  }
  parts.push(metaBits.join(' | '));

  if (book.status === 'dropped' && book.droppedReason.trim()) {
    parts.push(`\n[${getStatusLabel('dropped', mediaType)} 메모]\n${book.droppedReason.trim()}`);
  }

  if (mediaType === 'book') {
    if (book.type === 'literature') {
      if (isShortStoryBook(book)) {
        const stories = getSortedShortStories(book);
        if (stories.length > 0) {
          parts.push(
            `\n[수록 단편 ${stories.length}편]\n` +
              stories
                .map((s, idx) => {
                  const lines = [`${idx + 1}. 「${s.title.trim() || '제목 없는 단편'}」`];
                  if (s.characters.trim()) {
                    lines.push(
                      `   등장인물: ${s.characters
                        .trim()
                        .split('\n')
                        .map((l) => l.trim())
                        .filter(Boolean)
                        .join(' / ')}`
                    );
                  }
                  if (s.plot.trim()) lines.push(`   줄거리: ${s.plot.trim()}`);
                  if (s.memo.trim()) lines.push(`   메모: ${s.memo.trim()}`);
                  return lines.join('\n');
                })
                .join('\n')
          );
        }
        if (book.fullPlot.trim()) {
          parts.push(`\n[작품 전체 메모]\n${book.fullPlot.trim()}`);
        }
      } else if (book.fullPlot.trim()) {
        parts.push(`\n[전체 줄거리]\n${book.fullPlot.trim()}`);
      }
      if (book.review.trim()) {
        parts.push(`\n[나의 감상]\n${book.review.trim()}`);
      }
    } else {
      const filledChapters = book.chapters
        .slice()
        .sort((a, b) => a.order - b.order)
        .filter((c) => c.summary.trim() || c.thoughts.trim());
      if (filledChapters.length > 0) {
        parts.push(
          `\n[챕터별 요약]\n` +
            filledChapters
              .map((c) => {
                const lines = [`• ${c.title}`];
                if (c.summary.trim()) lines.push(`  요약: ${c.summary.trim()}`);
                if (c.thoughts.trim()) lines.push(`  단상: ${c.thoughts.trim()}`);
                return lines.join('\n');
              })
              .join('\n')
        );
      }
      if (book.review.trim()) {
        parts.push(`\n[최종 전체 요약 & 감상]\n${book.review.trim()}`);
      }
    }
  } else {
    // Movie / Drama / Other
    if (mediaType === 'movie' && book.events.length > 0) {
      parts.push(
        `\n[사건별 · 장면별 메모]\n` +
          book.events
            .map((ev, i) => `• [${ev.location || `#${i + 1}`}] ${ev.summary}`)
            .join('\n')
      );
    }
    if (mediaType === 'drama' || mediaType === 'other') {
      const filledEps = getSortedEpisodes(book).filter(
        (ep) => ep.summary.trim() || (ep.thoughts || '').trim()
      );
      if (filledEps.length > 0) {
        parts.push(
          `\n[${mediaType === 'drama' ? '회차별 메모' : '회차/주제별 메모'}]\n` +
            filledEps
              .map((ep) => {
                const prefix =
                  ep.seasonNumber && ep.episodeNumber
                    ? `S${ep.seasonNumber}E${ep.episodeNumber} `
                    : ep.episodeNumber
                      ? `${ep.episodeNumber}화 `
                      : '';
                const lines = [`• ${prefix}${ep.title}`];
                if (ep.summary.trim()) lines.push(`  내용: ${ep.summary.trim()}`);
                if (ep.thoughts?.trim()) lines.push(`  메모: ${ep.thoughts.trim()}`);
                return lines.join('\n');
              })
              .join('\n')
        );
      }
    }
    if (book.fullPlot.trim()) {
      parts.push(`\n[줄거리 · 전체 정리]\n${book.fullPlot.trim()}`);
    }
    if (book.review.trim()) {
      parts.push(`\n[최종 감상]\n${book.review.trim()}`);
    }
  }

  if (book.quotes.length > 0) {
    const qLabel = mediaType === 'book' ? '인상 깊은 문장' : '인상 깊은 대사 · 문장';
    parts.push(
      `\n[${qLabel}]\n` +
        book.quotes
          .map(
            (q) =>
              `“${q.text}”${q.page ? ` (${mediaType === 'book' ? `p.${q.page}` : q.page})` : ''}`
          )
          .join('\n')
    );
  }

  if (bookAiLogs.length > 0) {
    parts.push(
      `\n[AI 토론 인사이트]\n` +
        bookAiLogs
          .slice()
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((log) => `▸ ${log.summaryTitle}\n${log.summaryBody}`)
          .join('\n\n')
    );
  }

  return parts.join('\n').trim();
}

export function matchesFullTextSearch(
  book: ReadingBook,
  bookAiLogs: ReadingAiLog[],
  rawQuery: string
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const tokens = q.split(/\s+/).filter(Boolean);
  const haystackParts: string[] = [
    getMediaLabel(getMediaType(book)),
    book.title,
    book.author,
    book.publisher,
    book.genre,
    book.overview || '',
    book.releaseDate || '',
    book.fullPlot,
    book.review,
    book.droppedPoint,
    book.droppedReason,
    ...book.characters.flatMap((c) => [c.name, c.role, c.actorName || '']),
    ...book.events.flatMap((e) => [e.location, e.summary]),
    ...(book.shortStories || []).flatMap((s) => [s.title, s.characters, s.plot, s.memo || '']),
    ...book.chapters.flatMap((ch) => [ch.title, ch.summary, ch.thoughts]),
    ...(book.episodes || []).flatMap((ep) => [ep.title, ep.summary, ep.thoughts || '']),
    ...book.quotes.flatMap((qt) => [qt.text, qt.page, qt.memo || '']),
    ...bookAiLogs.flatMap((log) => [
      log.summaryTitle,
      log.summaryBody,
      ...log.messages.map((m) => m.text),
    ]),
  ];

  const haystack = haystackParts.join('\n').toLowerCase();
  return tokens.every((t) => haystack.includes(t));
}

export async function fileToCompressedBase64(
  file: File,
  maxDimension = 1600,
  quality = 0.84
): Promise<{ base64: string; mimeType: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지를 읽을 수 없습니다.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('이미지 디코딩에 실패했습니다.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('캔버스를 초기화할 수 없습니다.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ base64, mimeType: 'image/jpeg', dataUrl });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

