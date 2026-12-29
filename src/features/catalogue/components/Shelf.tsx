'use client';

import Link from 'next/link';
import { Children, isValidElement, useEffect, useState, type ReactNode, type RefObject } from 'react';
import { PhotoGate } from '@/design-system/patterns';
import { useRowScroller } from '../useRowScroller';
import { ScrollButtons } from './ScrollButtons';

/**
 * A titled row that scrolls sideways, with "See all" and prev and next buttons
 * at its head. Titles name a place or a season, never a promotion.
 */
export function Shelf({
  id,
  title,
  hint,
  more,
  size = 'product',
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  more?: { href: string; label: string };
  size?: 'product' | 'wide';
  children: ReactNode;
}) {
  const { ref, back, forward, step } = useRowScroller<HTMLUListElement>();
  const rowId = `${id}-row`;
  const items = Children.toArray(children);
  const seen = useSeenItems(ref, items.length);
  return (
    <div className="shelf">
      <div className="shelf__head">
        <div className="shelf__titles">
          <h2 id={id} className="shelf__title">
            {title}
          </h2>
          {hint ? <p className="shelf__hint">{hint}</p> : null}
        </div>
        <div className="shelf__controls">
          {more ? (
            <Link href={more.href} className="shelf__more">
              {more.label}
            </Link>
          ) : null}
          <ScrollButtons
            className="shelf__controls-scroll"
            back={back}
            forward={forward}
            onStep={step}
            controls={rowId}
          />
        </div>
      </div>
      <div className="shelf__track">
        <ul ref={ref} id={rowId} className={`shelf__row shelf__row--${size}`} aria-labelledby={id}>
          {items.map((item, i) => (
            // A card's photo loads once the card, or the one before it, has been on screen.
            <PhotoGate key={isValidElement(item) && item.key != null ? item.key : i} open={seen.has(i) || seen.has(i - 1)}>
              {item}
            </PhotoGate>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Which items of the row have come near the screen so far. The row clips the
 * cards beside it, so only what a person can see, or is about to scroll down
 * to, counts. Once seen, an item stays seen.
 */
function useSeenItems(ref: RefObject<HTMLUListElement | null>, count: number): ReadonlySet<number> {
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set());
  useEffect(() => {
    const row = ref.current;
    if (!row || count === 0) return;
    const cells = Array.from(row.children);
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(new Set(cells.map((_, i) => i)));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const found = entries.filter((e) => e.isIntersecting).map((e) => cells.indexOf(e.target));
        if (!found.length) return;
        setSeen((prev) => (found.every((i) => prev.has(i)) ? prev : new Set([...prev, ...found])));
      },
      { rootMargin: '300px 0px' },
    );
    cells.forEach((cell) => observer.observe(cell));
    return () => observer.disconnect();
  }, [ref, count]);
  return seen;
}
