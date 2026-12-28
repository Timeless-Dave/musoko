'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { copy } from '@/content/copy';
import { GatewayError } from '@/data/ports';
import { Button, Field } from '@/design-system/primitives';
import { PhotoFrame } from '@/design-system/patterns';
import type { ImageRef } from '@/domain/types';
import { words as codeWords } from './errors';
import { useSavePhoto } from './hooks';

const words = copy.dashboard.photos;

export interface PhotoFieldProps {
  id: string;
  legend: string;
  hint: string;
  photos: ImageRef[];
  /** 1 for a listing; a few for a farm. */
  max: number;
  /** What a new photo is described as until the farmer says otherwise. */
  defaultAlt: string;
  /** Photos already saved on the farm: letting go of one here takes effect on save, not before. */
  saved: ReadonlySet<string>;
  onChange(photos: ImageRef[]): void;
  /** True while a photo is being prepared, so the form can hold its save. */
  onBusyChange(busy: boolean): void;
  error?: string;
}

/**
 * Photos for a listing or a farm. Picking one shrinks and stores it straight
 * away, so the form shows it at once; buyers see it only after the form is
 * saved. The camera's hidden details, location included, never reach Musoko.
 */
export function PhotoField({ id, legend, hint, photos, max, defaultAlt, saved, onChange, onBusyChange, error }: PhotoFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const save = useSavePhoto();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // The photos as they are when an upload finishes, which may be after other changes.
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);

  useEffect(() => onBusyChange(busy), [busy, onBusyChange]);

  const single = max === 1;
  const room = single ? 1 : max - photos.length;

  async function picked(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])].slice(0, Math.max(room, 0));
    event.target.value = '';
    if (files.length === 0) return;
    setBusy(true);
    setFailure(null);
    setStatus(words.preparing);
    const added: ImageRef[] = [];
    try {
      for (const file of files) added.push(await save.upload(file, defaultAlt));
      const before = latest.current;
      if (single) {
        const replaced = before[0];
        if (replaced && !saved.has(replaced.src)) save.discard(replaced);
        onChange(added.slice(0, 1));
      } else {
        onChange([...before, ...added].slice(0, max));
      }
      setStatus(words.ready);
    } catch (error) {
      for (const photo of added) save.discard(photo);
      setStatus(null);
      setFailure(problemWords(error));
    } finally {
      setBusy(false);
    }
  }

  function remove(index: number) {
    const photo = photos[index];
    if (!photo) return;
    if (!saved.has(photo.src)) save.discard(photo);
    onChange(photos.filter((_, i) => i !== index));
    setStatus(words.removed);
  }

  function lead(index: number) {
    const photo = photos[index];
    if (!photo) return;
    onChange([photo, ...photos.filter((_, i) => i !== index)]);
  }

  function describe(index: number, alt: string) {
    onChange(photos.map((p, i) => (i === index ? { ...p, alt } : p)));
  }

  const shownError = failure ?? error ?? null;
  const hintId = `${id}-hint`;

  return (
    <fieldset className="choice-group photo-field" aria-describedby={hintId}>
      <legend className="choice-group__legend">{legend}</legend>
      <p id={hintId} className="field__hint">
        {hint}
      </p>

      {photos.length > 0 ? (
        <ol className="photo-field__list">
          {photos.map((photo, index) => (
            <li key={photo.src} className="photo-field__item">
              <div className="photo-field__thumb">
                <PhotoFrame ratio="4:3" src={photo.src} alt="" sizes="(min-width: 40rem) 12rem, 40vw" />
                {!single && index === 0 ? <span className="photo-field__first">{words.first}</span> : null}
              </div>
              <div className="photo-field__detail">
                <Field
                  label={single ? words.alt : words.altFor(index + 1)}
                  hint={index === 0 ? words.altHint : undefined}
                  value={photo.alt}
                  maxLength={160}
                  onChange={(e) => describe(index, e.target.value)}
                />
                <div className="photo-field__actions">
                  {!single && index > 0 ? (
                    <Button variant="link" aria-label={words.makeFirstNamed(index + 1)} onClick={() => lead(index)}>
                      {words.makeFirst}
                    </Button>
                  ) : null}
                  <Button variant="link" aria-label={single ? undefined : words.removeNamed(index + 1)} onClick={() => remove(index)}>
                    {words.remove}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      <input
        ref={input}
        id={`${id}-file`}
        type="file"
        accept="image/*"
        multiple={!single}
        hidden
        onChange={(e) => void picked(e)}
        data-testid={`${id}-file`}
      />
      {room > 0 ? (
        <div>
          <Button variant="secondary" loading={busy} loadingLabel={words.preparing} onClick={() => input.current?.click()}>
            {single && photos.length > 0 ? words.replace : photos.length > 0 ? words.chooseAnother : words.choose}
          </Button>
        </div>
      ) : (
        <p className="dash-note">{words.full(max)}</p>
      )}
      <p className="dash-note">{words.privacy}</p>
      <p role="status" className="dash-status">
        {busy ? null : status}
      </p>
      {shownError ? (
        <p role="alert" className="dash-error">
          {shownError}
        </p>
      ) : null}
    </fieldset>
  );
}

function problemWords(error: unknown): string {
  if (error instanceof GatewayError) {
    if (error.code === 'rate_limited') return words.tooFast;
    const code = error.detail.fields?.photo;
    if (code) return codeWords(code, words.failed);
  }
  return words.failed;
}

/** The first photo error a rejected save named, whatever its index. */
export function photoError(errors: Record<string, string>, field: 'photo' | 'photos'): string | undefined {
  return Object.entries(errors).find(([key]) => key === field || key.startsWith(`${field}.`))?.[1];
}
