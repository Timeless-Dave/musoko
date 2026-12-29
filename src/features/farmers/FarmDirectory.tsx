'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { copy } from '@/content/copy';
import { EmptyState, PageHeader } from '@/design-system/patterns';
import { Section } from '@/design-system/primitives';
import { FarmCard, useDirectoryFarms, useMilesFrom, usePublicFarms, usePublicProducts, useSelectedCommunity } from '@/features/catalogue';
import { useMounted } from '@/lib/useMounted';
import { DirectoryCard } from './Directory';

/** Lower-case and strip accents, so "helena" finds "Helena-West Helena". */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function FarmDirectory() {
  // This page may hydrate after the query cache has been filled elsewhere.
  // Until mounted, render what the server rendered: nothing loaded yet.
  const mounted = useMounted();
  const selected = useSelectedCommunity();
  const farmsQuery = usePublicFarms();
  const productsQuery = usePublicProducts();
  const directoryQuery = useDirectoryFarms();
  const community = mounted ? selected.community : null;
  const farms = mounted ? farmsQuery.data : undefined;
  const products = mounted ? productsQuery.data : undefined;
  const directory = mounted ? directoryQuery.data : undefined;
  const milesFrom = useMilesFrom(community);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const terms = useMemo(() => fold(q).split(/\s+/).filter(Boolean), [q]);
  const hit = (fields: string[]) => {
    const hay = fold(fields.join(' '));
    return terms.every((t) => hay.includes(t));
  };
  // Keep the search in the address, so back and reload return to the same list.
  const setQuery = (next: string) => {
    setQ(next);
    const sp = new URLSearchParams(params.toString());
    if (next.trim()) sp.set('q', next);
    else sp.delete('q');
    router.replace(sp.size ? `${pathname}?${sp}` : pathname, { scroll: false });
  };
  const listed = useMemo(
    () => [...(directory ?? [])].filter((f) => hit([f.farmName, f.town, f.county, ...f.offers])).sort((a, b) => (milesFrom(a.communityId) ?? Number.MAX_SAFE_INTEGER) - (milesFrom(b.communityId) ?? Number.MAX_SAFE_INTEGER) || a.farmName.localeCompare(b.farmName)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `hit` only reads `terms`
    [directory, milesFrom, terms],
  );

  const sorted = useMemo(
    () =>
      [...(farms ?? [])]
        .filter((f) =>
          hit([
            f.farmName,
            f.location.town,
            ...(products ?? []).filter((p) => p.farm.id === f.id).flatMap((p) => [p.title, p.productType.name]),
          ]),
        )
        .sort(
        (a, b) =>
          (milesFrom(a.location.communityId) ?? Number.MAX_SAFE_INTEGER) -
            (milesFrom(b.location.communityId) ?? Number.MAX_SAFE_INTEGER) || a.farmName.localeCompare(b.farmName),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `hit` only reads `terms`
    [farms, products, milesFrom, terms],
  );

  return (
    <>
    <Section pad="tight">
      <PageHeader title={copy.farms.title} lead={copy.farms.lead} />
      <div className="pickup-tools">
        <label className="pickup-search">
          <span className="visually-hidden">{copy.farms.searchLabel}</span>
          <MagnifyingGlass size={18} aria-hidden="true" className="pickup-search__icon" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.farms.searchPlaceholder}
            maxLength={60}
            autoComplete="off"
          />
        </label>
      </div>
      {terms.length && farms ? (
        <p className="pickup-count" role="status">
          {copy.farms.results(sorted.length + listed.length, q.trim())}
        </p>
      ) : null}
      {farms && sorted.length === 0 ? (
        <EmptyState sentence={terms.length ? copy.farms.noneFor(q.trim()) : copy.farms.none} />
      ) : (
        <>
          <h2 className="visually-hidden">{copy.farms.listedHeading}</h2>
          <ul className="farm-grid">
            {sorted.map((farm) => (
              <li key={farm.id}>
                <FarmCard
                  farm={farm}
                  listings={(products ?? []).filter((p) => p.farm.id === farm.id).length}
                  miles={milesFrom(farm.location.communityId)}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
    {listed.length ? (
      <Section pad="tight" aria-labelledby="directory-title">
        <h2 id="directory-title" className="display-s">
          {copy.directory.title}
        </h2>
        <p className="inst-lead">{copy.directory.lead}</p>
        <ul className="farm-grid">
          {listed.map((farm) => (
            <li key={farm.id}>
              <DirectoryCard farm={farm} miles={milesFrom(farm.communityId)} />
            </li>
          ))}
        </ul>
      </Section>
    ) : null}
    </>
  );
}
