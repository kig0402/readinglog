import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { BookType } from '../../types/reading';

interface BookCoverProps {
  coverUrl?: string;
  title: string;
  type?: BookType;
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
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  if (coverUrl && !imgError) {
    return (
      <img
        src={coverUrl}
        alt={title}
        loading="lazy"
        onError={() => setImgError(true)}
        className={`${SIZE_CLASSES[size]} object-cover shrink-0 shadow-sm border border-stone-200/70 dark:border-zinc-700/60 bg-stone-100 dark:bg-zinc-800 ${className}`}
      />
    );
  }

  const gradient =
    type === 'literature'
      ? 'from-emerald-700 via-emerald-800 to-teal-900'
      : 'from-slate-700 via-indigo-900 to-slate-900';

  return (
    <div
      className={`${SIZE_CLASSES[size]} shrink-0 bg-gradient-to-br ${gradient} text-white/95 p-2 flex flex-col justify-between shadow-sm border border-white/10 ${className}`}
    >
      <BookOpen className="w-4 h-4 opacity-70" />
      <span className="text-[10px] leading-tight font-semibold line-clamp-3 break-keep">
        {title}
      </span>
    </div>
  );
};
