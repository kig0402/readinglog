import { AladinBookItem, BookType } from '../types/reading';

const ALADIN_SEARCH_BASE = 'https://www.aladin.co.kr/ttb/api/ItemSearch.aspx';
const ALADIN_LOOKUP_BASE = 'https://www.aladin.co.kr/ttb/api/ItemLookUp.aspx';

interface RawAladinItem {
  title?: string;
  author?: string;
  publisher?: string;
  pubDate?: string;
  description?: string;
  isbn?: string;
  isbn13?: string;
  itemId?: number;
  cover?: string;
  categoryName?: string;
  subInfo?: {
    itemPage?: number;
    toc?: string;
    originalTitle?: string;
    subTitle?: string;
  };
}

interface RawAladinResponse {
  errorCode?: number;
  errorMessage?: string;
  totalResults?: number;
  item?: RawAladinItem[];
}

function cleanHtmlText(raw?: string): string {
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

function cleanAladinAuthor(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\s*\(지은이\)/g, '')
    .replace(/\s*\(옮긴이\)/g, ' (역)')
    .replace(/\s*\(그림\)/g, ' (그림)')
    .trim();
}

function upgradeCoverUrl(url?: string): string {
  if (!url) return '';
  return url
    .replace(/^http:\/\//i, 'https://')
    .replace(/\/coversum\//i, '/cover500/')
    .replace(/\/cover200\//i, '/cover500/');
}

export function inferGenreAndType(categoryName?: string): {
  genre: string;
  suggestedType: BookType;
} {
  const cat = (categoryName || '').toLowerCase();
  if (
    cat.includes('세계문학') ||
    cat.includes('고전문학') ||
    cat.includes('외국소설') ||
    cat.includes('영미소설') ||
    cat.includes('프랑스소설') ||
    cat.includes('독일소설') ||
    cat.includes('러시아소설') ||
    cat.includes('일본소설')
  ) {
    return { genre: '세계문학', suggestedType: 'literature' };
  }
  if (cat.includes('한국소설')) {
    return { genre: '한국소설', suggestedType: 'literature' };
  }
  if (
    cat.includes('추리') ||
    cat.includes('미스터리') ||
    cat.includes('스릴러') ||
    cat.includes('판타지') ||
    cat.includes('sf') ||
    cat.includes('장르소설')
  ) {
    return { genre: '장르소설', suggestedType: 'literature' };
  }
  if (cat.includes('소설') || cat.includes('희곡')) {
    return { genre: '세계문학', suggestedType: 'literature' };
  }
  if (cat.includes('시/') || cat.includes('>시>') || cat.includes('에세이')) {
    return { genre: '시/에세이', suggestedType: 'literature' };
  }
  if (cat.includes('철학')) {
    return { genre: '철학', suggestedType: 'nonfiction' };
  }
  if (cat.includes('역사')) {
    return { genre: '역사', suggestedType: 'nonfiction' };
  }
  if (cat.includes('인문') || cat.includes('심리')) {
    return { genre: '인문', suggestedType: 'nonfiction' };
  }
  if (cat.includes('사회') || cat.includes('정치')) {
    return { genre: '사회/정치', suggestedType: 'nonfiction' };
  }
  if (cat.includes('과학') || cat.includes('수학') || cat.includes('컴퓨터') || cat.includes('it')) {
    return { genre: '과학', suggestedType: 'nonfiction' };
  }
  if (cat.includes('경제') || cat.includes('경영') || cat.includes('재테크')) {
    return { genre: '경제/경영', suggestedType: 'nonfiction' };
  }
  if (cat.includes('자기계발')) {
    return { genre: '자기계발', suggestedType: 'nonfiction' };
  }
  if (cat.includes('예술') || cat.includes('대중문화') || cat.includes('종교')) {
    return { genre: '예술/교양', suggestedType: 'nonfiction' };
  }
  return { genre: '실용/기타', suggestedType: 'nonfiction' };
}

function mapAladinItem(raw: RawAladinItem): AladinBookItem {
  const { genre, suggestedType } = inferGenreAndType(raw.categoryName);
  const pages =
    raw.subInfo?.itemPage && Number(raw.subInfo.itemPage) > 0
      ? Number(raw.subInfo.itemPage)
      : null;

  return {
    title: cleanHtmlText(raw.title),
    author: cleanAladinAuthor(raw.author),
    publisher: cleanHtmlText(raw.publisher),
    pubDate: raw.pubDate || '',
    description: cleanHtmlText(raw.description),
    isbn: raw.isbn || '',
    isbn13: raw.isbn13 || '',
    itemId: Number(raw.itemId || 0),
    cover: upgradeCoverUrl(raw.cover),
    categoryName: raw.categoryName || '',
    genre,
    suggestedType,
    totalPages: pages,
    rawToc: cleanHtmlText(raw.subInfo?.toc),
  };
}

function parseAladinBody(rawText: string): RawAladinResponse {
  const trimmed = rawText.trim().replace(/;+$/, '');
  // Handle JSONP wrapper just in case
  const jsonpMatch = trimmed.match(/^[a-zA-Z0-9_$.]+\(([\s\S]*)\)$/);
  const jsonText = jsonpMatch ? jsonpMatch[1] : trimmed;
  return JSON.parse(jsonText) as RawAladinResponse;
}

// Tier 1: Android Native HTTP Bridge (zero CORS, TTBKey never leaves device except to aladin.co.kr)
function nativeHttpGet(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const bridge = window.ReadingLogNative;
    if (!bridge || typeof bridge.httpGet !== 'function') {
      reject(new Error('NATIVE_BRIDGE_UNAVAILABLE'));
      return;
    }

    if (!window.__readingLogNativeCb) {
      window.__readingLogNativeCb = {};
    }

    const cbId = `aladin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const timer = window.setTimeout(() => {
      if (window.__readingLogNativeCb) {
        delete window.__readingLogNativeCb[cbId];
      }
      reject(new Error('알라딘 API 응답 시간이 초과되었습니다.'));
    }, 15000);

    window.__readingLogNativeCb[cbId] = (ok: boolean, body: string) => {
      window.clearTimeout(timer);
      if (window.__readingLogNativeCb) {
        delete window.__readingLogNativeCb[cbId];
      }
      if (ok) {
        resolve(body);
      } else {
        reject(new Error(body || '알라딘 API 네이티브 요청에 실패했습니다.'));
      }
    };

    try {
      bridge.httpGet(url, cbId);
    } catch (err) {
      window.clearTimeout(timer);
      if (window.__readingLogNativeCb) {
        delete window.__readingLogNativeCb[cbId];
      }
      reject(err);
    }
  });
}

// Tier 2: Official Aladin JSONP (works directly in web browsers without CORS proxy)
function jsonpRequest(baseUrl: string, params: URLSearchParams): Promise<RawAladinResponse> {
  return new Promise((resolve, reject) => {
    const cbName = `__aladinJsonp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const script = document.createElement('script');
    const clonedParams = new URLSearchParams(params.toString());
    clonedParams.set('callback', cbName);
    const fullUrl = `${baseUrl}?${clonedParams.toString()}`;

    const cleanup = () => {
      window.clearTimeout(timer);
      delete (window as unknown as Record<string, unknown>)[cbName];
      if (script.parentNode) script.parentNode.removeChild(script);
    };

    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('알라딘 웹 검색 응답 시간이 초과되었습니다.'));
    }, 12000);

    (window as unknown as Record<string, unknown>)[cbName] = (data: RawAladinResponse) => {
      cleanup();
      resolve(data);
    };

    script.src = fullUrl;
    script.async = true;
    script.onerror = () => {
      cleanup();
      reject(
        new Error(
          '웹 브라우저에서 알라딘 API 호출이 차단되었습니다. Android 앱에서 이용하거나 설정에서 프록시 URL을 지정하거나 수동 입력을 이용해 주세요.'
        )
      );
    };
    document.head.appendChild(script);
  });
}

