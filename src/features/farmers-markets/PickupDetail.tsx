'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowUpRight } from '@phosphor-icons/react';
import { copy } from '@/content/copy';
import { EmptyState, PageHeader } from '@/design-system/patterns';
import { Button, Section } from '@/design-system/primitives';
import { scheduleLines } from '@/features/catalogue';
import { PlaceMark, whenLine } from './PickupPage';
import { usePickupPlaces, type PlaceFarm } from './places';

const w = copy.pickupPage;

/** Start an inquiry to this farm with this place already chosen as the pickup. */
const inquiryHref = (farm: PlaceFarm) =>
  `/inquiry/new?farm=${encodeURIComponent(farm.slug)}${farm.optionId ? `&pickup=${encodeURIComponent(farm.optionId)}` : ''}`;

/** One pickup spot or market: when, where, and the farms you can collect from here. */
export function PickupDetail() {
  const { slug } = useParams<{ slug: string }>();
  const { places, ready } = usePickupPlaces();
  const place = places.find((p) => p.slug === slug);
  const back = { href: '/pickup', label: w.back };

  if (!place) {
    return (
      <Section pad="tight">
        {ready ? (
          <EmptyState
            heading
            sentence={w.notFound}
            action={
              <Button variant="secondary" href="/pickup">
                {w.back}
              </Button>
            }
          />
        ) : (
          <p role="status">{copy.common.loading}</p>
        )}
      </Section>
    );
  }

  return (
    <Section pad="tight">
      <PageHeader title={place.name} back={back} />
      <p className="place-detail__meta">
        {[place.kind === 'market' ? w.market : w.spot, place.town, place.miles != null ? copy.product.away(place.miles) : null]
          .filter(Boolean)
          .join(' · ')}{' '}
        <PlaceMark place={place} />
      </p>
      {place.kind === 'spot' && place.detail ? <p className="place-detail__lead">{place.detail}</p> : null}

      <dl className="place-facts">
        <div>
          <dt>{w.whenTitle}</dt>
          <dd>
            <strong>{whenLine(place)}</strong>
            {place.seasonNote ? <span>{place.seasonNote}</span> : null}
          </dd>
        </div>
        <div>
          <dt>{w.whereTitle}</dt>
          <dd>
            <span>{place.kind === 'market' ? `${place.detail}, ${place.town}` : w.whereTown(place.town)}</span>
            <span className="place-facts__links">
              <a href={place.directions} target="_blank" rel="noreferrer" className="inline-link">
                {w.directions} <ArrowUpRight size={14} aria-hidden="true" />
              </a>
              {place.website ? (
                <a href={place.website} target="_blank" rel="noreferrer" className="inline-link">
                  {w.website} <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              ) : null}
            </span>
          </dd>
        </div>
      </dl>

      <h2 className="place-detail__h2">{w.orderTitle}</h2>
      {place.farms.length ? (
        <>
          <p className="place-detail__hint">{w.orderLead}</p>
          <ul className="place-farms">
            {place.farms.map((farm) => (
              <li key={farm.slug} className="place-farm">
                <div className="place-farm__main">
                  <Link href={`/farmers/${farm.slug}`} className="place-farm__name">
                    {farm.farmName}
                  </Link>
                  <p className="place-farm__meta">
                    {farm.town}
                  </p>
                  {farm.schedule.length || farm.note ? (
                    <p className="place-farm__note">
                      {[scheduleLines(farm.schedule).join(', '), farm.note].filter(Boolean).join('. ')}
                    </p>
                  ) : null}
                </div>
                <Button variant="primary" href={inquiryHref(farm)} aria-label={w.orderActionFor(farm.farmName)}>
                  {w.orderAction}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="place-detail__hint">{w.orderNone}</p>
      )}
    </Section>
  );
}
