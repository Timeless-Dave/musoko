'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DropdownMenu } from 'radix-ui';
import { EnvelopeSimple } from '@phosphor-icons/react';
import { copy } from '@/content/copy';
import { unreadCount } from '@/domain/support';
import { Button } from '@/design-system/primitives';
import { useSession, useSignOut } from '@/features/auth';
import { useMounted } from '@/lib/useMounted';
import { useInbox } from './hooks';

const nav = copy.account.nav;

/**
 * The header's account corner. Signed out: one "Sign in" button. Signed in:
 * the inbox with its unread count, and a menu to the person's own interface.
 */
export function AccountMenu() {
  const mounted = useMounted();
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const { data: inbox } = useInbox();
  const signOut = useSignOut();

  if (!mounted || isPending) return <span className="account-menu__placeholder" aria-hidden="true" />;
  if (!session) {
    return (
      <Button href="/login" variant="secondary" className="account-menu__sign-in">
        {copy.auth.signIn}
      </Button>
    );
  }

  const unread = inbox ? unreadCount(inbox) : 0;
  const initial = session.user.displayName.trim().charAt(0).toUpperCase() || '?';
  const home =
    session.role === 'administrator'
      ? { href: '/admin', label: nav.admin }
      : session.role === 'farmer'
        ? { href: session.farmerProfileId ? '/dashboard' : '/join', label: nav.farm }
        : { href: '/account', label: nav.overview };

  return (
    <div className="account-menu">
      <Link
        href="/account/inbox"
        className="icon-button account-menu__inbox"
        aria-label={unread > 0 ? `${nav.inbox}, ${copy.account.unread(unread)}` : nav.inbox}
      >
        <EnvelopeSimple size={24} weight="regular" aria-hidden="true" />
        {unread > 0 ? (
          <span className="account-menu__count" aria-hidden="true">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </Link>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className="account-menu__trigger" aria-label={`${nav.label}: ${session.user.displayName}`}>
          <span aria-hidden="true">{initial}</span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="account-menu__content" align="end" sideOffset={8}>
            <div className="account-menu__who">
              <span className="account-menu__name">{session.user.displayName}</span>
              <span className="account-menu__type">{copy.accountTypes[session.accountType ?? 'none']}</span>
            </div>
            <DropdownMenu.Separator className="account-menu__rule" />
            <DropdownMenu.Item className="account-menu__item" onSelect={() => router.push(home.href)}>
              {home.label}
            </DropdownMenu.Item>
            {session.role !== 'buyer' ? (
              <DropdownMenu.Item className="account-menu__item" onSelect={() => router.push('/account')}>
                {nav.label}
              </DropdownMenu.Item>
            ) : null}
            <DropdownMenu.Item className="account-menu__item" onSelect={() => router.push('/account/inbox')}>
              {nav.inbox}
              {unread > 0 ? ` (${unread})` : ''}
            </DropdownMenu.Item>
            <DropdownMenu.Item className="account-menu__item" onSelect={() => router.push('/account/support')}>
              {nav.support}
            </DropdownMenu.Item>
            <DropdownMenu.Item className="account-menu__item" onSelect={() => router.push('/account/settings')}>
              {nav.settings}
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="account-menu__rule" />
            <DropdownMenu.Item
              className="account-menu__item"
              onSelect={() => {
                void signOut.mutateAsync().then(() => router.push('/'));
              }}
            >
              {copy.auth.signOut}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
