import { ReadingAiLog, ReadingBook } from '../types/reading';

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
    if (book.fullPlot.trim()) {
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
