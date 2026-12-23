import type { ReactNode } from 'react';
import { PhotoFrame } from '@/design-system/patterns';
import { Section } from '@/design-system/primitives';

/**
 * Sign-in, sign-up and onboarding: the form on the left, a photograph of the
 * land on the right from 1024px. On a phone, the form alone.
 */
export function AuthFrame({ children, photo = true }: { children: ReactNode; photo?: boolean }) {
  return (
    <Section pad="none">
      <div className="auth-frame" data-photo={photo || undefined}>
        <div className="auth-frame__form">{children}</div>
        {photo ? (
          <div className="auth-frame__photo">
            <PhotoFrame
              ratio="4:5"
              src="/images/farms/carrots-in-hands.jpg"
              alt="Two gloved hands holding a bunch of freshly pulled carrots over a field."
              sizes="(min-width: 64rem) 40vw, 0px"
              priority
            />
          </div>
        ) : null}
      </div>
    </Section>
  );
}
