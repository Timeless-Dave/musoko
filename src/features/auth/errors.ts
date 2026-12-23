import { copy } from '@/content/copy';
import { GatewayError } from '@/data/ports';

const WORDS: Record<string, string> = copy.accountErrors;

/** Field name to sentence, from a rejected call. Unknown codes read as "try again". */
export function accountFieldWords(error: unknown): Record<string, string> {
  if (!(error instanceof GatewayError) || !error.detail.fields) return {};
  return Object.fromEntries(Object.entries(error.detail.fields).map(([field, code]) => [field, WORDS[code] ?? copy.auth.failed]));
}

/** One sentence when the failure was not about a field the form shows. */
export function accountFailure(error: unknown, shownFields: readonly string[]): string | null {
  if (error === null || error === undefined) return null;
  const fields = accountFieldWords(error);
  const keys = Object.keys(fields);
  if (keys.length > 0 && keys.every((k) => shownFields.includes(k))) return null;
  const other = keys.find((k) => !shownFields.includes(k));
  return other ? fields[other]! : copy.auth.failed;
}
