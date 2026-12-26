import React from 'react';
import { Star } from 'lucide-react';

interface StarRatingInputProps {
  value: number | null;
  onChange: (rating: number | null) => void;
  allowClear?: boolean;
}

export const StarRatingInput: React.FC<StarRatingInputProps> = ({
  value,
  onChange,
  allowClear = false,
}) => {
  const steps = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((starIndex) => {
            const current = value ?? 0;
            const full = current >= starIndex;
            const half = !full && current >= starIndex - 0.5;
            return (
              <div key={starIndex} className="relative w-8 h-8">
                {/* Visual star */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <Star
                    className={`w-7 h-7 transition ${
                      full
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-stone-300 dark:text-zinc-700'
                    }`}
                  />
                  {half && (
                    <div className="absolute inset-0 flex items-center justify-center overflow-hidden [clip-path:inset(0_50%_0_0)]">
                      <Star className="w-7 h-7 fill-amber-400 text-amber-400" />
                    </div>
                  )}
                </div>
                {/* Left half hit target (-0.5) */}
                <button
                  type="button"
                  onClick={() => onChange(starIndex - 0.5)}
                  className="absolute inset-y-0 left-0 w-1/2 z-10"
                  aria-label={`${starIndex - 0.5}점`}
                />
                {/* Right half hit target (full) */}
                <button
                  type="button"
                  onClick={() => onChange(starIndex)}
                  className="absolute inset-y-0 right-0 w-1/2 z-10"
                  aria-label={`${starIndex}점`}
                />
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {value != null ? `${value.toFixed(1)}점` : '미부여'}
          </span>
          {allowClear && value != null && (
            <button
              type="button"
              onClick={() => onChange(null)}
              className="text-xs px-2 py-1 rounded-lg bg-stone-200/80 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300"
            >
              초기화
            </button>
          )}
        </div>
      </div>

      {/* Quick 0.5-step fine slider */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
        {steps.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onChange(s)}
            className={`shrink-0 px-2 py-1 rounded-lg text-xs font-medium tabular-nums transition ${
              value === s
                ? 'bg-amber-500 text-white shadow-sm'
                : 'bg-stone-100 dark:bg-zinc-800/90 text-stone-600 dark:text-zinc-400'
            }`}
          >
            {s.toFixed(1)}
          </button>
        ))}
      </div>
    </div>
  );
};

export const StarRatingBadge: React.FC<{ rating: number | null }> = ({ rating }) => {
  if (rating == null) return null;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
      {rating.toFixed(1)}
    </span>
  );
};

export const StarRatingRow: React.FC<{ rating: number | null; size?: 'xs' | 'sm' }> = ({
  rating,
  size = 'xs',
}) => {
  const value = rating ?? 0;
  const iconCls = size === 'sm' ? 'w-4 h-4' : 'w-3 h-3';
  const wrapCls = size === 'sm' ? 'w-4 h-4' : 'w-3 h-3';
  return (
    <div className="flex items-center gap-[1px]" aria-label={rating != null ? `${rating.toFixed(1)}점` : '별점 없음'}>
      {[1, 2, 3, 4, 5].map((idx) => {
        const full = value >= idx;
        const half = !full && value >= idx - 0.5;
        return (
          <div key={idx} className={`relative ${wrapCls} shrink-0`}>
            <Star
              className={`${iconCls} ${
                full ? 'fill-amber-400 text-amber-400' : 'fill-stone-200 text-stone-200 dark:fill-zinc-700 dark:text-zinc-700'
              }`}
            />
            {half && (
              <div className="absolute inset-0 overflow-hidden [clip-path:inset(0_50%_0_0)]">
                <Star className={`${iconCls} fill-amber-400 text-amber-400`} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
