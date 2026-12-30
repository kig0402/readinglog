import React, { useRef, useState } from 'react';
import { ImagePlus, Layers, Trash2 } from 'lucide-react';
import { DEFAULT_OTHER_GENRES, ReadingBook } from '../../types/reading';
import {
  fileToCompressedBase64,
  generateId,
  todayDateKey,
} from '../../utils/readingUtils';
import { BookCover } from '../common/BookCover';

interface AddOtherMediaPanelProps {
  onAddBook: (book: ReadingBook) => void;
  onToast: (msg: string) => void;
  onDone: () => void;
}

export const AddOtherMediaPanel: React.FC<AddOtherMediaPanelProps> = ({
  onAddBook,
  onToast,
  onDone,
}) => {
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [publisher, setPublisher] = useState('');
  const [genre, setGenre] = useState(DEFAULT_OTHER_GENRES[0]);
  const [startDate, setStartDate] = useState(todayDateKey());
  const [releaseDate, setReleaseDate] = useState('');
  const [overview, setOverview] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg(true);
    try {
      // Compress to compact JPEG data URL so it syncs safely with localStorage & Firestore
      const { dataUrl } = await fileToCompressedBase64(file, 480, 0.8);
      setCoverUrl(dataUrl);
      onToast('포스터 이미지를 등록했어요.');
    } catch (err) {
      onToast((err as Error).message || '이미지를 불러올 수 없어요.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSave = () => {
    if (!title.trim()) {
      onToast('작품 제목을 입력해 주세요.');
      return;
    }
    const now = Date.now();
    const newItem: ReadingBook = {
      id: generateId('other'),
      mediaType: 'other',
      type: 'literature',
      status: 'in_progress',
      title: title.trim(),
      author: creator.trim(),
      publisher: publisher.trim(),
      genre: genre.trim() || '다큐멘터리',
      coverUrl: coverUrl.trim(),
      isbn13: '',
      totalPages: null,
      rawToc: '',
      releaseDate: releaseDate.trim(),
      overview: overview.trim(),
      episodes: [],
      seasons: [],
      startDate: startDate || todayDateKey(),
      endDate: null,
      rating: null,
      droppedDate: null,
      droppedPoint: '',
      droppedReason: '',
      resumedCount: 0,
      characters: [],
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
    onToast(`《${newItem.title}》 감상을 시작했어요!`);
    onDone();
  };

  return (
    <div className="space-y-4">
      {/* Poster preview + device upload / default thumbnail */}
      <div className="flex items-start gap-3">
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <BookCover coverUrl={coverUrl} title={title || '기타 작품'} mediaType="other" size="md" />
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={uploadingImg}
              onClick={() => fileInputRef.current?.click()}
              className="px-2 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1 active:scale-95 transition"
            >
              <ImagePlus className="w-3 h-3" />
              {uploadingImg ? '처리중' : '사진 선택'}
            </button>
            {coverUrl && (
              <button
                type="button"
                onClick={() => setCoverUrl('')}
                className="p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-rose-500"
                aria-label="기본 썸네일 사용"
                title="기본 썸네일 사용"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageSelect}
            className="hidden"
          />
        </div>

        <div className="flex-1 space-y-2.5 min-w-0">
          <div>
            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              작품 제목 *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="다큐멘터리, 공연, 전시 등 제목"
              className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              제작 / 감독 / 출연 (선택)
            </label>
            <input
              type="text"
              value={creator}
              onChange={(e) => setCreator(e.target.value)}
              placeholder="예: BBC, 예술의전당"
              className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            분류 / 장르
          </label>
          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
          >
            {DEFAULT_OTHER_GENRES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            감상 시작일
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
            플랫폼 / 장소 (선택)
          </label>
          <input
            type="text"
            value={publisher}
            onChange={(e) => setPublisher(e.target.value)}
            placeholder="예: 넷플릭스, 유튜브, 공연장"
            className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
          />
        </div>
        <div>
          <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            공개 / 관람 연도 (선택)
          </label>
          <input
            type="text"
            value={releaseDate}
            onChange={(e) => setReleaseDate(e.target.value)}
            placeholder="예: 2026"
            className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
          />
        </div>
      </div>

      <div>
        <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
          간단 소개 / 메모 (선택)
        </label>
        <textarea
          value={overview}
          onChange={(e) => setOverview(e.target.value)}
          rows={2}
          placeholder="작품에 대한 기본 설명이나 보게 된 계기"
          className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm resize-none"
        />
      </div>

      {!coverUrl.startsWith('data:') && (
        <div>
          <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            포스터 이미지 URL (선택 · 비우면 기본 썸네일 사용)
          </label>
          <input
            type="url"
            value={coverUrl}
            onChange={(e) => setCoverUrl(e.target.value)}
            placeholder="https://..."
            className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
          />
        </div>
      )}

      <button
        type="button"
        onClick={handleSave}
        className="w-full py-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 font-bold text-sm shadow-md active:scale-[0.99] transition flex items-center justify-center gap-2"
      >
        <Layers className="w-4 h-4" />
        감상 시작하기
      </button>
    </div>
  );
};
