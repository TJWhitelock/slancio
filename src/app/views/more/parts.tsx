// Pieces shared by the Settings pages.
import type { ReactNode } from 'react';
import { go } from '../../lib/ui.ts';

export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
export const Back = (): ReactNode => (
  <button type="button" className="back" onClick={() => go('more', null)}>
    ‹ Settings
  </button>
);
