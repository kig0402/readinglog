import { QuoteNote, ReadingBook } from '../types/reading';

/** 하루사유(https://kig0402.github.io/harusayu/) 초안 수신 규격 */
export const HARUSAYU_BASE_URL = 'https://kig0402.github.io/harusayu/';
export const HARUSAYU_SOURCE = '미디어로그';
export const HARUSAYU_DRAFT_MAX_LENGTH = 2000;

/** UTF-16 코드 단위 기준으로 자르되 서로게이트 쌍(이모지 등) 중간에서 잘리지 않게 보정 */
function capDraftLength(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  let cut = text.slice(0, maxLength);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut;
}

/**
 * 하루사유 '오늘의 한 줄' 임시 초안으로 문장을 넘기는 URL을 만든다.
 * 하루사유 v1.8.1 규격: ?draft=<encodeURIComponent(문장)>&source=<encodeURIComponent('독서로그')>
 * - draft는 최대 2,000자, 앞뒤 공백 제거, 공백만 있으면 빈 문자열 반환
 */
export function buildHarusayuDraftUrl(text: string): string {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';
  const capped = capDraftLength(normalized, HARUSAYU_DRAFT_MAX_LENGTH).trim();
  if (!capped) return '';
  return `${HARUSAYU_BASE_URL}?draft=${encodeURIComponent(capped)}&source=${encodeURIComponent(
    HARUSAYU_SOURCE
  )}`;
}

/** 밑줄/인용문 → 하루사유 초안 텍스트 */
export function buildQuoteDraftText(
  book: Pick<ReadingBook, 'title' | 'author'>,
  quote: Pick<QuoteNote, 'text' | 'page' | 'memo'>
): string {
  const quoteText = quote.text.trim();
  const title = book.title.trim();
  const author = book.author?.trim();
  const page = quote.page?.trim();
  const note = quote.memo?.trim();
  return `“${quoteText}” — 《${title}》${author ? ` (${author})` : ''}${
    page ? ` p.${page}` : ''
  }${note ? `\n${note}` : ''}`;
}

/** AI 토론 메시지 → 하루사유 초안 텍스트 */
export function buildAiMessageDraftText(bookTitle: string, messageContent: string): string {
  return `《${bookTitle.trim()}》 대화 메모\n${messageContent.trim()}`;
}
