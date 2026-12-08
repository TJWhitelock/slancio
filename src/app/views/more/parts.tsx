// Pieces shared by the Settings pages.
import type { ReactNode } from 'react';
import { go } from '../../lib/ui.ts';
import { ChevronLeft } from '../../components/icons.tsx';

export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
/** Back to Settings, or to another Settings page (`to`, called `label`). */
export const Back = ({ to = null, label = 'Settings' }: { to?: string | null; label?: string } = {}): ReactNode => (
  <button type="button" className="back" onClick={() => go('more', to)}>
    <ChevronLeft />
    <span className="sr">Back to </span>
    {label}
  </button>
);