async function fetchAladinJson(
  baseUrl: string,
  params: URLSearchParams,
  proxyUrl?: string
): Promise<RawAladinResponse> {
  const fullUrl = `${baseUrl}?${params.toString()}`;

  // 1) Android APK Native Bridge (highest reliability & security)
  if (window.ReadingLogNative && typeof window.ReadingLogNative.httpGet === 'function') {
    const rawText = await nativeHttpGet(fullUrl);
    return parseAladinBody(rawText);
  }

  // 2) Optional user-configured proxy URL for web browsers
  const cleanProxy = (proxyUrl || '').trim();
  if (cleanProxy) {
    const proxied = cleanProxy.includes('{url}')
      ? cleanProxy.replace('{url}', encodeURIComponent(fullUrl))
      : `${cleanProxy}${encodeURIComponent(fullUrl)}`;
    const res = await fetch(proxied);
    if (!res.ok) throw new Error(`프록시 오류 (${res.status})`);
    const rawText = await res.text();
    return parseAladinBody(rawText);
  }

  // 3) Web browser JSONP fallback (official Aladin callback parameter)
  return await jsonpRequest(baseUrl, params);
}

export async function searchAladinBooks(
  ttbKey: string,
  query: string,
  queryType: 'Keyword' | 'Title' | 'Author' | 'ISBN' = 'Keyword',
  proxyUrl?: string
): Promise<AladinBookItem[]> {
  const key = ttbKey.trim();
  if (!key) {
    throw new Error('설정에서 알라딘 TTBKey를 먼저 입력해 주세요.');
  }
  const q = query.trim();
  if (!q) return [];

  // Detect 10 or 13 digit ISBN automatically
  const digitsOnly = q.replace(/[-\s]/g, '');
  const effectiveQueryType =
    queryType === 'ISBN' || /^(97[89]\d{10}|\d{9}[\dXx])$/.test(digitsOnly)
      ? 'Keyword'
      : queryType;

  const params = new URLSearchParams({
    ttbkey: key,
    Query: effectiveQueryType === 'Keyword' && /^(97[89]\d{10}|\d{9}[\dXx])$/.test(digitsOnly) ? digitsOnly : q,
    QueryType: effectiveQueryType,
    MaxResults: '20',
    start: '1',
    SearchTarget: 'Book',
    Cover: 'Big',
    output: 'js',
    Version: '20131101',
  });

  const data = await fetchAladinJson(ALADIN_SEARCH_BASE, params, proxyUrl);
  if (data.errorCode) {
    throw new Error(`알라딘 API 오류 (${data.errorCode}): ${data.errorMessage || 'TTBKey를 확인해 주세요.'}`);
  }

  return (data.item || []).map(mapAladinItem);
}

