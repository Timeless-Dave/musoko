'use client';

import { copy } from '@/content/copy';
import { useDataSource } from '@/features/shell';

/** Where accounts are kept, said only when they are not on Musoko's account service. */
export function AccountsNote({ showSignIns = false }: { showSignIns?: boolean }) {
  const source = useDataSource();
  if (source === 'live') return null;
  if (source === 'local') return <p className="auth-note">{copy.auth.localNote}</p>;
  return (
    <div className="auth-note">
      <p>{copy.auth.demoNote}</p>
      {showSignIns ? (
        <>
          <p className="auth-note__title">{copy.demoMode.signInsTitle}</p>
          <dl className="auth-note__sign-ins">
            {copy.demoMode.signIns.map((s) => (
              <div key={s.email}>
                <dt>{s.label}</dt>
                <dd>
                  {s.email} / {s.password}
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
    </div>
  );
}
