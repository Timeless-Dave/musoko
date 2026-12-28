import 'server-only';
import { asId, type UserId } from '@/domain/types';
import { createDemoInquiries } from '../../demo/inquiries';
import { GatewayError } from '../../../ports/errors';
import type { NotificationService } from '../../../ports/notifications';
import { serviceClient } from './clients';
import { applyWrites, load, loadFarmSnapshot, plannedWrites, type FarmSnapshot } from './farm-store';
import { snapshotRuntime } from './farmer-runner';
import { sweepUnusedPhotos } from './photo-runner';
import type { MappedTable } from './tables';

/** What one run did. Counts only: nothing about who. */
export interface DailyJobsResult {
  reminders: number;
  closedUnanswered: number;
  closedAfterResponse: number;
  buyerContactsDeleted: number;
  searchEventsRolledUp: number;
  /** Photos uploaded more than a day ago that nothing shows. */
  photosSwept: number;
}

const JOB_TABLES: readonly MappedTable[] = ['inquiries', 'inquiry_buyer_contacts', 'search_events', 'aggregate_counts', 'inbox_messages'];
const notSentYet: NotificationService = { send: async () => ({ id: 'not-sent', accepted: false }) };

/**
 * The scheduled rules on the live service, run once a day by the cron route:
 * reminders to farmers, closing inquiries that waited too long, deleting
 * buyer contacts once the retention period is over (DPRIV-2), and rolling raw
 * searches up into counts. The same rules as the demo; the periods come from
 * settings.
 */
export async function runDailyJobs(): Promise<DailyJobsResult> {
  const service = serviceClient();
  const base = await loadFarmSnapshot(service, asId<UserId>('__nobody__'));
  const [inquiries, searches, counts] = await Promise.all([load(service, 'inquiries'), load(service, 'search_events'), load(service, 'aggregate_counts')]);
  const ids = { in: ['inquiry_id', inquiries.map((i) => i.id as string)] as [string, string[]] };
  const [contacts, outcomes] = await Promise.all([load(service, 'inquiry_buyer_contacts', ids), load(service, 'inquiry_outcomes', ids)]);
  const snapshot: FarmSnapshot = {
    ...base,
    db: { ...base.db, inquiries, inquiry_buyer_contacts: contacts, inquiry_outcomes: outcomes, search_events: searches, aggregate_counts: counts },
  };

  const runtime = snapshotRuntime(snapshot, new Date());
  const events = await createDemoInquiries(runtime, notSentYet).runJobs();
  const after = runtime.latest();
  const writes = plannedWrites(snapshot, after, null, { allowAccount: false, tables: JOB_TABLES, service: true });
  // The job only ever removes a buyer's contact, never writes one.
  if (writes.some((w) => w.table === 'inquiry_buyer_contacts' && w.upserts.length > 0)) {
    throw new GatewayError('forbidden', 'The scheduled job tried to write a buyer contact.');
  }
  await applyWrites(service, writes);

  const photosSwept = await sweepUnusedPhotos(service, new Date());

  const count = (kind: string) => events.filter((e) => e.kind === kind).length;
  const rolled = events.find((e) => e.kind === 'search_events_rolled_up');
  return {
    reminders: count('reminder'),
    closedUnanswered: count('closed_unanswered'),
    closedAfterResponse: count('closed_after_response'),
    buyerContactsDeleted: count('buyer_contact_deleted'),
    searchEventsRolledUp: rolled && 'count' in rolled ? rolled.count : 0,
    photosSwept,
  };
}
