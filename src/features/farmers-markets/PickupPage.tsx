'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { CaretRight, MagnifyingGlass } from '@phosphor-icons/react';
import { copy } from '@/content/copy';
import { EmptyState, PageHeader } from '@/design-system/patterns';
import { ChoiceGroup, Section } from '@/design-system/primitives';
import { scheduleLines } from '@/features/catalogue';
import { placeMatches, usePickupPlaces, type PickupPlace } from './places';

const w = copy.pickupPage;

/** The one-line answer to "when": the place's hours, else the farms', else ask. */
export function whenLine(place: PickupPlace): string {
  if (place.schedule.length) return scheduleLines(place.schedule).join(', ');
  const farmHours = place.farms.flatMap((f) => f.schedule);
  if (farmHours.length) return scheduleLines(farmHours).slice(0, 2).join(', ');
  return w.whenAsk;
}

export function PlaceMark({ place }: { place: PickupPlace }) {
  if (place.isConfirmed) return <span className="confirmed-mark">{w.confirmed}</span>;
  if (place.isDemo) return null;
  return <span className="public-mark">{w.publicMarket}</span>;
}

/**
 * Every place to collect food as one list. The confirmed spot is first, the
 * rest are nearest first. Each entry opens the place's own page.
 */
export function PickupPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { places, ready } = usePickupPlaces();
  const [show, setShow] = useState<'all' | 'market' | 'spot'>(() => (params.get('show') === 'spot' ? 'spot' : params.get('show') === 'market' ? 'market' : 'all'));
  const [q, setQ] = useState(() => params.get('q') ?? '');

  const shown = useMemo(
    () => places.filter((p) => (show === 'all' || p.kind === show) && placeMatches(p, q)),
    [places, show, q],
  );

  // Keep the search in the address, so back and reload return to the same list.
  const setQuery = (next: string) => {
    setQ(next);
    const sp = new URLSearchParams(params.toString());
    if (next.trim()) sp.set('q', next);
    else sp.delete('q');
    router.replace(sp.size ? `${pathname}?${sp}` : pathname, { scroll: false });
  };

  return (
    <Section pad="tight">
      <PageHeader title={w.title} lead={w.lead} />
      <div className="pickup-tools">
        <label className="pickup-search">
          <span className="visually-hidden">{w.searchLabel}</span>
          <MagnifyingGlass size={18} aria-hidden="true" className="pickup-search__icon" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={w.searchPlaceholder}
            maxLength={60}
            autoComplete="off"
          />
        </label>
        <ChoiceGroup
          legend={w.show}
          name="pickup-show"
          layout="chips"
          value={show}
          onChange={(v) => setShow(v as typeof show)}
          choices={[
            { value: 'all', label: w.filterAll },
            { value: 'spot', label: w.filterSpots },
            { value: 'market', label: w.filterMarkets },
          ]}
        />
      </div>
      {q.trim() && ready ? (
        <p className="pickup-count" role="status">
          {w.results(shown.length, q.trim())}
        </p>
      ) : null}
      {ready && shown.length === 0 ? (
        <EmptyState sentence={q.trim() ? w.noneFor(q.trim()) : w.none} />
      ) : (
        <ul className="place-list">
          {shown.map((p) => (
            <li key={p.key}>
              <Link href={`/pickup/${p.slug}`} className="place-item" aria-label={w.open(p.name)}>
                <span className="place-item__main">
                  <span className="place-item__name">
                    {p.name}
                    {p.isConfirmed ? <span className="confirmed-mark">{w.confirmed}</span> : null}
                  </span>
                  <span className="place-item__meta">
                    {[p.kind === 'market' ? w.market : w.spot, p.town, p.miles != null ? copy.product.away(p.miles) : null]
                      .filter(Boolean)
                      .join(' · ')}
                    {!p.isConfirmed ? (
                      <>
                        {' '}
                        <PlaceMark place={p} />
                      </>
                    ) : null}
                  </span>
                  <span className="place-item__when">{whenLine(p)}</span>
                </span>
                <CaretRight size={18} aria-hidden="true" className="place-item__go" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
