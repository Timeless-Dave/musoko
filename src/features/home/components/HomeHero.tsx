'use client';

import Link from 'next/link';
import { ArrowRight, Basket, Buildings, Plant } from '@phosphor-icons/react';
import { copy } from '@/content/copy';
import { HomeSearch } from './HomeSearch';

const PATHS = [
  { icon: Basket, ...copy.home.paths.household },
  { icon: Plant, ...copy.home.paths.farmer },
  { icon: Buildings, ...copy.home.paths.institution },
] as const;

/** The headline, one search for food, farmers and pickup spots, and a clear way in for each kind of user. */
export function HomeHero({ town }: { town: string }) {
  return (
    <div className="hero">
      <div className="hero__text">
        <h1 id="home-title" className="hero__title">
          {copy.home.headline}
        </h1>
        <p className="hero__lead">{town ? copy.home.leadNear(town) : copy.home.lead}</p>
        <HomeSearch />
      </div>
      <ul className="paths" aria-label={copy.home.pathsLabel}>
        {PATHS.map(({ icon: Icon, title, body, href, action }) => (
          <li key={href}>
            <Link href={href} className="path">
              <Icon size={26} aria-hidden="true" className="path__icon" />
              <span className="path__title">{title}</span>
              <span className="path__body">{body}</span>
              <span className="path__action">
                {action} <ArrowRight size={14} aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
