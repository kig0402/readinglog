import { BookSearchItem, BookType } from '../types/reading';

const YES24_BASE = 'https://apis.yes24.com/v1';
const GOOGLE_BOOKS_BASE = 'https://www.googleapis.com/books/v1/volumes';

interface Yes24Item {
  itemId?: number;
  title?: string;
  subTitle?: string;
  author?: string;
  goodsType?: string;
  goodsSortNm?: string;
  publisher?: string;
  isbn10?: string;
  isbn13?: string;
  publishDate?: string;
  pages?: number | null;
  cover?: string;
  link?: string;
  contentDetail?: {
    bookIntroduction?: string | null;
    bookSummary?: string | null;
    tableOfContents?: string | null;
  } | null;
}

interface Yes24ListResponse {
  success?: boolean;
  message?: string;
  errorCode?: string | null;
  data?: {
    items?: Yes24Item[];
    totalCount?: number;
  } | null;
}

interface Yes24ContentResponse {
  success?: boolean;
  message?: string;
  errorCode?: string | null;
  data?: {
    data?: {
      itemId?: number;
      contents?: string;
    };
  } | null;
}

interface GoogleBookVolume {
  id?: string;
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    authors?: string[];
    publisher?: string;
    publishedDate?: string;
    description?: string;
    pageCount?: number;
    categories?: string[];
    infoLink?: string;
    imageLinks?: {
      thumbnail?: string;
      smallThumbnail?: string;
    };
    industryIdentifiers?: Array<{
      type?: string;
      identifier?: string;
    }>;
  };
}

interface GoogleBooksResponse {
  totalItems?: number;
  items?: GoogleBookVolume[];
  error?: { message?: string };
}

