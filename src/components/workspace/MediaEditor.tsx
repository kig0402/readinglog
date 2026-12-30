import React, { useMemo, useState } from 'react';
import {
  BookText,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Heart,
  Info,
  ListChecks,
  Plus,
  Trash2,
  Tv,
  Users,
} from 'lucide-react';
import { CharacterNote, EpisodeNote, EventLog, ReadingBook } from '../../types/reading';
import { generateId, getMediaType, getSortedEpisodes } from '../../utils/readingUtils';
import { QuotesSection } from './QuotesSection';

interface MediaEditorProps {
  book: ReadingBook;
  subTab: 'notes' | 'review';
  onUpdateBook: (patch: Partial<ReadingBook>) => void;
}

export const MediaEditor: React.FC<MediaEditorProps> = ({ book, subTab, onUpdateBook }) => {
  const mediaType = getMediaType(book);
  const isMovie = mediaType === 'movie';
  const isDrama = mediaType === 'drama';
  const isOther = mediaType === 'other';

  // Overview & section accordion toggles
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(true);
  const [notesSectionOpen, setNotesSectionOpen] = useState(true);

  // Character form & edit state (supports TMDB actorName + profileUrl + personal memo)
  const [charName, setCharName] = useState('');
  const [charActor, setCharActor] = useState('');
  const [charRole, setCharRole] = useState('');
  const [editingCharId, setEditingCharId] = useState<string | null>(null);
  const [editCharName, setEditCharName] = useState('');
  const [editCharActor, setEditCharActor] = useState('');
  const [editCharRole, setEditCharRole] = useState('');

  // Movie scene/event form state
  const [evLocation, setEvLocation] = useState('');
  const [evSummary, setEvSummary] = useState('');
  const [editingEvId, setEditingEvId] = useState<string | null>(null);
  const [editEvLocation, setEditEvLocation] = useState('');
  const [editEvSummary, setEditEvSummary] = useState('');

  // Drama / Other episodes state
  const sortedEpisodes = useMemo(() => getSortedEpisodes(book), [book]);
  const availableSeasons = useMemo(() => {
    const nums = new Set<number>();
    sortedEpisodes.forEach((ep) => {
      if (typeof ep.seasonNumber === 'number') nums.add(ep.seasonNumber);
    });
    return Array.from(nums).sort((a, b) => a - b);
  }, [sortedEpisodes]);

  const [selectedSeason, setSelectedSeason] = useState<number | 'all'>('all');
  const [openEpId, setOpenEpId] = useState<string | null>(null);
  const [newEpTitle, setNewEpTitle] = useState('');
  const [newEpSummary, setNewEpSummary] = useState('');
  const [showRefMemos, setShowRefMemos] = useState(false);

  const visibleEpisodes = useMemo(() => {
    if (selectedSeason === 'all') return sortedEpisodes;
    return sortedEpisodes.filter((ep) => ep.seasonNumber === selectedSeason);
  }, [sortedEpisodes, selectedSeason]);

  const handleAddCharacter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!charName.trim()) return;
    const item: CharacterNote = {
      id: generateId('char'),
      name: charName.trim(),
      actorName: charActor.trim() || undefined,
      role: charRole.trim(),
    };
    onUpdateBook({ characters: [...book.characters, item] });
    setCharName('');
    setCharActor('');
    setCharRole('');
  };

  const handleSaveEditCharacter = (id: string) => {
    if (!editCharName.trim()) return;
    onUpdateBook({
      characters: book.characters.map((c) =>
        c.id === id
          ? {
              ...c,
              name: editCharName.trim(),
              actorName: editCharActor.trim() || undefined,
              role: editCharRole.trim(),
            }
          : c
      ),
    });
    setEditingCharId(null);
  };

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evSummary.trim()) return;
    const item: EventLog = {
      id: generateId('ev'),
      location: evLocation.trim(),
      summary: evSummary.trim(),
      createdAt: Date.now(),
    };
    onUpdateBook({ events: [...book.events, item] });
    setEvLocation('');
    setEvSummary('');
  };

  const handleSaveEditEvent = (id: string) => {
    if (!editEvSummary.trim()) return;
    onUpdateBook({
      events: book.events.map((ev) =>
        ev.id === id
          ? { ...ev, location: editEvLocation.trim(), summary: editEvSummary.trim() }
          : ev
      ),
    });
    setEditingEvId(null);
  };

  const handleAddEpisode = (e: React.FormEvent) => {
    e.preventDefault();
    const titleVal = newEpTitle.trim() || `${sortedEpisodes.length + 1}${isDrama ? '화' : '부'}`;
    const seasonNum =
      isDrama && selectedSeason !== 'all'
        ? selectedSeason
        : isDrama && availableSeasons.length > 0
          ? availableSeasons[availableSeasons.length - 1]
          : undefined;
    const sameSeasonCount = seasonNum
      ? sortedEpisodes.filter((ep) => ep.seasonNumber === seasonNum).length
      : sortedEpisodes.length;

    const item: EpisodeNote = {
      id: generateId('ep'),
      seasonNumber: seasonNum,
      episodeNumber: isDrama ? sameSeasonCount + 1 : undefined,
      title: titleVal,
      summary: newEpSummary.trim(),
      thoughts: '',
      order: sortedEpisodes.length,
    };
    onUpdateBook({ episodes: [...sortedEpisodes, item] });
    setNewEpTitle('');
    setNewEpSummary('');
    setOpenEpId(item.id);
  };

  const handleUpdateEpisode = (epId: string, patch: Partial<EpisodeNote>) => {
    onUpdateBook({
      episodes: sortedEpisodes.map((ep) => (ep.id === epId ? { ...ep, ...patch } : ep)),
    });
  };

  const handleDeleteEpisode = (ep: EpisodeNote) => {
    const label = ep.title.trim() || (ep.episodeNumber ? `${ep.episodeNumber}화` : '이 항목');
    const ok = window.confirm(
      `「${label}」을(를) 삭제할까요?\n작성한 핵심 내용과 메모도 함께 삭제됩니다.`
    );
    if (!ok) return;
    onUpdateBook({
      episodes: sortedEpisodes.filter((item) => item.id !== ep.id),
    });
    if (openEpId === ep.id) setOpenEpId(null);
  };

  if (subTab === 'notes') {
    return (
      <div className="space-y-4">
        {/* TMDB / Basic Overview Collapsible Card */}
        {book.overview?.trim() && (
          <section className="rounded-2xl bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setOverviewOpen((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                <Info className="w-3.5 h-3.5 text-zinc-500" />
                <span>기본 줄거리 · 작품 소개</span>
              </div>
              {overviewOpen ? (
                <ChevronUp className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              )}
            </button>
            {overviewOpen && (
              <div className="px-3.5 pb-3 pt-1 border-t border-zinc-200/60 dark:border-zinc-800">
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                  {book.overview}
                </p>
              </div>
            )}
          </section>
        )}

        {/* 1. 등장인물 (영화·드라마: TMDB 출연진 + 개인 메모 / 기타: 인물·핵심 키워드) */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-3">
          <button
            type="button"
            onClick={() => setCastOpen((v) => !v)}
            aria-expanded={castOpen}
            className="w-full flex items-center justify-between gap-2 text-left active:opacity-80 transition"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Users className="w-4 h-4 text-zinc-900 dark:text-zinc-100 shrink-0" />
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                {isOther ? '1. 인물 / 핵심 키워드 (선택)' : '1. 등장인물 (출연진 · 개인 메모)'}
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-xs text-zinc-400 tabular-nums">
                {book.characters.length}
                {isOther ? '개' : '명'}
              </span>
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                {castOpen ? '접기' : '펼치기'}
                {castOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </span>
            </div>
          </button>

          {castOpen && (
          <>
          <form onSubmit={handleAddCharacter} className="space-y-2">
            <div className={isOther ? '' : 'grid grid-cols-2 gap-2'}>
              <input
                type="text"
                value={charName}
                onChange={(e) => setCharName(e.target.value)}
                placeholder={isOther ? '인물명 또는 핵심 키워드' : '배역명 / 인물명'}
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
              />
              {!isOther && (
                <input
                  type="text"
                  value={charActor}
                  onChange={(e) => setCharActor(e.target.value)}
                  placeholder="배우 이름 (선택)"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
                />
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={charRole}
                onChange={(e) => setCharRole(e.target.value)}
                placeholder={isOther ? '설명 / 개인 메모' : '인물 특징 / 관계 / 개인 메모'}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
              />
              <button
                type="submit"
                disabled={!charName.trim()}
                className="px-3.5 py-2 rounded-xl bg-zinc-900 disabled:opacity-40 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-bold shrink-0 flex items-center gap-1 active:scale-95 transition"
                aria-label="등장인물 추가"
              >
                <Plus className="w-4 h-4" />
                추가
              </button>
            </div>
          </form>

          {book.characters.length === 0 ? (
            <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2 text-center">
              {isOther
                ? '기억해 둘 인물이나 핵심 키워드를 자유롭게 남겨 보세요.'
                : '등장인물과 배우별 개인 메모를 남겨 두세요.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {book.characters.map((ch) =>
                editingCharId === ch.id ? (
                  <div
                    key={ch.id}
                    className="p-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 space-y-2"
                  >
                    <div className={isOther ? '' : 'grid grid-cols-2 gap-1.5'}>
                      <input
                        type="text"
                        value={editCharName}
                        onChange={(e) => setEditCharName(e.target.value)}
                        placeholder={isOther ? '인물/키워드' : '배역명'}
                        className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
                      />
                      {!isOther && (
                        <input
                          type="text"
                          value={editCharActor}
                          onChange={(e) => setEditCharActor(e.target.value)}
                          placeholder="배우 이름"
                          className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                        />
                      )}
                    </div>
                    <textarea
                      value={editCharRole}
                      onChange={(e) => setEditCharRole(e.target.value)}
                      rows={2}
                      placeholder="개인 메모 / 특징 / 관계"
                      className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs resize-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingCharId(null)}
                        className="px-2.5 py-1 rounded-lg text-xs text-zinc-500"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEditCharacter(ch.id)}
                        className="px-3 py-1 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-semibold flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        저장
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    key={ch.id}
                    className="p-2.5 rounded-2xl bg-zinc-50/90 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800 flex items-start gap-2.5"
                  >
                    {!isOther && (
                      ch.profileUrl ? (
                        <img
                          src={ch.profileUrl}
                          alt={ch.actorName || ch.name}
                          loading="lazy"
                          className="w-10 h-10 rounded-full object-cover shrink-0 bg-zinc-200 dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-zinc-200/80 dark:bg-zinc-800 shrink-0 flex items-center justify-center text-xs font-bold text-zinc-500 dark:text-zinc-400">
                          {(ch.actorName || ch.name).slice(0, 1)}
                        </div>
                      )
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                          {ch.name}
                        </span>
                        {ch.actorName && (
                          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                            ({ch.actorName})
                          </span>
                        )}
                      </div>
                      {ch.role ? (
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed whitespace-pre-wrap">
                          {ch.role}
                        </p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCharId(ch.id);
                            setEditCharName(ch.name);
                            setEditCharActor(ch.actorName || '');
                            setEditCharRole(ch.role);
                          }}
                          className="text-[11px] text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 mt-0.5"
                        >
                          + 개인 메모 남기기
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCharId(ch.id);
                          setEditCharName(ch.name);
                          setEditCharActor(ch.actorName || '');
                          setEditCharRole(ch.role);
                        }}
                        className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                        aria-label="수정"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm(`「${ch.name}」 항목을 삭제할까요?`)) return;
                          onUpdateBook({
                            characters: book.characters.filter((x) => x.id !== ch.id),
                          });
                        }}
                        className="p-1.5 text-zinc-400 hover:text-rose-500"
                        aria-label="삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
          </>
          )}
        </section>

        {/* 2. Movie: 사건별·장면별 메모 */}
        {isMovie && (
          <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-3">
            <button
              type="button"
              onClick={() => setNotesSectionOpen((v) => !v)}
              aria-expanded={notesSectionOpen}
              className="w-full flex items-center justify-between gap-2 text-left active:opacity-80 transition"
            >
              <div className="flex items-center gap-2 min-w-0">
                <ListChecks className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  2. 사건별 · 장면별 메모
                </h3>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs text-zinc-400 tabular-nums">{book.events.length}건</span>
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                  {notesSectionOpen ? '접기' : '펼치기'}
                  {notesSectionOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </span>
              </div>
            </button>

            {notesSectionOpen && (
            <>

            <form onSubmit={handleAddEvent} className="space-y-2">
              <input
                type="text"
                value={evSummary}
                onChange={(e) => setEvSummary(e.target.value)}
                placeholder="인상 깊은 사건이나 장면 요점을 기록"
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={evLocation}
                  onChange={(e) => setEvLocation(e.target.value)}
                  placeholder="장면 / 시간 (예: 오프닝, 45분, 엔딩)"
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <button
                  type="submit"
                  disabled={!evSummary.trim()}
                  className="px-3.5 py-2.5 rounded-xl bg-rose-600 disabled:opacity-40 text-white text-xs font-bold shrink-0 flex items-center gap-1 active:scale-95 transition"
                >
                  <Plus className="w-4 h-4" />
                  추가
                </button>
              </div>
            </form>

            {book.events.length === 0 ? (
              <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2 text-center">
                영화 속 주요 사건과 기억에 남는 장면을 순서대로 쌓아 보세요.
              </p>
            ) : (
              <div className="space-y-2">
                {book.events.map((ev, idx) =>
                  editingEvId === ev.id ? (
                    <div
                      key={ev.id}
                      className="p-2.5 rounded-2xl bg-rose-50/50 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-900 space-y-2"
                    >
                      <input
                        type="text"
                        value={editEvLocation}
                        onChange={(e) => setEditEvLocation(e.target.value)}
                        placeholder="장면 / 시간"
                        className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
                      />
                      <textarea
                        value={editEvSummary}
                        onChange={(e) => setEditEvSummary(e.target.value)}
                        rows={2}
                        className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm resize-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingEvId(null)}
                          className="px-2.5 py-1 rounded-lg text-xs text-zinc-500"
                        >
                          취소
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEditEvent(ev.id)}
                          className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          저장
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      key={ev.id}
                      className="p-3 rounded-2xl bg-zinc-50/90 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800 flex items-start gap-2.5"
                    >
                      <span className="shrink-0 mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300">
                        {ev.location || `#${idx + 1}`}
                      </span>
                      <p className="flex-1 text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                        {ev.summary}
                      </p>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEvId(ev.id);
                            setEditEvLocation(ev.location);
                            setEditEvSummary(ev.summary);
                          }}
                          className="p-1.5 text-zinc-400 hover:text-rose-600"
                          aria-label="수정"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!window.confirm('이 장면 메모를 삭제할까요?')) return;
                            onUpdateBook({
                              events: book.events.filter((x) => x.id !== ev.id),
                            });
                          }}
                          className="p-1.5 text-zinc-400 hover:text-rose-500"
                          aria-label="삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
            </>
            )}
          </section>
        )}

        {/* 2. Drama / Other: 회차별 또는 회차/주제별 메모 */}
        {(isDrama || isOther) && (
          <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-3">
            <button
              type="button"
              onClick={() => setNotesSectionOpen((v) => !v)}
              aria-expanded={notesSectionOpen}
              className="w-full flex items-center justify-between gap-2 text-left active:opacity-80 transition"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Tv className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  {isDrama ? '2. 회차별 핵심 내용 · 주요 스토리 메모' : '2. 회차 / 주제별 메모'}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs text-zinc-400 tabular-nums">
                  {sortedEpisodes.filter((e) => e.summary.trim() || (e.thoughts || '').trim()).length}/
                  {sortedEpisodes.length}
                </span>
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                  {notesSectionOpen ? '접기' : '펼치기'}
                  {notesSectionOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </span>
              </div>
            </button>

            {notesSectionOpen && (
            <>
            {/* Season filter chips when multiple seasons exist */}
            {availableSeasons.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setSelectedSeason('all')}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                    selectedSeason === 'all'
                      ? 'bg-violet-600 text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  전체 시즌
                </button>
                {availableSeasons.map((sn) => (
                  <button
                    key={sn}
                    type="button"
                    onClick={() => setSelectedSeason(sn)}
                    className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                      selectedSeason === sn
                        ? 'bg-violet-600 text-white'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    시즌 {sn}
                  </button>
                ))}
              </div>
            )}

            {/* Quick Add Episode / Topic */}
            <form onSubmit={handleAddEpisode} className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newEpTitle}
                  onChange={(e) => setNewEpTitle(e.target.value)}
                  placeholder={isDrama ? '새 회차 제목 (예: 1화, 스페셜)' : '회차 또는 주제 제목 (예: 1부, 핵심 주제)'}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold shrink-0 flex items-center gap-1 active:scale-95 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  추가
                </button>
              </div>
              <input
                type="text"
                value={newEpSummary}
                onChange={(e) => setNewEpSummary(e.target.value)}
                placeholder="핵심 내용 한 줄 메모 (선택 · 추가 후 펼쳐서 자세히 작성 가능)"
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </form>

            {visibleEpisodes.length === 0 ? (
              <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2 text-center">
                {isDrama
                  ? '회차를 추가해 회차별 핵심 내용과 주요 스토리를 기록해 보세요.'
                  : '회차나 주제별로 핵심 내용과 인사이트를 기록해 보세요.'}
              </p>
            ) : (
              <div className="space-y-2">
                {visibleEpisodes.map((ep, idx) => {
                  const isOpen = openEpId === ep.id;
                  const hasMemo = Boolean(ep.summary.trim() || (ep.thoughts || '').trim());
                  const epBadge =
                    ep.seasonNumber && ep.episodeNumber
                      ? `S${ep.seasonNumber}·${ep.episodeNumber}화`
                      : ep.episodeNumber
                        ? `${ep.episodeNumber}화`
                        : `#${idx + 1}`;
                  return (
                    <div
                      key={ep.id}
                      className={`rounded-2xl border overflow-hidden transition ${
                        isOpen
                          ? 'bg-zinc-50/90 dark:bg-zinc-950/70 border-violet-300 dark:border-violet-800'
                          : 'bg-zinc-50/60 dark:bg-zinc-950/40 border-zinc-200/70 dark:border-zinc-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenEpId(isOpen ? null : ep.id)}
                        aria-expanded={isOpen}
                        className="w-full p-3 text-left flex items-center gap-2.5"
                      >
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-lg text-[10px] font-extrabold tabular-nums ${
                            hasMemo
                              ? 'bg-violet-600 text-white'
                              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                          }`}
                        >
                          {epBadge}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                            {ep.title || epBadge}
                          </p>
                          {ep.summary.trim() ? (
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                              {ep.summary.trim()}
                            </p>
                          ) : ep.airDate ? (
                            <p className="text-[10px] text-zinc-400 mt-0.5 tabular-nums">
                              {ep.airDate}
                            </p>
                          ) : null}
                        </div>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                        )}
                      </button>

                      {isOpen && (
                        <div className="px-3 pb-3 pt-2 border-t border-zinc-200/60 dark:border-zinc-800 space-y-2.5">
                          <div>
                            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                              {isDrama ? '회차 제목' : '회차 / 주제 제목'}
                            </label>
                            <input
                              type="text"
                              value={ep.title}
                              onChange={(e) => handleUpdateEpisode(ep.id, { title: e.target.value })}
                              className="w-full mt-0.5 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                              핵심 내용 · 주요 스토리 메모
                            </label>
                            <textarea
                              value={ep.summary}
                              onChange={(e) =>
                                handleUpdateEpisode(ep.id, { summary: e.target.value })
                              }
                              rows={3}
                              placeholder="이 회차/주제의 핵심 전개, 복선, 기억할 내용을 적어 보세요."
                              className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm leading-relaxed resize-none"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                              나의 단상 · 짧은 감상 (선택)
                            </label>
                            <textarea
                              value={ep.thoughts || ''}
                              onChange={(e) =>
                                handleUpdateEpisode(ep.id, { thoughts: e.target.value })
                              }
                              rows={2}
                              placeholder="인상 깊었던 연출이나 느낌을 가볍게 남겨 보세요."
                              className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs leading-relaxed resize-none"
                            />
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleDeleteEpisode(ep)}
                              className="text-[11px] font-semibold text-rose-500 flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              삭제
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            </>
            )}
          </section>
        )}
      </div>
    );
  }

  // subTab === 'review' -> 전체 줄거리/메모 + 최종 감상 + 인상 깊은 대사
  const filledEpisodes = sortedEpisodes.filter((ep) => ep.summary.trim());
  const hasRefItems = isMovie ? book.events.length > 0 : filledEpisodes.length > 0;

  return (
    <div className="space-y-4">
      {/* 3. 전체 줄거리 / 핵심 정리 */}
      <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookText className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              3. 전체 줄거리 · 핵심 정리 (선택)
            </h3>
          </div>
          {hasRefItems && (
            <button
              type="button"
              onClick={() => setShowRefMemos((v) => !v)}
              className="text-[11px] font-semibold text-violet-600 dark:text-violet-400"
            >
              {showRefMemos
                ? '메모 닫기'
                : isMovie
                  ? `장면 메모 참고 (${book.events.length})`
                  : `회차 메모 참고 (${filledEpisodes.length})`}
            </button>
          )}
        </div>

        {showRefMemos && hasRefItems && (
          <div className="p-3 rounded-2xl bg-violet-50/70 dark:bg-violet-950/25 border border-violet-200/70 dark:border-violet-900/50 space-y-1 max-h-40 overflow-y-auto">
            {isMovie
              ? book.events.map((ev, i) => (
                  <p key={ev.id} className="text-xs text-zinc-700 dark:text-zinc-300">
                    <span className="font-bold text-rose-700 dark:text-rose-300">
                      [{ev.location || `#${i + 1}`}]
                    </span>{' '}
                    {ev.summary}
                  </p>
                ))
              : filledEpisodes.map((ep) => (
                  <p key={ep.id} className="text-xs text-zinc-700 dark:text-zinc-300">
                    <span className="font-bold text-violet-700 dark:text-violet-300">
                      [{ep.title}]
                    </span>{' '}
                    {ep.summary}
                  </p>
                ))}
          </div>
        )}

        <textarea
          value={book.fullPlot}
          onChange={(e) => onUpdateBook({ fullPlot: e.target.value })}
          rows={4}
          placeholder="작품 전체의 줄거리나 핵심 메시지를 나만의 언어로 정리해 보세요."
          className="w-full px-3.5 py-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
        />
      </section>

      {/* 4. 최종 감상 */}
      <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <Heart className="w-4 h-4 text-rose-500" />
          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">4. 최종 감상</h3>
        </div>
        <textarea
          value={book.review}
          onChange={(e) => onUpdateBook({ review: e.target.value })}
          rows={6}
          placeholder="작품을 보고 느낀 점, 좋았던 연출·연기, 오래 남는 여운을 자유롭게 적어 보세요."
          className="w-full px-3.5 py-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
        />
      </section>

      {/* 5. 인상 깊은 대사 · 문장 */}
      <QuotesSection
        quotes={book.quotes}
        bookTitle={book.title}
        bookAuthor={book.author}
        mediaType={mediaType}
        onChange={(next) => onUpdateBook({ quotes: next })}
      />
    </div>
  );
};
