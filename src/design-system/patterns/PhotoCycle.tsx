'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { copy } from '@/content/copy';
import { PhotoFrame } from './PhotoFrame';

const INTERVAL_MS = 5200;

export type PhotoShot = {
  src: string;
  focus?: 'center' | 'top' | 'bottom' | 'left' | 'right';
};

const RATIO = {
  '4:3': '4 / 3',
  '3:2': '3 / 2',
  '1:1': '1 / 1',
  '16:9': '16 / 9',
  '16:10': '16 / 10',
  '4:5': '4 / 5',
} as const;

/** Cross-fades a stack of photographs. Stops on reduced motion. */
export function PhotoCycle({
  srcs,
  ratio,
  sizes,
  className,
  priority,
  interval = INTERVAL_MS,
}: {
  srcs: readonly (string | PhotoShot)[];
  ratio: keyof typeof RATIO;
  sizes: string;
  className?: string;
  priority?: boolean;
  interval?: number;
}) {
  const photos: PhotoShot[] = srcs
    .map((item) => (typeof item === 'string' ? { src: item } : item))
    .filter((item) => item.src);
  const signature = photos.map((p) => `${p.src}:${p.focus ?? 'c'}`).join('|');
  return (
    <PhotoCycleInner
      key={signature}
      photos={photos}
      ratio={ratio}
      sizes={sizes}
      className={className}
      priority={priority}
      interval={interval}
    />
  );
}

function PhotoCycleInner({
  photos,
  ratio,
  sizes,
  className,
  priority,
  interval,
}: {
  photos: PhotoShot[];
  ratio: keyof typeof RATIO;
  sizes: string;
  className?: string;
  priority?: boolean;
  interval: number;
}) {
  // `furthest` is the last photo allowed to load: the one showing and the next.
  // Later ones wait until the cycle reaches them, so a card costs two photos, not all.
  const [{ index, furthest }, setView] = useState({ index: 0, furthest: 1 });
  const setIndex = useCallback((pick: (n: number) => number) => {
    setView((v) => {
      const next = pick(v.index);
      return { index: next, furthest: Math.max(v.furthest, next + 1) };
    });
  }, []);
  const pauseUntil = useRef(0);

  const step = useCallback(
    (direction: 1 | -1) => {
      pauseUntil.current = Date.now() + interval * 2;
      setIndex((n) => (n + direction + photos.length) % photos.length);
    },
    [interval, photos.length, setIndex],
  );

  useEffect(() => {
    if (photos.length < 2) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    const id = window.setInterval(() => {
      if (Date.now() < pauseUntil.current) return;
      setIndex((n) => (n + 1) % photos.length);
    }, interval);
    return () => window.clearInterval(id);
  }, [photos.length, interval, setIndex]);

  if (photos.length === 0) return null;
  if (photos.length === 1) {
    const shot = photos[0]!;
    return (
      <PhotoFrame
        ratio={ratio}
        src={shot.src}
        alt=""
        sizes={sizes}
        focus={shot.focus}
        priority={priority}
        className={className}
      />
    );
  }

  return (
    <div
      className={`photo-cycle ${className ?? ''}`}
      style={{ aspectRatio: RATIO[ratio] }}
      data-photo-count={photos.length}
    >
      {photos.map((shot, i) =>
        i > furthest ? (
          <div
            key={`${shot.src}-${shot.focus ?? 'center'}`}
            className="photo-frame photo-cycle__frame"
            style={{ aspectRatio: RATIO[ratio] }}
          />
        ) : (
          <PhotoFrame
            key={`${shot.src}-${shot.focus ?? 'center'}`}
            ratio={ratio}
            src={shot.src}
            alt=""
            sizes={sizes}
            focus={shot.focus}
            priority={priority && i === 0}
            className={i === index ? 'photo-cycle__frame is-on' : 'photo-cycle__frame'}
          />
        ),
      )}
      <div className="photo-cycle__nav">
        <button
          type="button"
          className="photo-cycle__btn"
          aria-label={copy.shell.scrollBack}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            step(-1);
          }}
        >
          <CaretLeft size={16} weight="bold" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="photo-cycle__btn"
          aria-label={copy.shell.scrollForward}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            step(1);
          }}
        >
          <CaretRight size={16} weight="bold" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