function cleanText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function inferGenreAndType(categoryName?: string): {
  genre: string;
  suggestedType: BookType;
} {
  const cat = (categoryName || '').toLowerCase();
  const hasLatinToken = (token: string) =>
    new RegExp(`(^|[^a-z])${token}([^a-z]|$)`).test(cat);

  // 1) 한국 소설·문학을 가장 먼저 판별한다.
  //    예전에는 fiction/literature/novel 보다 뒤에 있어서 "국내도서>소설/시/희곡>한국소설",
  //    "한국문학" 같은 카테고리가 일반 소설 폴백(세계문학)으로 빠졌다.
  const isKoreanLiterature =
    cat.includes('한국소설') ||
    cat.includes('한국문학') ||
    cat.includes('한국 문학') ||
    cat.includes('한국 현대소설') ||
    cat.includes('한국 장편소설') ||
    cat.includes('국내소설') ||
    // "한국소설/시", "한국 소설"처럼 띄어쓰기·구분자가 달라도 잡는다
    (cat.includes('한국') && (cat.includes('소설') || cat.includes('문학') || cat.includes('희곡'))) ||
    cat.includes('korean fiction') ||
    cat.includes('korean literature') ||
    cat.includes('korean novel') ||
    cat.includes('korean novels');
  if (isKoreanLiterature) {
    return { genre: '한국소설', suggestedType: 'literature' };
  }

  // 2) 명시적으로 외국 문학인 카테고리만 세계문학으로 분류한다.
  const isWorldLiterature =
    cat.includes('세계문학') ||
    cat.includes('고전문학') ||
    cat.includes('외국소설') ||
    cat.includes('외국문학') ||
    cat.includes('영미소설') ||
    cat.includes('영국소설') ||
    cat.includes('미국소설') ||
    cat.includes('프랑스소설') ||
    cat.includes('독일소설') ||
    cat.includes('러시아소설') ||
    cat.includes('일본소설') ||
    cat.includes('중국소설') ||
    cat.includes('스페인소설') ||
    cat.includes('이탈리아소설') ||
    cat.includes('북유럽소설') ||
    cat.includes('라틴아메리카소설') ||
    cat.includes('번역소설') ||
    cat.includes('world literature') ||
    cat.includes('foreign fiction') ||
    cat.includes('foreign literature') ||
    cat.includes('translated fiction') ||
    /(american|british|english|french|german|russian|japanese|chinese|spanish|italian|nordic|latin american)\s+(fiction|literature|novels?)/.test(cat);
  if (isWorldLiterature) {
    return { genre: '세계문학', suggestedType: 'literature' };
  }

  // 3) 추리·SF·판타지 같은 장르소설
  if (
    cat.includes('추리') ||
    cat.includes('미스터리') ||
    cat.includes('스릴러') ||
    cat.includes('판타지') ||
    hasLatinToken('sf') ||
    cat.includes('장르소설') ||
    cat.includes('mystery') ||
    cat.includes('fantasy') ||
    cat.includes('thriller')
  ) {
    return { genre: '장르소설', suggestedType: 'literature' };
  }

  // 4) 구분 표기가 없는 일반 소설·희곡·fiction/literature/novel
  //    "Fiction"·"Literature"·"Novel"·"소설"·"희곡"만으로는 한국소설인지 세계문학인지
  //    확정할 수 없다(Google Books는 한국에서 출간된 외국소설에도 "Fiction"만 돌려준다).
  //    따라서 한국소설로도 세계문학으로도 몰아넣지 않고 장르 미지정('')으로 둔다.
  if (
    cat.includes('소설') ||
    cat.includes('희곡') ||
    hasLatinToken('fiction') ||
    hasLatinToken('literature') ||
    hasLatinToken('novel') ||
    hasLatinToken('novels')
  ) {
    return { genre: '', suggestedType: 'literature' };
  }
  if (cat.includes('시/') || cat.includes('에세이') || cat.includes('poetry') || cat.includes('essay')) {
    return { genre: '시/에세이', suggestedType: 'literature' };
  }
  if (cat.includes('철학') || cat.includes('philosophy')) {
    return { genre: '철학', suggestedType: 'nonfiction' };
  }
  if (cat.includes('역사') || cat.includes('history')) {
    return { genre: '역사', suggestedType: 'nonfiction' };
  }
  if (cat.includes('인문') || cat.includes('심리') || cat.includes('psychology')) {
    return { genre: '인문', suggestedType: 'nonfiction' };
  }
  if (cat.includes('사회') || cat.includes('정치') || cat.includes('social') || cat.includes('political')) {
    return { genre: '사회/정치', suggestedType: 'nonfiction' };
  }
  if (
    cat.includes('과학') ||
    cat.includes('수학') ||
    cat.includes('컴퓨터') ||
    cat.includes('it') ||
    cat.includes('science') ||
    cat.includes('computers') ||
    cat.includes('technology')
  ) {
    return { genre: '과학', suggestedType: 'nonfiction' };
  }
  if (cat.includes('경제') || cat.includes('경영') || cat.includes('재테크') || cat.includes('business') || cat.includes('economics')) {
    return { genre: '경제/경영', suggestedType: 'nonfiction' };
  }
  if (cat.includes('자기계발') || cat.includes('self-help')) {
    return { genre: '자기계발', suggestedType: 'nonfiction' };
  }
  if (cat.includes('예술') || cat.includes('대중문화') || cat.includes('종교') || cat.includes('art') || cat.includes('religion')) {
    return { genre: '예술/교양', suggestedType: 'nonfiction' };
  }
  return { genre: '실용/기타', suggestedType: 'nonfiction' };
}