export async function lookupAladinBook(
  ttbKey: string,
  item: Pick<AladinBookItem, 'isbn13' | 'isbn' | 'itemId'>,
  proxyUrl?: string
): Promise<AladinBookItem | null> {
  const key = ttbKey.trim();
  if (!key) {
    throw new Error('설정에서 알라딘 TTBKey를 먼저 입력해 주세요.');
  }

  let itemIdType = 'ISBN13';
  let itemIdValue = item.isbn13?.trim() || '';
  if (!itemIdValue && item.isbn?.trim()) {
    itemIdType = 'ISBN';
    itemIdValue = item.isbn.trim();
  } else if (!itemIdValue && item.itemId) {
    itemIdType = 'ItemId';
    itemIdValue = String(item.itemId);
  }
  if (!itemIdValue) return null;

  const params = new URLSearchParams({
    ttbkey: key,
    itemIdType,
    ItemId: itemIdValue,
    Cover: 'Big',
    OptResult: 'Toc,fulldescription,packing,authors',
    output: 'js',
    Version: '20131101',
  });

  const data = await fetchAladinJson(ALADIN_LOOKUP_BASE, params, proxyUrl);
  if (data.errorCode) {
    throw new Error(`알라딘 상세 조회 오류 (${data.errorCode}): ${data.errorMessage || ''}`);
  }

  const first = data.item?.[0];
  return first ? mapAladinItem(first) : null;
}

export async function testAladinKey(ttbKey: string, proxyUrl?: string): Promise<boolean> {
  const results = await searchAladinBooks(ttbKey, '어린 왕자', 'Title', proxyUrl);
  return Array.isArray(results);
}
