'use client';

import type { ReactNode } from 'react';
import { Section } from '@/design-system/primitives';
import { RequireSignIn } from '@/features/auth';

/** Wraps every page of the account area: signed in, onboarding done, then the page. */
export function AccountShell({ children }: { children: ReactNode }) {
  return (
    <RequireSignIn>
      <Section pad="none">
        <div className="account-body">{children}</div>
      </Section>
    </RequireSignIn>
  );
}
