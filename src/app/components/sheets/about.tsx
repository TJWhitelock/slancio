// What a screen's charts or numbers mean, opened from its info button: the screen keeps one helper line, and the rest
// of the explaining lives here (review L6).
import type { ReactNode } from 'react';
import { openSheet } from '../../lib/ui.ts';
import { Info } from '../icons.tsx';
import { SheetPage } from './frame.tsx';

export function AboutSheet({ title, lines }: { title: string; lines: string[] }): ReactNode {
  return (
    <SheetPage title={title} done>
      {lines.map((l) => (
        <p key={l} className="m0">
          {l}
        </p>
      ))}
    </SheetPage>
  );
}

/** The info button: a 44px round button named `title`, opening the sheet of that name with `lines`. */
export function InfoButton({ title, lines }: { title: string; lines: string[] }): ReactNode {
  return (
    <button
      type="button"
      className="iconbtn info"
      aria-label={title}
      aria-haspopup="dialog"
      data-opener={`about-${title}`}
      onClick={() => openSheet({ k: 'about', title, lines })}
    >
      <Info />
    </button>
  );
}
