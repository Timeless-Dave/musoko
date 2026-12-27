'use client';

import { copy } from '@/content/copy';
import { useDataSource } from '../useDataSource';

/**
 * Shown only after a visitor chose the demo at /demo. The live site has no
 * demo chrome. A plain link, not a client route: leaving needs a full load so
 * every screen switches back to live data together.
 */
export function DemoBar() {
  const source = useDataSource();
  if (source !== 'demo') return null;
  return (
    <div className="demo-bar" role="region" aria-label={copy.demoMode.leave}>
      <p className="demo-bar__line">
        <span className="demo-bar__text">{copy.demoMode.bar}</span>
        <a className="demo-bar__leave" href="/demo/leave">
          {copy.demoMode.leave}
        </a>
      </p>
    </div>
  );
}
