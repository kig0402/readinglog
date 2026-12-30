import React, { useEffect, useState } from 'react';
import { BookType, MediaType } from '../../types/reading';
import { MediaIcon } from './MediaBadge';

interface BookCoverProps {
  coverUrl?: string;
  title: string;
  type?: BookType;
  mediaType?: MediaType;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BookCoverProps['size']>, string> = {
  xs: 'w-10 h-14 rounded-md',
  sm: 'w-14 h-20 rounded-lg',
  md: 'w-20 h-28 rounded-xl',
  lg: 'w-24 h-36 rounded-xl',
};

export const BookCover: React.FC<BookCoverProps> = ({
  coverUrl,
  title,
  type = 'literature',
  mediaType = 'book',
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [coverUrl]);

  if (coverUrl && !imgError) {
    return (
      <img
        src={coverUrl}
        alt={title}
        loading="lazy"
        onError={() => setImgError(true)}
        className={`${SIZE_CLASSES[size]} object-cover shrink-0 shadow-sm border border-zinc-200/70 dark:border-zinc-700/60 bg-zinc-100 dark:bg-zinc-800 ${className}`}
      />
    );
  }

  const gradient =
    mediaType === 'movie'
      ? 'from-rose-700 via-rose-900 to-zinc-900'
      : mediaType === 'drama'
        ? 'from-violet-700 via-purple-900 to-slate-900'
        : mediaType === 'other'
          ? 'from-teal-700 via-cyan-900 to-slate-900'
          : type === 'literature'
            ? 'from-emerald-700 via-emerald-800 to-teal-900'
            : 'from-slate-700 via-indigo-900 to-slate-900';

  return (
    <div
      className={`${SIZE_CLASSES[size]} shrink-0 bg-gradient-to-br ${gradient} text-white/95 p-2 flex flex-col justify-between shadow-sm border border-white/10 ${className}`}
    >
      <MediaIcon mediaType={mediaType} className="w-4 h-4 opacity-75" />
      <span className="text-[10px] leading-tight font-semibold line-clamp-3 break-keep">
        {title}
      </span>
    </div>
  );
};
