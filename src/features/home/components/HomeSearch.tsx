'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Basket, MagnifyingGlass, MapPin, Plant } from '@phosphor-icons/react';
import { copy } from '@/content/copy';
import { useDirectoryFarms, usePublicFarms, usePublicProducts } from '@/features/catalogue';
import { fold, placeMatches, usePickupPlaces } from '@/features/farmers-markets';

const s = copy.home.search;
type Scope = 'all' | 'food' | 'farmers' | 'pickup';
const SCOPES: Scope[] = ['all', 'food', 'farmers', 'pickup'];
const PAGE: Record<Exclude<Scope, 'all'>, string> = { food: '/food', farmers: '/farmers', pickup: '/pickup' };
const ICON = { food: Basket, farmers: Plant, pickup: MapPin } as const;
const PER_GROUP = { all: 3, one: 6 } as const;

interface Suggestion {
  key: string;
  href: string;
  title: string;
  meta: string;
  confirmed?: boolean;
}

const hrefFor = (scope: Exclude<Scope, 'all'>, q: string) => (q ? `${PAGE[scope]}?q=${encodeURIComponent(q)}` : PAGE[scope]);

/**
 * One search across food, farmers and pickup spots. Choosing a scope narrows the
 * suggestions, the wording and where "Search" goes.
 */
export function HomeSearch() {
  const router = useRouter();
  const listId = useId();
  const [scope, setScope] = useState<Scope>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const { data: products } = usePublicProducts();
  const { data: farms } = usePublicFarms();
  const { data: directory } = useDirectoryFarms();
  const { places } = usePickupPlaces();

  const term = q.trim();
  const terms = useMemo(() => fold(term).split(/\s+/).filter(Boolean), [term]);

  const groups = useMemo(() => {
    const hit = (fields: string[]) => {
      const hay = fold(fields.join(' '));
      return terms.every((t) => hay.includes(t));
    };
    const limit = scope === 'all' ? PER_GROUP.all : PER_GROUP.one;

    // Food: one suggestion per kind of food, with how many farms list it.
    const food: Suggestion[] = [];
    if (terms.length) {
      const byType = new Map<string, Set<string>>();
      for (const p of products ?? []) {
        if (!hit([p.title, p.productType.name, copy.categories[p.productType.category]])) continue;
        byType.set(p.productType.name, (byType.get(p.productType.name) ?? new Set()).add(p.farm.id));
      }
      for (const [name, farmIds] of [...byType].sort((a, b) => b[1].size - a[1].size).slice(0, limit)) {
        food.push({ key: `food-${name}`, href: hrefFor('food', name), title: name, meta: copy.markets.farmerCount(farmIds.size) });
      }
    }

    const farmers: Suggestion[] = terms.length
      ? [
          ...(farms ?? [])
            .filter((f) => hit([f.farmName, f.location.town]))
            .map((f) => ({ key: f.id, href: `/farmers/${f.slug}`, title: f.farmName, meta: f.location.town })),
          ...(directory ?? [])
            .filter((f) => hit([f.farmName, f.town, ...f.offers]))
            .map((f) => ({ key: f.id, href: `/farmers/public/${f.slug}`, title: f.farmName, meta: f.town })),
        ].slice(0, limit)
      : [];

    // Pickup: the confirmed spot shows even before typing, once the scope is chosen.
    const pickup: Suggestion[] = places
      .filter((p) => (terms.length ? placeMatches(p, term) : scope === 'pickup' && p.isConfirmed))
      .slice(0, limit)
      .map((p) => ({
        key: p.key,
        href: `/pickup/${p.slug}`,
        title: p.name,
        meta: [p.kind === 'market' ? copy.pickupPage.market : copy.pickupPage.spot, p.town].join(' · '),
        confirmed: p.isConfirmed,
      }));

    const all = { food, farmers, pickup };
    return (scope === 'all' ? (['food', 'farmers', 'pickup'] as const) : [scope])
      .map((key) => ({ key, items: all[key] }))
      .filter((g) => g.items.length > 0);
  }, [products, farms, directory, places, terms, term, scope]);

  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const showPanel = open && (total > 0 || terms.length > 0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (scope !== 'all') return router.push(hrefFor(scope, term));
    // Everything: go where the matches are, food first.
    const first = groups[0]?.key ?? 'food';
    router.push(hrefFor(first, term));
  };

  return (
    <div
      ref={wrap}
      className="home-search"
      onBlur={(e) => {
        if (!wrap.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <div className="search-scopes" role="radiogroup" aria-label={s.scopeLabel}>
        {SCOPES.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={scope === value}
            className="search-scope"
            onClick={() => {
              setScope(value);
              setOpen(true);
            }}
          >
            {s.scopes[value]}
          </button>
        ))}
      </div>
      <form className="hero-search" role="search" aria-label={copy.search.regionHero} onSubmit={submit}>
        <MagnifyingGlass size={22} weight="bold" aria-hidden="true" className="hero-search__icon" />
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          aria-label={s.labels[scope]}
          aria-controls={listId}
          placeholder={s.placeholders[scope]}
          maxLength={60}
          enterKeyHint="search"
          autoComplete="off"
        />
        <button type="submit" className="hero-search__go">
          {copy.home.searchGo}
        </button>
      </form>
      <div id={listId} className="search-panel" hidden={!showPanel}>
        <p className="visually-hidden" role="status">
          {showPanel ? (total ? s.count(total) : s.none(term)) : ''}
        </p>
        {showPanel && total === 0 ? <p className="search-panel__none">{s.none(term)}</p> : null}
        {groups.map(({ key, items }) => {
          const Icon = ICON[key];
          return (
            <section key={key} className="search-group" aria-label={s.groups[key]}>
              {scope === 'all' ? <h2 className="search-group__title">{s.groups[key]}</h2> : null}
              <ul>
                {items.map((item) => (
                  <li key={item.key}>
                    <Link href={item.href} className="search-hit">
                      <Icon size={18} aria-hidden="true" className="search-hit__icon" />
                      <span className="search-hit__text">
                        <span className="search-hit__title">
                          {item.title}
                          {item.confirmed ? <span className="confirmed-mark">{copy.pickupPage.confirmed}</span> : null}
                        </span>
                        <span className="search-hit__meta">{item.meta}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={hrefFor(key, term)} className="search-group__all">
                {s.seeAll[key]} <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </section>
          );
        })}
      </div>
    </div>
  );
}
