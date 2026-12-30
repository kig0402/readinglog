import React, { useState } from 'react';
import {
  Check,
  Edit3,
  Film,
  Loader2,
  Search,
  Settings,
  Tv,
  Users,
} from 'lucide-react';
import {
  CharacterNote,
  DEFAULT_VIDEO_GENRES,
  EpisodeNote,
  ReadingBook,
  ReadingSettings,
  TmdbSeasonSummary,
} from '../../types/reading';
import {
  fetchTmdbDetail,
  searchTmdbMulti,
  TmdbSearchItem,
} from '../../services/tmdb';
import { generateId, todayDateKey } from '../../utils/readingUtils';
import { BookCover } from '../common/BookCover';
import { MediaBadge } from '../common/MediaBadge';

interface AddVideoMediaPanelProps {
  settings: ReadingSettings;
  onAddBook: (book: ReadingBook) => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
  onDone: () => void;
}

export const AddVideoMediaPanel: React.FC<AddVideoMediaPanelProps> = ({
  settings,
  onAddBook,
  onOpenSettings,
  onToast,
  onDone,
}) => {
  const hasTmdbKey = Boolean(settings.tmdbApiKey?.trim());
  const [step, setStep] = useState<'search' | 'confirm'>('search');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [loadingDetailId, setLoadingDetailId] = useState<number | null>(null);
  const [searchError, setSearchError] = useState('');
  const [results, setResults] = useState<TmdbSearchItem[]>([]);

  // Draft fields after selecting TMDB item
  const [mediaType, setMediaType] = useState<'movie' | 'drama'>('movie');
  const [tmdbId, setTmdbId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [publisher, setPublisher] = useState('');
  const [genre, setGenre] = useState('드라마');
  const [coverUrl, setCoverUrl] = useState('');
  const [releaseDate, setReleaseDate] = useState('');
  const [overview, setOverview] = useState('');
  const [runtimeMinutes, setRuntimeMinutes] = useState<number | null>(null);
  const [seasonCount, setSeasonCount] = useState<number | null>(null);
  const [episodeCount, setEpisodeCount] = useState<number | null>(null);
  const [seasons, setSeasons] = useState<TmdbSeasonSummary[]>([]);
  const [episodes, setEpisodes] = useState<EpisodeNote[]>([]);
  const [characters, setCharacters] = useState<CharacterNote[]>([]);
  const [startDate, setStartDate] = useState(todayDateKey());

  // Inline cast editor in confirm step (for fixing missing Korean names)
  const [editingCharId, setEditingCharId] = useState<string | null>(null);
  const [editCharName, setEditCharName] = useState('');
  const [editActorName, setEditActorName] = useState('');

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setSearchError('');
    setSearching(true);
    try {
      const items = await searchTmdbMulti(settings.tmdbApiKey, query);
      setResults(items);
      if (items.length === 0) {
        setSearchError('TMDB 검색 결과가 없습니다. 다른 제목이나 영문 제목으로 검색해 보세요.');
      }
    } catch (err) {
      setSearchError((err as Error).message || 'TMDB 검색 중 오류가 발생했습니다.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectItem = async (item: TmdbSearchItem) => {
    setLoadingDetailId(item.id);
    try {
      const detail = await fetchTmdbDetail(settings.tmdbApiKey, item);
      setMediaType(detail.mediaType);
      setTmdbId(detail.id);
      setTitle(detail.title);
      setCreator(detail.directorOrCreator);
      setPublisher(detail.networkOrStudio);
      setGenre(detail.genre);
      setCoverUrl(detail.posterUrl);
      setReleaseDate(detail.releaseDate);
      setOverview(detail.overview);
      setRuntimeMinutes(detail.runtimeMinutes);
      setSeasonCount(detail.seasonCount);
      setEpisodeCount(detail.episodeCount);
      setSeasons(detail.seasons);
      setEpisodes(detail.episodes);
      setCharacters(detail.characters);
      setStartDate(todayDateKey());
      setStep('confirm');
    } catch (err) {
      onToast((err as Error).message || '상세 정보를 불러오지 못했어요.');
    } finally {
      setLoadingDetailId(null);
    }
  };

  const handleSaveCharEdit = (id: string) => {
    setCharacters((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              name: editCharName.trim() || c.name,
              actorName: editActorName.trim() || undefined,
            }
          : c
      )
    );
    setEditingCharId(null);
  };

  const handleSaveMedia = () => {
    if (!title.trim()) {
      onToast('작품 제목을 입력해 주세요.');
      return;
    }
    const now = Date.now();
    const newItem: ReadingBook = {
      id: generateId(mediaType),
      mediaType,
      type: 'literature',
      status: 'in_progress',
      title: title.trim(),
      author: creator.trim(),
      publisher: publisher.trim(),
      genre: genre.trim() || '드라마',
      coverUrl: coverUrl.trim(),
      isbn13: '',
      totalPages: null,
      rawToc: '',
      releaseDate: releaseDate.trim(),
      overview: overview.trim(),
      runtimeMinutes,
      tmdbId,
      seasonCount,
      episodeCount,
      seasons,
      episodes,
      startDate: startDate || todayDateKey(),
      endDate: null,
      rating: null,
      droppedDate: null,
      droppedPoint: '',
      droppedReason: '',
      resumedCount: 0,
      characters,
      events: [],
      fullPlot: '',
      isShortStoryCollection: false,
      shortStories: [],
      chapters: [],
      review: '',
      quotes: [],
      createdAt: now,
      updatedAt: now,
    };

    onAddBook(newItem);
    onToast(`《${newItem.title}》 시청을 시작했어요!`);
    onDone();
  };

  if (step === 'confirm') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setStep('search')}
          className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 underline underline-offset-2"
        >
          ← 검색 결과로 돌아가기
        </button>

        {/* Media Type Toggle (Auto-detected from TMDB, adjustable if needed) */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMediaType('movie')}
            className={`py-2.5 px-3 rounded-2xl border-2 flex items-center justify-center gap-1.5 text-xs font-bold transition ${
              mediaType === 'movie'
                ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-500'
            }`}
          >
            <Film className="w-4 h-4" />
            영화
          </button>
          <button
            type="button"
            onClick={() => setMediaType('drama')}
            className={`py-2.5 px-3 rounded-2xl border-2 flex items-center justify-center gap-1.5 text-xs font-bold transition ${
              mediaType === 'drama'
                ? 'border-violet-600 bg-violet-50/70 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300'
                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-500'
            }`}
          >
            <Tv className="w-4 h-4" />
            드라마
          </button>
        </div>

        {/* Poster + Core Info */}
        <div className="flex items-start gap-3">
          <BookCover coverUrl={coverUrl} title={title || '작품'} mediaType={mediaType} size="md" />
          <div className="flex-1 space-y-2 min-w-0">
            <div>
              <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                작품 제목 *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                {mediaType === 'movie' ? '감독' : '연출 / 크리에이터'}
              </label>
              <input
                type="text"
                value={creator}
                onChange={(e) => setCreator(e.target.value)}
                placeholder="미입력 가능"
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              장르
            </label>
            <select
              value={DEFAULT_VIDEO_GENRES.includes(genre) ? genre : DEFAULT_VIDEO_GENRES[0]}
              onChange={(e) => setGenre(e.target.value)}
              className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
            >
              {DEFAULT_VIDEO_GENRES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              시청 시작일
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              {mediaType === 'movie' ? '개봉일' : '첫 방영일'}
            </label>
            <input
              type="text"
              value={releaseDate}
              onChange={(e) => setReleaseDate(e.target.value)}
              placeholder="YYYY-MM-DD"
              className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              {mediaType === 'movie' ? '배급 / 플랫폼' : '방송 / 플랫폼'}
            </label>
            <input
              type="text"
              value={publisher}
              onChange={(e) => setPublisher(e.target.value)}
              placeholder="예: 넷플릭스, tvN"
              className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
            />
          </div>
        </div>

        {overview && (
          <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 space-y-1">
            <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
              기본 줄거리 (TMDB)
            </span>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed line-clamp-4">
              {overview}
            </p>
          </div>
        )}

        {mediaType === 'drama' && (seasons.length > 0 || episodes.length > 0) && (
          <div className="p-3 rounded-2xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-900/50 text-xs text-violet-900 dark:text-violet-200">
            <p className="font-bold">
              시즌 {seasonCount || seasons.length}개 · 회차 {episodes.length}개 자동 불러옴
            </p>
            <p className="text-[11px] text-violet-700 dark:text-violet-300 mt-0.5">
              등록 후 상세 화면에서 회차별 핵심 내용과 메모를 바로 기록할 수 있어요.
            </p>
          </div>
        )}

        {/* Cast Preview with Inline Korean Name Editing */}
        {characters.length > 0 && (
          <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                출연진 {characters.length}명 자동 로드
              </span>
              <span className="text-[10px] text-zinc-400">한글 누락 시 바로 수정 가능</span>
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
              {characters.map((ch) =>
                editingCharId === ch.id ? (
                  <div
                    key={ch.id}
                    className="p-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 space-y-1.5"
                  >
                    <input
                      type="text"
                      value={editCharName}
                      onChange={(e) => setEditCharName(e.target.value)}
                      placeholder="배역명"
                      className="w-full px-2.5 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      value={editActorName}
                      onChange={(e) => setEditActorName(e.target.value)}
                      placeholder="배우 이름"
                      className="w-full px-2.5 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingCharId(null)}
                        className="px-2 py-0.5 text-[11px] text-zinc-500"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveCharEdit(ch.id)}
                        className="px-2.5 py-0.5 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-[11px] font-bold flex items-center gap-0.5"
                      >
                        <Check className="w-3 h-3" />
                        저장
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    key={ch.id}
                    className="flex items-center gap-2 p-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800"
                  >
                    {ch.profileUrl ? (
                      <img
                        src={ch.profileUrl}
                        alt={ch.actorName || ch.name}
                        className="w-8 h-8 rounded-full object-cover shrink-0 bg-zinc-200 dark:bg-zinc-800"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800 shrink-0 flex items-center justify-center text-[10px] font-bold text-zinc-500">
                        {(ch.actorName || ch.name).slice(0, 1)}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {ch.name}
                      </p>
                      {ch.actorName && (
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {ch.actorName}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCharId(ch.id);
                        setEditCharName(ch.name);
                        setEditActorName(ch.actorName || '');
                      }}
                      className="p-1.5 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 shrink-0"
                      aria-label="출연진 이름 수정"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={handleSaveMedia}
          className="w-full py-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 font-bold text-sm shadow-md active:scale-[0.99] transition flex items-center justify-center gap-2"
        >
          {mediaType === 'movie' ? <Film className="w-4 h-4" /> : <Tv className="w-4 h-4" />}
          시청 시작하기
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!hasTmdbKey && (
        <div className="p-3 rounded-2xl bg-rose-50/90 dark:bg-rose-950/35 border border-rose-200/80 dark:border-rose-800/50 flex items-center justify-between gap-2.5">
          <div className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
            영화·드라마 자동 검색을 위해 <b>TMDB 무료 API 키</b>를 설정에서 먼저 입력해 주세요.
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold flex items-center gap-1"
          >
            <Settings className="w-3.5 h-3.5" />
            설정
          </button>
        </div>
      )}

      <form onSubmit={handleSearch} className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="영화 또는 드라마 제목 검색 (TMDB)"
          className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
        />
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="px-4 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-sm font-semibold shrink-0 flex items-center gap-1.5 active:scale-95 transition"
        >
          {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          검색
        </button>
      </form>

      {searchError && (
        <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-900/50">
          {searchError}
        </div>
      )}

      {results.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            검색 결과 {results.length}건 · 선택하면 포스터·줄거리·출연진·회차 정보를 불러옵니다
          </p>
          {results.map((item) => {
            const isBusy = loadingDetailId === item.id;
            return (
              <button
                key={`${item.mediaType}_${item.id}`}
                type="button"
                disabled={loadingDetailId !== null}
                onClick={() => handleSelectItem(item)}
                className="w-full text-left p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 flex items-start gap-3 active:scale-[0.99] transition"
              >
                <BookCover
                  coverUrl={item.posterUrl}
                  title={item.title}
                  mediaType={item.mediaType}
                  size="sm"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-1">
                    <MediaBadge mediaType={item.mediaType} />
                    {item.releaseDate && (
                      <span className="text-[11px] text-zinc-400 tabular-nums">
                        {item.releaseDate.slice(0, 4)}
                      </span>
                    )}
                    {item.voteAverage != null && (
                      <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                        ★ {item.voteAverage.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                      {item.title}
                    </h3>
                    {isBusy && (
                      <Loader2 className="w-4 h-4 animate-spin text-zinc-900 dark:text-zinc-100 shrink-0" />
                    )}
                  </div>
                  {item.overview && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                      {item.overview}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
