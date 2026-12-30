import { CharacterNote, EpisodeNote, TmdbSeasonSummary } from '../types/reading';
import { generateId } from '../utils/readingUtils';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_POSTER_W500 = 'https://image.tmdb.org/t/p/w500';
const TMDB_PROFILE_W185 = 'https://image.tmdb.org/t/p/w185';

export interface TmdbSearchItem {
  id: number;
  mediaType: 'movie' | 'drama';
  title: string;
  originalTitle: string;
  overview: string;
  posterUrl: string;
  releaseDate: string; // YYYY-MM-DD
  voteAverage: number | null;
  genreIds: number[];
}

export interface TmdbDetailedMedia {
  id: number;
  mediaType: 'movie' | 'drama';
  title: string;
  originalTitle: string;
  overview: string;
  posterUrl: string;
  releaseDate: string;
  genre: string;
  directorOrCreator: string;
  networkOrStudio: string;
  runtimeMinutes: number | null;
  seasonCount: number | null;
  episodeCount: number | null;
  seasons: TmdbSeasonSummary[];
  episodes: EpisodeNote[];
  characters: CharacterNote[];
}

interface TmdbMultiResultRaw {
  id?: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
}

interface TmdbMultiResponse {
  results?: TmdbMultiResultRaw[];
  status_message?: string;
}

interface TmdbCastRaw {
  id?: number;
  name?: string;
  original_name?: string;
  character?: string;
  profile_path?: string | null;
  roles?: Array<{ character?: string }>;
}

interface TmdbCrewRaw {
  job?: string;
  name?: string;
}

interface TmdbGenreRaw {
  id?: number;
  name?: string;
}

interface TmdbSeasonRaw {
  season_number?: number;
  name?: string;
  episode_count?: number;
  air_date?: string;
}

interface TmdbEpisodeRaw {
  episode_number?: number;
  season_number?: number;
  name?: string;
  air_date?: string;
  overview?: string;
}

interface TmdbDetailResponse {
  id?: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  runtime?: number | null;
  genres?: TmdbGenreRaw[];
  production_companies?: Array<{ name?: string }>;
  networks?: Array<{ name?: string }>;
  created_by?: Array<{ name?: string }>;
  number_of_seasons?: number | null;
  number_of_episodes?: number | null;
  seasons?: TmdbSeasonRaw[];
  credits?: {
    cast?: TmdbCastRaw[];
    crew?: TmdbCrewRaw[];
  };
  aggregate_credits?: {
    cast?: TmdbCastRaw[];
  };
  status_message?: string;
}

interface TmdbSeasonDetailResponse {
  episodes?: TmdbEpisodeRaw[];
}

function isBearerToken(key: string): boolean {
  const trimmed = key.trim();
  // TMDB v4 Read Access Token is a JWT (starts with eyJ and has two dots)
  return trimmed.startsWith('eyJ') && trimmed.split('.').length === 3;
}

async function fetchTmdbJson<T>(
  apiKey: string,
  path: string,
  params: Record<string, string> = {}
): Promise<T> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('설정에서 TMDB API 키(또는 읽기 전용 토큰)를 먼저 입력해 주세요.');
  }

  const searchParams = new URLSearchParams({
    language: 'ko-KR',
    ...params,
  });

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (isBearerToken(key)) {
    headers.Authorization = `Bearer ${key}`;
  } else {
    searchParams.set('api_key', key);
  }

  const url = `${TMDB_BASE}${path}?${searchParams.toString()}`;
  const res = await fetch(url, { headers });
  const text = await res.text();
  let parsed: T;
  try {
    parsed = JSON.parse(text) as T;
  } catch {
    throw new Error(`TMDB 응답을 해석할 수 없습니다 (HTTP ${res.status})`);
  }

  if (!res.ok) {
    const msg = (parsed as { status_message?: string })?.status_message || `HTTP ${res.status}`;
    if (res.status === 401) {
      throw new Error('TMDB API 키가 유효하지 않습니다. 설정에서 키를 확인해 주세요.');
    }
    throw new Error(`TMDB API 오류: ${msg}`);
  }
  return parsed;
}

