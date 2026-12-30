import { ReadingAiLog, ReadingBook, ShortStoryNote } from '../types/reading';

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

export function normalizeBook(raw: ReadingBook): ReadingBook {
  return {
    ...raw,
    characters: Array.isArray(raw.characters) ? raw.characters : [],
    events: Array.isArray(raw.events) ? raw.events : [],
    chapters: Array.isArray(raw.chapters) ? raw.chapters : [],
    quotes: Array.isArray(raw.quotes) ? raw.quotes : [],
    fullPlot: typeof raw.fullPlot === 'string' ? raw.fullPlot : '',
    review: typeof raw.review === 'string' ? raw.review : '',
    isShortStoryCollection: Boolean(raw.isShortStoryCollection),
    shortStories: normalizeShortStories(raw.shortStories),
  };
}

/** 문학 템플릿 중 '단편소설 모음집' 옵션이 켜진 책인지 */
export function isShortStoryBook(book: ReadingBook): boolean {
  return book.type === 'literature' && Boolean(book.isShortStoryCollection);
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

  parts.push(`📚 《${book.title}》 — ${book.author || '저자 미상'}`);

  const metaBits: string[] = [];
  if (book.genre) metaBits.push(book.genre);
  if (book.status === 'completed') {
    const days = diffDaysInclusive(book.startDate, book.endDate);
    metaBits.push(`완독 (${formatKoreanDate(book.startDate)} ~ ${formatKoreanDate(book.endDate)}, ${days}일)`);
  } else if (book.status === 'dropped') {
    metaBits.push(
      `중도포기 (${formatKoreanDate(book.droppedDate)}${book.droppedPoint ? ` · ${book.droppedPoint}` : ''})`
    );
  } else {
    metaBits.push(`독서중 (${formatKoreanDate(book.startDate)} ~ D+${diffDaysInclusive(book.startDate)})`);
  }
  if (book.rating != null) {
    metaBits.push(`★ ${book.rating.toFixed(1)} / 5.0`);
  }
  parts.push(metaBits.join(' | '));

  if (book.status === 'dropped' && book.droppedReason.trim()) {
    parts.push(`\n[중도포기 메모]\n${book.droppedReason.trim()}`);
  }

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
                  lines.push(`   등장인물: ${s.characters.trim().split('\n').map((l) => l.trim()).filter(Boolean).join(' / ')}`);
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

  if (book.quotes.length > 0) {
    parts.push(
      `\n[인상 깊은 문장]\n` +
        book.quotes
          .map((q) => `“${q.text}”${q.page ? ` (p.${q.page})` : ''}`)
          .join('\n')
    );
  }

  if (bookAiLogs.length > 0) {
    parts.push(
      `\n[AI 독서 토론 인사이트]\n` +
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
    book.title,
    book.author,
    book.publisher,
    book.genre,
    book.fullPlot,
    book.review,
    book.droppedPoint,
    book.droppedReason,
    ...book.characters.flatMap((c) => [c.name, c.role]),
    ...book.events.flatMap((e) => [e.location, e.summary]),
    ...(book.shortStories || []).flatMap((s) => [s.title, s.characters, s.plot, s.memo || '']),
    ...book.chapters.flatMap((ch) => [ch.title, ch.summary, ch.thoughts]),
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
): Promise<{ base64: string; mimeType: string }> {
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
        resolve({ base64, mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
