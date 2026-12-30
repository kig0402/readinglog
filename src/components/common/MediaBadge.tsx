import React from 'react';
import { BookOpen, Film, Layers, Tv } from 'lucide-react';
import { MediaType } from '../../types/reading';
import { getMediaLabel } from '../../utils/readingUtils';

export const MediaIcon: React.FC<{ mediaType: MediaType; className?: string }> = ({
  mediaType,
  className = 'w-3.5 h-3.5',
}) => {
  switch (mediaType) {
    case 'movie':
      return <Film className={className} />;
    case 'drama':
      return <Tv className={className} />;
    case 'other':
      return <Layers className={className} />;
    case 'book':
    default:
      return <BookOpen className={className} />;
  }
};

const MEDIA_BADGE_CLASSES: Record<MediaType, string> = {
  book: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200',
  movie: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  drama: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  other: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
};

const MEDIA_OVERLAY_BADGE_CLASSES: Record<MediaType, string> = {
  book: 'bg-zinc-900/80 text-white',
  movie: 'bg-rose-600/90 text-white',
  drama: 'bg-violet-600/90 text-white',
  other: 'bg-teal-600/90 text-white',
};

export const MediaBadge: React.FC<{
  mediaType: MediaType;
  variant?: 'pill' | 'overlay';
  className?: string;
}> = ({ mediaType, variant = 'pill', className = '' }) => {
  const tone =
    variant === 'overlay' ? MEDIA_OVERLAY_BADGE_CLASSES[mediaType] : MEDIA_BADGE_CLASSES[mediaType];
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-bold leading-none whitespace-nowrap ${
        variant === 'overlay'
          ? 'text-[9px] px-1.5 py-0.5 rounded-md shadow-sm backdrop-blur-[2px]'
          : 'text-[10px] px-2 py-0.5 rounded-full'
      } ${tone} ${className}`}
    >
      <MediaIcon mediaType={mediaType} className={variant === 'overlay' ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
      {getMediaLabel(mediaType)}
    </span>
  );
};