function mapTmdbGenresToAppGenre(genres?: TmdbGenreRaw[]): string {
  const names = (genres || []).map((g) => (g.name || '').toLowerCase());
  const joined = names.join(' ');
  if (joined.includes('다큐')) return '다큐멘터리';
  if (joined.includes('애니메이션')) return '애니메이션';
  if (joined.includes('스릴러') || joined.includes('범죄')) return '스릴러/범죄';
  if (joined.includes('sf') || joined.includes('사이언스') || joined.includes('판타지')) return 'SF/판타지';
  if (joined.includes('로맨스') || joined.includes('멜로')) return '로맨스';
  if (joined.includes('코미디')) return '코미디';
  if (joined.includes('액션') || joined.includes('모험')) return '액션/모험';
  if (joined.includes('미스터리')) return '미스터리';
  if (joined.includes('역사') || joined.includes('전쟁')) return '역사/전쟁';
  if (joined.includes('가족')) return '가족/힐링';
  if (joined.includes('공포')) return '공포';
  if (joined.includes('드라마')) return '드라마';
  return genres?.[0]?.name || '드라마';
}

export async function searchTmdbMulti(apiKey: string, query: string): Promise<TmdbSearchItem[]> {
  const q = query.trim();
  if (!q) return [];

  const data = await fetchTmdbJson<TmdbMultiResponse>(apiKey, '/search/multi', {
    query: q,
    include_adult: 'false',
    page: '1',
  });

  return (data.results || [])
    .filter((item) => (item.media_type === 'movie' || item.media_type === 'tv') && item.id)
    .map((item) => {
      const isTv = item.media_type === 'tv';
      const title = (isTv ? item.name : item.title) || item.original_name || item.original_title || '제목 없음';
      const originalTitle = (isTv ? item.original_name : item.original_title) || '';
      return {
        id: item.id!,
        mediaType: isTv ? 'drama' : 'movie',
        title: title.trim(),
        originalTitle: originalTitle.trim(),
        overview: (item.overview || '').trim(),
        posterUrl: item.poster_path ? `${TMDB_POSTER_W500}${item.poster_path}` : '',
        releaseDate: (isTv ? item.first_air_date : item.release_date) || '',
        voteAverage:
          typeof item.vote_average === 'number' && item.vote_average > 0
            ? Math.round(item.vote_average * 10) / 10
            : null,
        genreIds: Array.isArray(item.genre_ids) ? item.genre_ids : [],
      };
    });
}

