'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense } from 'react';
import { ChartLineUp, EnvelopeSimple, GearSix, Lifebuoy, Plant, SquaresFour } from '@phosphor-icons/react';
import { copy } from '@/content/copy';
import { unreadCount } from '@/domain/support';
import { useSession } from '@/features/auth';
import { useMounted } from '@/lib/useMounted';
import { useInbox } from './hooks';

const words = copy.account.nav;

interface NavLink {
  href: string;
  label: string;
  icon: typeof SquaresFour;
  count: number;
}

function useLinks(): NavLink[] {
  // The query cache may be filled before these links hydrate. Until mounted,
  // render what the server rendered: no session and no inbox.
  const mounted = useMounted();
  const sessionQuery = useSession();
  const inboxQuery = useInbox();
  const session = mounted ? sessionQuery.data : undefined;
  const inbox = mounted ? inboxQuery.data : undefined;
  const unread = inbox ? unreadCount(inbox) : 0;
  const links: NavLink[] = [
    { href: '/account', label: words.overview, icon: SquaresFour, count: 0 },
    { href: '/account/inbox', label: words.inbox, icon: EnvelopeSimple, count: unread },
    { href: '/account/support', label: words.support, icon: Lifebuoy, count: 0 },
    { href: '/account/settings', label: words.settings, icon: GearSix, count: 0 },
  ];
  if (session?.role === 'farmer') links.push({ href: session.farmerProfileId ? '/dashboard' : '/join', label: words.farm, icon: Plant, count: 0 });
  if (session?.role === 'administrator') links.push({ href: '/admin', label: words.admin, icon: ChartLineUp, count: 0 });
  return links;
}

const isCurrent = (pathname: string | null, href: string) =>
  href === '/account' ? pathname === '/account' : Boolean(pathname?.startsWith(href));

function Count({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <>
      <span className="side-nav__badge" aria-hidden="true">
        {n}
      </span>
      <span className="visually-hidden">({copy.account.unread(n)})</span>
    </>
  );
}

function AsideLinks() {
  const pathname = usePathname();
  const links = useLinks();
  return (
    <div className="side-nav__group">
      <p className="side-nav__heading">{words.label}</p>
      <ul>
        {links.map(({ href, label, icon: Icon, count }) => (
          <li key={href}>
            <Link href={href} className="side-nav__link" aria-current={isCurrent(pathname, href) ? 'page' : undefined}>
              <Icon size={22} weight="regular" aria-hidden="true" />
              <span>{label}</span>
              <Count n={count} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Fixed sidebar from 1024px, the same frame as the farmer and administrator areas. */
export function AccountAside() {
  return (
    <aside className="app-sidebar role-sidebar">
      <nav className="side-nav" aria-label={words.label}>
        <Suspense fallback={null}>
          <AsideLinks />
        </Suspense>
      </nav>
    </aside>
  );
}

function MobileLinks() {
  const pathname = usePathname();
  const links = useLinks();
  return (
    <nav className="admin-nav admin-nav--mobile" aria-label={words.label}>
      <ul>
        {links.map(({ href, label, count }) => (
          <li key={href}>
            <Link href={href} aria-current={isCurrent(pathname, href) ? 'page' : undefined}>
              {label}
              {count > 0 ? ` (${count})` : ''}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Horizontal links above the page on phones. */
export function AccountMobileNav() {
  return (
    <Suspense fallback={null}>
      <MobileLinks />
    </Suspense>
  );
}
