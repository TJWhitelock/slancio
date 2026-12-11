// The bar at the top of a pushed page (a Settings page, Pick a programme, Meal ideas, the shopping list): a back
// chevron, the page's title in the middle, and room for one action at the end. It stays at the top as the page
// scrolls, so the way back is always in reach.
import type { ReactNode } from 'react';
import { back, backTitle, closeSettings } from '../lib/ui.ts';
import { ChevronLeft } from './icons.tsx';

export function NavBar({
  title,
  trailing,
  backText = false,
}: {
  title: string;
  trailing?: ReactNode;
  /** Says where Back goes beside the chevron ("‹ You"), as the design's Settings does (L1 r1a #16). */
  backText?: boolean;
}): ReactNode {
  const to = backTitle();
  return (
    <header className="navbar">
      <button
        type="button"
        className={backText ? 'iconbtn backtext' : 'iconbtn'}
        aria-label={`Back to ${to}`}
        // The second click of a double tap (detail 2) would go back a second page.
        onClick={(e) => {
          if (e.detail < 2) back();
        }}
      >
        <ChevronLeft />
        {backText ? <span aria-hidden="true">{to}</span> : null}
      </button>
      <h1 tabIndex={-1}>{title}</h1>
      <span className="trail">{trailing}</span>
    </header>
  );
}

/** The top of Settings itself (opened from You, Phase L1): back to You, the title, and Done at the end, which closes
 *  the whole layer. */
export function SettingsBar(): ReactNode {
  return (
    <NavBar
      title="Settings"
      backText
      trailing={
        <button type="button" className="textbtn" onClick={closeSettings}>
          Done
        </button>
      }
    />
  );
}
