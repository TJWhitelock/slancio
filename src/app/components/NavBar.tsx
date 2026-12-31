// The bar at the top of a pushed page (a Settings page, Pick a programme, Recipes, a recipe): a back
// chevron, the page's title in the middle, and room for one action at the end. It stays at the top as the page
// scrolls, so the way back is always in reach.
import type { ReactNode } from 'react';
import { back, backTitle } from '../lib/ui.ts';
import { ChevronLeft } from './icons.tsx';

export function NavBar({
  title,
  trailing,
  left,
}: {
  title: string;
  trailing?: ReactNode;
  /** The title after the chevron rather than centred, for a page with two actions at the end (a shopping list). */
  left?: boolean;
}): ReactNode {
  const to = backTitle();
  return (
    <header className={left ? 'navbar left' : 'navbar'}>
      <button
        type="button"
        className="iconbtn"
        aria-label={`Back to ${to}`}
        // The second click of a double tap (detail 2) would go back a second page.
        onClick={(e) => {
          if (e.detail < 2) back();
        }}
      >
        <ChevronLeft />
      </button>
      <h1 tabIndex={-1}>{title}</h1>
      <span className="trail">{trailing}</span>
    </header>
  );
}

/** The top of Settings itself (opened from You's gear): back to You (a bare chevron, as every other page: readiness
 *  P9) and the title. Done went (owner, 15 Dec): it did what Back does. Escape still closes the layer. */
export function SettingsBar(): ReactNode {
  return <NavBar title="Settings" />;
}
