'use client';

import type { ElementType, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Every page section. It sets the tone (ground or inverse) and the page container. */
export function Section({
  tone = 'ground',
  as: Tag = 'section',
  pad = 'default',
  contained = true,
  className,
  children,
  ...rest
}: {
  tone?: 'ground' | 'inverse';
  as?: ElementType;
  pad?: 'default' | 'tight' | 'none';
  contained?: boolean;
  className?: string;
  children?: ReactNode;
  id?: string;
  'aria-labelledby'?: string;
  'aria-label'?: string;
}) {
  return (
    <Tag data-tone={tone} className={cn('section', `section--pad-${pad}`, className)} {...rest}>
      {contained ? <div className="container">{children}</div> : children}
    </Tag>
  );
}
