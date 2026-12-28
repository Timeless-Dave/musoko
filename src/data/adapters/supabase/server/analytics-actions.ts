'use server';

import { runRecordPreviewOpen, runRecordSearch } from './analytics-runner';

/** Counting never answers with anything a visitor could use: success or not, the result is empty. */
export async function recordSearchAction(input: unknown): Promise<void> {
  await runRecordSearch(input).catch(() => undefined);
}

export async function recordPreviewOpenAction(input: unknown): Promise<void> {
  await runRecordPreviewOpen(input).catch(() => undefined);
}
