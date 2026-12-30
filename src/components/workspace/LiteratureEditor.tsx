import React, { useState } from 'react';
import {
  BookText,
  Check,
  Edit3,
  Heart,
  ListChecks,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { CharacterNote, EventLog, ReadingBook } from '../../types/reading';
import { generateId, isShortStoryBook } from '../../utils/readingUtils';
import { QuotesSection } from './QuotesSection';
import { ShortStoryEditor } from './ShortStoryEditor';

interface LiteratureEditorProps {
  book: ReadingBook;
  subTab: 'notes' | 'review';
  onUpdateBook: (patch: Partial<ReadingBook>) => void;
}

export const LiteratureEditor: React.FC<LiteratureEditorProps> = ({
  book,
  subTab,
  onUpdateBook,
}) => {
  const shortStoryMode = isShortStoryBook(book);

  // Character form state
  const [charName, setCharName] = useState('');
  const [charRole, setCharRole] = useState('');
  const [editingCharId, setEditingCharId] = useState<string | null>(null);
  const [editCharName, setEditCharName] = useState('');
  const [editCharRole, setEditCharRole] = useState('');

  // Event form state
  const [evLocation, setEvLocation] = useState('');
  const [evSummary, setEvSummary] = useState('');
  const [editingEvId, setEditingEvId] = useState<string | null>(null);
  const [editEvLocation, setEditEvLocation] = useState('');
  const [editEvSummary, setEditEvSummary] = useState('');

  // Toggle event reference inside plot section
  const [showEventRef, setShowEventRef] = useState(false);

  const handleAddCharacter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!charName.trim()) return;
    const item: CharacterNote = {
      id: generateId('char'),
      name: charName.trim(),
      role: charRole.trim(),
    };
    onUpdateBook({ characters: [...book.characters, item] });
    setCharName('');
    setCharRole('');
  };

  const handleSaveEditCharacter = (id: string) => {
    if (!editCharName.trim()) return;
    onUpdateBook({
      characters: book.characters.map((c) =>
        c.id === id ? { ...c, name: editCharName.trim(), role: editCharRole.trim() } : c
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

  if (subTab === 'notes') {
    // 단편소설 모음집: 단일 등장인물·사건 대신 단편별 카드(편 제목·등장인물·줄거리·메모)로 기록
    if (shortStoryMode) {
      return <ShortStoryEditor book={book} onUpdateBook={onUpdateBook} />;
    }

    return (
      <div className="space-y-4">
        {/* 1. 등장인물 노트 */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                1. 등장인물 노트
              </h3>
            </div>
            <span className="text-xs text-zinc-400 tabular-nums">
              {book.characters.length}명
            </span>
          </div>

          <form onSubmit={handleAddCharacter} className="space-y-2">
            <input
              type="text"
              value={charName}
              onChange={(e) => setCharName(e.target.value)}
              placeholder="인물 이름"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={charRole}
                onChange={(e) => setCharRole(e.target.value)}
                placeholder="특징 / 관계 / 역할"
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
              />
              <button
                type="submit"
                disabled={!charName.trim()}
                className="px-3.5 py-2.5 rounded-xl bg-zinc-900 disabled:opacity-40 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-bold shrink-0 flex items-center gap-1 active:scale-95 transition"
                aria-label="등장인물 추가"
              >
                <Plus className="w-4 h-4" />
                추가
              </button>
            </div>
          </form>

          {book.characters.length === 0 ? (
            <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2 text-center">
              등장인물이 나올 때마다 이름과 특징을 카드로 남겨 두세요.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {book.characters.map((ch) =>
                editingCharId === ch.id ? (
                  <div
                    key={ch.id}
                    className="p-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 space-y-2"
                  >
                    <input
                      type="text"
                      value={editCharName}
                      onChange={(e) => setEditCharName(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm font-semibold"
                    />
                    <input
                      type="text"
                      value={editCharRole}
                      onChange={(e) => setEditCharRole(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs"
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
                    className="p-3 rounded-2xl bg-zinc-50/90 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="inline-block text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        {ch.name}
                      </span>
                      {ch.role && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                          {ch.role}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCharId(ch.id);
                          setEditCharName(ch.name);
                          setEditCharRole(ch.role);
                        }}
                        className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                        aria-label="수정"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBook({
                            characters: book.characters.filter((x) => x.id !== ch.id),
                          })
                        }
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
        </section>

        {/* 2. 주요 사건 로그 */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                2. 주요 사건 로그
              </h3>
            </div>
            <span className="text-xs text-zinc-400 tabular-nums">{book.events.length}건</span>
          </div>

          <form onSubmit={handleAddEvent} className="space-y-2">
            <input
              type="text"
              value={evSummary}
              onChange={(e) => setEvSummary(e.target.value)}
              placeholder="중요한 사건 요점을 간결하게 기록"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={evLocation}
                onChange={(e) => setEvLocation(e.target.value)}
                placeholder="페이지 / 장 (예: p.45, 2장)"
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="submit"
                disabled={!evSummary.trim()}
                className="px-3.5 py-2.5 rounded-xl bg-sky-600 disabled:opacity-40 text-white text-xs font-bold shrink-0 flex items-center gap-1 active:scale-95 transition"
                aria-label="사건 추가"
              >
                <Plus className="w-4 h-4" />
                추가
              </button>
            </div>
          </form>

          {book.events.length === 0 ? (
            <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2 text-center">
              읽는 중간중간 핵심 전환점과 사건을 순서대로 쌓아 보세요.
            </p>
          ) : (
            <div className="space-y-2">
              {book.events.map((ev, idx) =>
                editingEvId === ev.id ? (
                  <div
                    key={ev.id}
                    className="p-2.5 rounded-2xl bg-sky-50/50 dark:bg-sky-950/25 border border-sky-200 dark:border-sky-900 space-y-2"
                  >
                    <input
                      type="text"
                      value={editEvLocation}
                      onChange={(e) => setEditEvLocation(e.target.value)}
                      placeholder="페이지 / 장"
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
                        className="px-3 py-1 rounded-lg bg-sky-600 text-white text-xs font-semibold flex items-center gap-1"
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
                    <span className="shrink-0 mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">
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
                        className="p-1.5 text-zinc-400 hover:text-sky-600"
                        aria-label="사건 수정"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBook({
                            events: book.events.filter((x) => x.id !== ev.id),
                          })
                        }
                        className="p-1.5 text-zinc-400 hover:text-rose-500"
                        aria-label="사건 삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  // subTab === 'review' -> 3. 전체 줄거리 정리 + 4. 나의 감상 + 5. 인상 깊은 문장(밑줄)
  return (
    <div className="space-y-4">
      {/* 3. 전체 줄거리 정리 */}
      <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookText className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {shortStoryMode ? '3. 작품 전체 메모 (선택)' : '3. 전체 줄거리 정리'}
            </h3>
          </div>
          {book.events.length > 0 && (
            <button
              type="button"
              onClick={() => setShowEventRef((v) => !v)}
              className="text-[11px] font-semibold text-sky-600 dark:text-sky-400"
            >
              {showEventRef ? '사건 로그 닫기' : `사건 로그 참고 (${book.events.length})`}
            </button>
          )}
        </div>

        {showEventRef && book.events.length > 0 && (
          <div className="p-3 rounded-2xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200/70 dark:border-sky-900/50 space-y-1 max-h-40 overflow-y-auto">
            {book.events.map((ev, i) => (
              <p key={ev.id} className="text-xs text-zinc-700 dark:text-zinc-300">
                <span className="font-bold text-sky-700 dark:text-sky-300">
                  [{ev.location || `#${i + 1}`}]
                </span>{' '}
                {ev.summary}
              </p>
            ))}
          </div>
        )}

        <textarea
          value={book.fullPlot}
          onChange={(e) => onUpdateBook({ fullPlot: e.target.value })}
          rows={shortStoryMode ? 3 : 5}
          placeholder={
            shortStoryMode
              ? '단편별 줄거리는 [수록 단편] 탭에서 적고, 여기에는 단편집 전체를 관통하는 주제나 작품 세계에 대한 메모를 남겨 보세요.'
              : '기록해 둔 주요 사건 로그를 참고해 작품의 전체 줄거리를 한눈에 정리해 보세요.'
          }
          className="w-full px-3.5 py-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
        />
      </section>

      {/* 4. 나의 감상 */}
      <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <Heart className="w-4 h-4 text-rose-500" />
          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">4. 나의 감상</h3>
        </div>
        <textarea
          value={book.review}
          onChange={(e) => onUpdateBook({ review: e.target.value })}
          rows={6}
          placeholder={
            shortStoryMode
              ? '단편들을 함께 읽고 느낀 점, 전체를 관통하는 주제나 가장 인상 깊었던 단편에 대해 자유롭게 적어 보세요.'
              : '작품을 읽고 느낀 점, 인물에게 공감하거나 의아했던 부분, 오래 남는 여운을 자유롭게 적어 보세요.'
          }
          className="w-full px-3.5 py-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
        />
      </section>

      {/* 5. 인상 깊은 문장(밑줄) */}
      <QuotesSection
        quotes={book.quotes}
        bookTitle={book.title}
        bookAuthor={book.author}
        onChange={(next) => onUpdateBook({ quotes: next })}
      />
    </div>
  );
};
