'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { cn } from '@/lib/cn';
import { usePhotoGate } from './PhotoGate';

const RATIOS = {
  '4:3': '4 / 3',
  '3:2': '3 / 2',
  '1:1': '1 / 1',
  '16:9': '16 / 9',
  '16:10': '16 / 10',
  '4:5': '4 / 5',
} as const;
const FOCUS = {
  center: 'center',
  top: 'center top',
  bottom: 'center bottom',
  left: 'left center',
  right: 'right center',
} as const;

type Common = {
  ratio: keyof typeof RATIOS;
  focus?: keyof typeof FOCUS;
  className?: string;
};

type Photo = Common & {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  blurDataURL?: string;
  /**
   * Load only once the frame is within a short scroll of the screen. For long
   * lists of large photographs, where the browser's own lazy loading starts
   * several screens early.
   */
  whenNear?: boolean;
  specimen?: undefined;
};
type Specimen = Common & {
  /** Styleguide only. No page ships a placeholder. */
  specimen: string;
  src?: undefined;
  alt?: undefined;
};

export function PhotoFrame(props: Photo | Specimen) {
  const gate = usePhotoGate();
  const frame = useRef<HTMLDivElement>(null);
  const near = useNear(frame, props.specimen === undefined && !!props.whenNear && !props.priority);
  const open = gate && near;
  const style = { aspectRatio: RATIOS[props.ratio] };
  if (props.specimen !== undefined) {
    return (
      <div className={cn('photo-frame photo-frame--specimen', props.className)} style={style}>
        <span className="photo-frame__specimen">{props.specimen}</span>
      </div>
    );
  }
  if (!open && !props.priority) {
    // Held back until near the screen: the blurred preview, or the frame's own tone.
    const held = props.blurDataURL
      ? { ...style, backgroundImage: `url("${props.blurDataURL}")`, backgroundSize: 'cover' }
      : style;
    return (
      <div
        ref={frame}
        className={cn('photo-frame', props.className)}
        style={held}
        {...(props.alt ? { role: 'img', 'aria-label': props.alt } : {})}
      />
    );
  }
  return (
    <div className={cn('photo-frame', props.className)} style={style}>
      <Image
        src={props.src}
        alt={props.alt}
        fill
        sizes={props.sizes}
        priority={props.priority}
        placeholder={props.blurDataURL ? 'blur' : 'empty'}
        blurDataURL={props.blurDataURL}
        style={{ objectFit: 'cover', objectPosition: FOCUS[props.focus ?? 'center'] }}
      />
    </div>
  );
}

/** True once the element has come within 300px of the screen; always true when not asked for. */
function useNear(ref: RefObject<HTMLDivElement | null>, enabled: boolean): boolean {
  const [near, setNear] = useState(!enabled);
  useEffect(() => {
    if (!enabled || near) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '300px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, enabled, near]);
  return near;
}
