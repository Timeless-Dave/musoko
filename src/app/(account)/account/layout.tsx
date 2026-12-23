import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { copy } from '@/content/copy';
import { AccountAside, AccountMobileNav } from '@/features/account';

// A signed-in area: nothing here belongs in search results.
export const metadata: Metadata = {
  title: { default: copy.account.nav.label, template: `%s | ${copy.brand.name}` },
  robots: { index: false, follow: false },
};

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app-frame">
      <AccountAside />
      <div className="app-frame__main role-frame__main">
        <AccountMobileNav />
        {children}
      </div>
    </div>
  );
}
