import { ReadingBook } from '../types/reading';

/** 왓챠피디아 웹(한국어) 홈 */
export const WATCHA_HOME_URL = 'https://pedia.watcha.com/ko';
/** 왓챠피디아 검색 결과 주소 — 제목만으로 작품을 자동 검색한다 */
export const WATCHA_SEARCH_URL = 'https://pedia.watcha.com/ko/search';
/** 왓챠피디아 브랜드 컬러 (활성 탭 아이콘·라벨, 왓챠피디아 칩) */
export const WATCHA_BRAND_COLOR = '#FF0558';

/** 왓챠피디아(또는 왓챠) 도메인만 허용 — 저장된 주소가 외부 주소여도 따라가지 않는다. */
export function isWatchaPediaUrl(raw: string | null | undefined): boolean {
  const value = (raw || '').trim();
  if (!value) return false;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    return host === 'pedia.watcha.com' || host === 'watcha.com' || host.endsWith('.watcha.com');
  } catch {
    return false;
  }
}

/** iframe·네이티브 오버레이에 넣을 수 있는 왓챠피디아 URL (허용 밖이면 홈으로) */
export function resolveWatchaWebUrl(raw?: string | null): string {
  const value = (raw || '').trim();
  if (!isWatchaPediaUrl(value)) return WATCHA_HOME_URL;
  return value.replace(/^http:\/\//i, 'https://');
}

/**
 * 작품 상세의 '왓챠피디아' 칩이 열 주소.
 * 1순위: 왓챠피디아 평점 가져오기로 저장된 정확한 작품 주소(`watchaUrl` = `/ko/contents/{watchaId}`)
 * 2순위: 제목 자동 검색(`/ko/search?query={제목}`)
 * 주소도 제목도 없으면 null — 칩을 그리지 않는다.
 */
export function resolveWatchaTargetUrl(
  book: Pick<ReadingBook, 'title' | 'watchaUrl'>
): string | null {
  if (isWatchaPediaUrl(book.watchaUrl)) {
    return resolveWatchaWebUrl(book.watchaUrl);
  }
  const title = (book.title || '').trim();
  if (!title) return null;
  return `${WATCHA_SEARCH_URL}?query=${encodeURIComponent(title)}`;
}