export async function fetchTmdbDetail(
  apiKey: string,
  item: TmdbSearchItem
): Promise<TmdbDetailedMedia> {
  const isDrama = item.mediaType === 'drama';
  const endpoint = isDrama ? `/tv/${item.id}` : `/movie/${item.id}`;
  const append = isDrama ? 'credits,aggregate_credits' : 'credits';

  const detail = await fetchTmdbJson<TmdbDetailResponse>(apiKey, endpoint, {
    append_to_response: append,
  });

  const title = (isDrama ? detail.name : detail.title) || item.title;
  const originalTitle = (isDrama ? detail.original_name : detail.original_title) || item.originalTitle;
  const overview = (detail.overview || item.overview || '').trim();
  const posterUrl = detail.poster_path
    ? `${TMDB_POSTER_W500}${detail.poster_path}`
    : item.posterUrl;
  const releaseDate = (isDrama ? detail.first_air_date : detail.release_date) || item.releaseDate;
  const genre = mapTmdbGenresToAppGenre(detail.genres);

  let directorOrCreator = '';
  if (isDrama) {
    directorOrCreator = (detail.created_by || [])
      .map((c) => c.name)
      .filter(Boolean)
      .slice(0, 2)
      .join(', ');
  } else {
    directorOrCreator = (detail.credits?.crew || [])
      .filter((c) => c.job === 'Director' && c.name)
      .map((c) => c.name!)
      .slice(0, 2)
      .join(', ');
  }

  const networkOrStudio = isDrama
    ? (detail.networks || [])
        .map((n) => n.name)
        .filter(Boolean)
        .slice(0, 2)
        .join(', ')
    : (detail.production_companies || [])
        .map((p) => p.name)
        .filter(Boolean)
        .slice(0, 2)
        .join(', ');

  // Cast extraction (credits -> aggregate_credits fallback for dramas)
  const rawCast =
    detail.credits?.cast && detail.credits.cast.length > 0
      ? detail.credits.cast
      : detail.aggregate_credits?.cast || [];

  const characters: CharacterNote[] = rawCast.slice(0, 15).map((cast) => {
    const actorName = (cast.name || cast.original_name || '').trim();
    const roleName =
      (cast.character || cast.roles?.[0]?.character || '').trim() || actorName || '출연진';
    return {
      id: generateId('char'),
      name: roleName,
      actorName: actorName || undefined,
      profileUrl: cast.profile_path ? `${TMDB_PROFILE_W185}${cast.profile_path}` : undefined,
      role: '',
    };
  });

  // Seasons & episodes for drama (/tv)
  const seasons: TmdbSeasonSummary[] = [];
  const episodes: EpisodeNote[] = [];

  if (isDrama && Array.isArray(detail.seasons)) {
    const regularSeasons = detail.seasons.filter(
      (s) => typeof s.season_number === 'number' && s.season_number > 0
    );
    const targetSeasons = regularSeasons.length > 0 ? regularSeasons : detail.seasons;

    targetSeasons.forEach((s, idx) => {
      seasons.push({
        seasonNumber: s.season_number ?? idx + 1,
        name: s.name || `시즌 ${s.season_number ?? idx + 1}`,
        episodeCount: s.episode_count || 0,
        airDate: s.air_date || undefined,
      });
    });

    // Load episode lists for up to 6 seasons in parallel to keep response fast
    const seasonsToFetch = seasons.slice(0, 6);
    const seasonResults = await Promise.all(
      seasonsToFetch.map(async (s) => {
        try {
          const sData = await fetchTmdbJson<TmdbSeasonDetailResponse>(
            apiKey,
            `/tv/${item.id}/season/${s.seasonNumber}`
          );
          return { season: s, episodes: sData.episodes || [] };
        } catch {
          return { season: s, episodes: [] as TmdbEpisodeRaw[] };
        }
      })
    );

    let orderIdx = 0;
    for (const { season, episodes: rawEps } of seasonResults) {
      if (rawEps.length > 0) {
        for (const ep of rawEps) {
          const epNum = ep.episode_number ?? orderIdx + 1;
          episodes.push({
            id: generateId('ep'),
            seasonNumber: season.seasonNumber,
            episodeNumber: epNum,
            title: (ep.name || `${epNum}화`).trim(),
            airDate: ep.air_date || undefined,
            summary: '',
            thoughts: '',
            order: orderIdx++,
          });
        }
      } else if (season.episodeCount > 0) {
        const count = Math.min(season.episodeCount, 30);
        for (let e = 1; e <= count; e++) {
          episodes.push({
            id: generateId('ep'),
            seasonNumber: season.seasonNumber,
            episodeNumber: e,
            title: `${e}화`,
            summary: '',
            thoughts: '',
            order: orderIdx++,
          });
        }
      }
    }
  }

  return {
    id: item.id,
    mediaType: item.mediaType,
    title: title.trim(),
    originalTitle: originalTitle.trim(),
    overview,
    posterUrl,
    releaseDate,
    genre,
    directorOrCreator,
    networkOrStudio,
    runtimeMinutes: !isDrama && detail.runtime ? Number(detail.runtime) : null,
    seasonCount: isDrama ? detail.number_of_seasons ?? seasons.length : null,
    episodeCount: isDrama ? detail.number_of_episodes ?? episodes.length : null,
    seasons,
    episodes,
    characters,
  };
}

export async function testTmdbApiKey(apiKey: string): Promise<boolean> {
  const results = await searchTmdbMulti(apiKey, '기생충');
  return Array.isArray(results);
}