function nativeHttpGetWithHeaders(url: string, headers: Record<string, string>): Promise<string> {
  return new Promise((resolve, reject) => {
    const bridge = window.ReadingLogNative;
    if (!bridge || typeof bridge.httpGetWithHeaders !== 'function') {
      reject(new Error('NATIVE_HEADERS_UNAVAILABLE'));
      return;
    }

    if (!window.__readingLogNativeCb) {
      window.__readingLogNativeCb = {};
    }

    const cbId = `book_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const timer = window.setTimeout(() => {
      if (window.__readingLogNativeCb) {
        delete window.__readingLogNativeCb[cbId];
      }
      reject(new Error('도서 API 응답 시간이 초과되었습니다.'));
    }, 15000);

    window.__readingLogNativeCb[cbId] = (ok: boolean, body: string) => {
      window.clearTimeout(timer);
      if (window.__readingLogNativeCb) {
        delete window.__readingLogNativeCb[cbId];
      }
      if (ok) {
        resolve(body);
      } else {
        reject(new Error(body || '도서 API 요청에 실패했습니다.'));
      }
    };

    try {
      bridge.httpGetWithHeaders(url, JSON.stringify(headers), cbId);
    } catch (err) {
      window.clearTimeout(timer);
      if (window.__readingLogNativeCb) {
        delete window.__readingLogNativeCb[cbId];
      }
      reject(err);
    }
  });
}

async function requestYes24Json<T>(
  url: string,
  apiKey: string,
  proxyUrl?: string
): Promise<T> {
  const headers = { 'X-Api-Key': apiKey.trim(), Accept: 'application/json' };

  // 1) Android APK Native Bridge (CORS-free, key stays on device)
  if (
    window.ReadingLogNative &&
    typeof window.ReadingLogNative.httpGetWithHeaders === 'function'
  ) {
    const raw = await nativeHttpGetWithHeaders(url, headers);
    return JSON.parse(raw) as T;
  }

  // 2) Optional user-configured proxy URL for web browsers
  const cleanProxy = (proxyUrl || '').trim();
  const targetUrl = cleanProxy
    ? cleanProxy.includes('{url}')
      ? cleanProxy.replace('{url}', encodeURIComponent(url))
      : `${cleanProxy}${encodeURIComponent(url)}`
    : url;

  try {
    const res = await fetch(targetUrl, { headers });
    const text = await res.text();
    let parsed: T;
    try {
      parsed = JSON.parse(text) as T;
    } catch {
      throw new Error(`예스24 응답을 해석할 수 없습니다 (HTTP ${res.status})`);
    }
    if (!res.ok) {
      const msg = (parsed as { message?: string })?.message || `HTTP ${res.status}`;
      throw new Error(`예스24 API 오류: ${msg}`);
    }
    return parsed;
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        '웹 브라우저에서 예스24 API 호출이 CORS로 제한되었습니다. Android 앱에서 이용하거나 Google Books 검색을 사용해 주세요.'
      );
    }
    throw err;
  }
}

function mapYes24Item(raw: Yes24Item): BookSearchItem {
  const catText = [raw.goodsSortNm, raw.goodsType].filter(Boolean).join(' - ');
  const { genre, suggestedType } = inferGenreAndType(catText);
  const fullTitle = raw.subTitle
    ? `${cleanText(raw.title)} : ${cleanText(raw.subTitle)}`
    : cleanText(raw.title);

  return {
    source: 'yes24',
    title: fullTitle,
    author: cleanText(raw.author),
    publisher: cleanText(raw.publisher),
    pubDate: raw.publishDate || '',
    description: cleanText(
      raw.contentDetail?.bookIntroduction || raw.contentDetail?.bookSummary || ''
    ),
    isbn: raw.isbn10 || '',
    isbn13: raw.isbn13 || '',
    itemId: raw.itemId ? String(raw.itemId) : '',
    cover: (raw.cover || '').replace(/^http:\/\//i, 'https://'),
    categoryName: catText,
    genre,
    suggestedType,
    totalPages: raw.pages && Number(raw.pages) > 0 ? Number(raw.pages) : null,
    rawToc: cleanText(raw.contentDetail?.tableOfContents),
    productUrl: raw.link || undefined,
  };
}

export async function searchYes24Books(
  apiKey: string,
  query: string,
  category: 'ALL' | 'BOOK' | 'FOREIGN' | 'EBOOK' = 'BOOK',
  proxyUrl?: string
): Promise<BookSearchItem[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('설정에서 예스24 API Key를 입력하거나 아래 Google Books 검색을 이용해 주세요.');
  }
  const q = query.trim();
  if (!q) return [];

  // Direct ISBN13 lookup when user enters a 13-digit ISBN
  const digits = q.replace(/[-\s]/g, '');
  if (/^97[89]\d{10}$/.test(digits)) {
    const detailUrl = `${YES24_BASE}/goods/itemDetail?searchType=ISBN13&query=${encodeURIComponent(
      digits
    )}&detail=Y`;
    const data = await requestYes24Json<Yes24ListResponse>(detailUrl, key, proxyUrl);
    if (data.success === false) {
      if (data.errorCode === 'GOODS_002' || data.errorCode === 'GOODS_001') return [];
      throw new Error(data.message || '예스24 ISBN 조회에 실패했습니다.');
    }
    return (data.data?.items || []).map(mapYes24Item);
  }

  const params = new URLSearchParams({
    query: q,
    category,
    page: '1',
    pageSize: '20',
    detail: 'Y',
  });
  const url = `${YES24_BASE}/goods/itemList?${params.toString()}`;
  const data = await requestYes24Json<Yes24ListResponse>(url, key, proxyUrl);

  if (data.success === false) {
    if (data.errorCode === 'SEARCH_001') return [];
    throw new Error(data.message || '예스24 검색에 실패했습니다.');
  }

  return (data.data?.items || []).map(mapYes24Item);
}

export async function enrichYes24BookDetail(
  apiKey: string,
  item: BookSearchItem,
  proxyUrl?: string
): Promise<BookSearchItem> {
  const key = apiKey.trim();
  if (!key || item.source !== 'yes24') return item;

  const searchType = item.isbn13 ? 'ISBN13' : 'ItemId';
  const queryVal = item.isbn13 || item.itemId;
  if (!queryVal) return item;

  let merged = { ...item };

  // Fetch full detail if pages or TOC is missing
  if (!merged.totalPages || !merged.rawToc) {
    try {
      const detailUrl = `${YES24_BASE}/goods/itemDetail?searchType=${searchType}&query=${encodeURIComponent(
        queryVal
      )}&detail=Y`;
      const detailRes = await requestYes24Json<Yes24ListResponse>(detailUrl, key, proxyUrl);
      const first = detailRes.data?.items?.[0];
      if (first) {
        const mapped = mapYes24Item(first);
        merged = {
          ...merged,
          ...mapped,
          cover: mapped.cover || merged.cover,
          totalPages: mapped.totalPages ?? merged.totalPages,
          rawToc: mapped.rawToc || merged.rawToc,
        };
      }
    } catch {
      // Non-fatal
    }
  }

  // Fetch dedicated TOC endpoint (/v1/goods/content) if still empty
  if (!merged.rawToc) {
    try {
      const contentUrl = `${YES24_BASE}/goods/content?searchType=${searchType}&query=${encodeURIComponent(
        queryVal
      )}`;
      const contentRes = await requestYes24Json<Yes24ContentResponse>(contentUrl, key, proxyUrl);
      const toc = cleanText(contentRes.data?.data?.contents);
      if (toc) {
        merged.rawToc = toc;
      }
    } catch {
      // Non-fatal: book may not have TOC registered on YES24
    }
  }

  return merged;
}

export async function testYes24ApiKey(apiKey: string, proxyUrl?: string): Promise<boolean> {
  const results = await searchYes24Books(apiKey, '어린 왕자', 'BOOK', proxyUrl);
  return Array.isArray(results);
}

// --- Provider 2: Google Books API (Zero API Key required, full CORS support) ---
function mapGoogleBookVolume(vol: GoogleBookVolume): BookSearchItem {
  const info = vol.volumeInfo || {};
  const ids = info.industryIdentifiers || [];
  const isbn13 = ids.find((i) => i.type === 'ISBN_13')?.identifier || '';
  const isbn10 = ids.find((i) => i.type === 'ISBN_10')?.identifier || '';
  const catText = (info.categories || []).join(' / ');
  const { genre, suggestedType } = inferGenreAndType(catText);

  const rawThumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || '';
  const cleanCover = rawThumb
    .replace(/^http:\/\//i, 'https://')
    .replace(/&edge=curl/gi, '');

  const fullTitle = info.subtitle
    ? `${info.title || ''} : ${info.subtitle}`
    : info.title || '제목 없음';

  return {
    source: 'google',
    title: fullTitle.trim(),
    author: (info.authors || []).join(', '),
    publisher: info.publisher || '',
    pubDate: info.publishedDate || '',
    description: cleanText(info.description),
    isbn: isbn10,
    isbn13,
    itemId: vol.id || '',
    cover: cleanCover,
    categoryName: catText,
    genre,
    suggestedType,
    totalPages: info.pageCount && info.pageCount > 0 ? info.pageCount : null,
    rawToc: '',
    productUrl: info.infoLink || undefined,
  };
}

export async function searchGoogleBooks(
  query: string,
  queryType: 'Keyword' | 'Title' | 'Author' | 'ISBN' = 'Keyword'
): Promise<BookSearchItem[]> {
  const q = query.trim();
  if (!q) return [];

  const digits = q.replace(/[-\s]/g, '');
  let formattedQuery = q;
  if (queryType === 'ISBN' || /^(97[89]\d{10}|\d{9}[\dXx])$/.test(digits)) {
    formattedQuery = `isbn:${digits}`;
  } else if (queryType === 'Title') {
    formattedQuery = `intitle:${q}`;
  } else if (queryType === 'Author') {
    formattedQuery = `inauthor:${q}`;
  }

  const params = new URLSearchParams({
    q: formattedQuery,
    maxResults: '20',
    printType: 'books',
  });
  const url = `${GOOGLE_BOOKS_BASE}?${params.toString()}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Google Books 검색 오류 (HTTP ${res.status})`);
  }
  const data = (await res.json()) as GoogleBooksResponse;
  if (data.error?.message) {
    throw new Error(data.error.message);
  }

  return (data.items || []).map(mapGoogleBookVolume);
}
