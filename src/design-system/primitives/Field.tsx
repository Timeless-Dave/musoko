'use client';

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { Eye, EyeSlash, WarningCircle } from '@phosphor-icons/react';
import { copy } from '@/content/copy';
import { cn } from '@/lib/cn';

interface FieldFrameProps {
  label: string;
  /** Marks the label "(optional)". Required fields carry no marker. */
  optionalLabel?: string;
  hint?: string;
  /** A sentence in words. No colour carries it. */
  error?: string;
}

/** Label, hint, control, error. Shared by Field and Select. */
export function FieldFrame({
  id,
  label,
  optionalLabel,
  hint,
  error,
  children,
}: FieldFrameProps & { id: string; children: (ids: { describedBy?: string }) => ReactNode }) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
        {optionalLabel ? <span className="field__optional"> ({optionalLabel})</span> : null}
      </label>
      {hint ? (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {children({ describedBy })}
      {error ? (
        <p className="field__error" id={errorId}>
          <WarningCircle size={20} weight="fill" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

type InputProps = FieldFrameProps & { multiline?: false; ref?: Ref<HTMLInputElement> } & Omit<
    ComponentProps<'input'>,
    'ref' | 'placeholder'
  >;
type TextAreaProps = FieldFrameProps & { multiline: true; ref?: Ref<HTMLTextAreaElement> } & Omit<
    ComponentProps<'textarea'>,
    'ref' | 'placeholder'
  >;

/** Labels are always visible and placeholders are not allowed. */
export function Field(props: InputProps | TextAreaProps) {
  const autoId = useId();
  const { label, optionalLabel, hint, error, multiline, className, ...rest } = props;
  const id = rest.id ?? autoId;
  return (
    <FieldFrame id={id} label={label} optionalLabel={optionalLabel} hint={hint} error={error}>
      {({ describedBy }) =>
        multiline ? (
          <textarea
            {...(rest as ComponentProps<'textarea'>)}
            id={id}
            className={cn('control', 'control--area', className)}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
          />
        ) : (
          <input
            {...(rest as ComponentProps<'input'>)}
            id={id}
            className={cn('control', className)}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
          />
        )
      }
    </FieldFrame>
  );
}

type PasswordFieldProps = FieldFrameProps & { ref?: Ref<HTMLInputElement> } & Omit<ComponentProps<'input'>, 'ref' | 'placeholder' | 'type'>;

/**
 * A password field with an eye button inside it that shows what was typed and
 * hides it again. The button says what it will do next, and the password goes
 * back to hidden when the form is sent so the browser never stores it shown.
 */
export function PasswordField(props: PasswordFieldProps) {
  const autoId = useId();
  const [shown, setShown] = useState(false);
  const { label, optionalLabel, hint, error, className, ref, ...rest } = props;
  const id = rest.id ?? autoId;
  const input = useRef<HTMLInputElement | null>(null);
  // However the form is sent (button or Enter), the password is hidden first.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const hide = () => setShown(false);
    form.addEventListener('submit', hide, { capture: true });
    return () => form.removeEventListener('submit', hide, { capture: true });
  }, []);
  const setRef = (node: HTMLInputElement | null) => {
    input.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  };
  const toggleLabel = shown ? copy.auth.hidePassword : copy.auth.showPassword;
  return (
    <FieldFrame id={id} label={label} optionalLabel={optionalLabel} hint={hint} error={error}>
      {({ describedBy }) => (
        <div className="control-wrap">
          <input
            {...rest}
            ref={setRef}
            id={id}
            type={shown ? 'text' : 'password'}
            className={cn('control', 'control--with-action', className)}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <button
            type="button"
            className="control-action"
            aria-label={toggleLabel}
            aria-controls={id}
            aria-pressed={shown}
            title={toggleLabel}
            onClick={() => setShown((v) => !v)}
          >
            {shown ? <EyeSlash size={22} aria-hidden="true" /> : <Eye size={22} aria-hidden="true" />}
          </button>
        </div>
      )}
    </FieldFrame>
  );
}
