'use client';

import { useState } from 'react';
import { copy } from '@/content/copy';
import { EmptyState } from '@/design-system/patterns';
import { Button, ChoiceGroup, MetaLine } from '@/design-system/primitives';
import Link from 'next/link';
import { profileForDirectoryFarm, type AdminFarmRow } from '@/domain/admin';
import { useDirectoryFarms } from '@/features/catalogue';
import { FarmRow } from './FarmRow';
import { useAdminFarms } from './hooks';

const words = copy.admin.farms;
type Filter = 'all' | 'listed' | 'awaiting' | 'not_public';

const matches: Record<Filter, (r: AdminFarmRow) => boolean> = {
  all: () => true,
  listed: (r) => r.state === 'listed' || r.state === 'listed_awaiting_review',
  awaiting: (r) => r.awaitingFarmerReview && r.registrationStatus === 'approved',
  not_public: (r) => r.state !== 'listed' && r.state !== 'listed_awaiting_review',
};

/** Every profile in every state, filtered by where it stands. */
export function FarmsPage() {
  const { data: farms, isPending } = useAdminFarms();
  const [filter, setFilter] = useState<Filter>('all');
  if (isPending || !farms) return <p role="status">{copy.admin.loading}</p>;
  const count = (f: Filter) => farms.filter(matches[f]).length;
  const shown = farms.filter(matches[filter]);

  return (
    <section className="admin-section" aria-labelledby="farms-title">
      <div className="admin-section__head">
        <h2 id="farms-title" className="admin-title">
          {words.title}
        </h2>
        <Button href="/admin/farms/new" variant="secondary">
          {words.start}
        </Button>
      </div>
      <p className="admin-lead">{words.lead}</p>
      <ChoiceGroup
        legend={words.filterLabel}
        name="farm-filter"
        layout="chips"
        value={filter}
        onChange={(v) => setFilter(v as Filter)}
        choices={[
          { value: 'all', label: `${words.filterAll} (${count('all')})` },
          { value: 'listed', label: `${words.filterListed} (${count('listed')})` },
          { value: 'awaiting', label: `${words.filterAwaiting} (${count('awaiting')})` },
          { value: 'not_public', label: `${words.filterNotPublic} (${count('not_public')})` },
        ]}
      />
      {shown.length === 0 ? (
        <EmptyState sentence={words.none} />
      ) : (
        <ul className="admin-list">
          {shown.map((row) => (
            <FarmRow key={row.id} row={row} />
          ))}
        </ul>
      )}
      <FromPublicRecords farms={farms} />
    </section>
  );
}

/** The directory's farms, each a button away from a draft profile filled in from its record. */
function FromPublicRecords({ farms }: { farms: AdminFarmRow[] }) {
  const { data: records } = useDirectoryFarms();
  if (!records) return null;
  const shown = records.filter((r) => r.status !== 'removed').sort((a, b) => a.farmName.localeCompare(b.farmName));
  return (
    <section className="admin-subsection" aria-labelledby="records-title">
      <h3 id="records-title" className="admin-title">
        {words.directoryTitle}
      </h3>
      <p className="admin-lead">{words.directoryLead}</p>
      {shown.length === 0 ? (
        <EmptyState sentence={words.noRecords} />
      ) : (
        <ul className="admin-list">
          {shown.map((record) => {
            const started = profileForDirectoryFarm(record, farms);
            return (
              <li key={record.id} className="admin-row">
                <div className="admin-row__main">
                  <h4 className="admin-row__title">
                    <Link href={`/farmers/public/${record.slug}`}>{record.farmName}</Link>
                  </h4>
                  <MetaLine>
                    <span>{record.town}</span>
                    {started ? <Link href={`/admin/farms/${started.id}`}>{words.started}</Link> : null}
                  </MetaLine>
                </div>
                {started ? null : (
                  <Button
                    variant="secondary"
                    href={`/admin/farms/new?from=${encodeURIComponent(record.slug)}`}
                    aria-label={words.fromRecordFor(record.farmName)}
                  >
                    {words.fromRecord}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
