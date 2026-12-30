// Today's week strip has its own swipe (owner, 28 Dec: layout B); the page has none between subtabs (owner, 28 Dec:
// tabs change by a tap). Zoomed in, a sideways drag pans the screen, so no week swipe starts. Made-up data only.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { segmentsOf } from '../../src/app/lib/subtabs.ts';
import * as subtabs from '../../src/app/lib/subtabs.ts';
import { useDocs } from '../fixtures.ts';
import { setAreaShown } from '../../src/app/lib/ui.ts';

describe('the week strip and the subtabs', () => {
  it('zoomed in is past 1.01', async () => {
    const { zoomedIn } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/TopBar.tsx', import.meta.url))
    )) as { zoomedIn: (s: number) => boolean };
    expect([1, 1.01, 1.02, 2].map(zoomedIn)).toEqual([false, false, true, true]);
  });
  it('no page swipe between subtabs: only the segments are left', () => {
    useDocs();
    setAreaShown(() => true);
    expect(Object.keys(subtabs).sort()).toEqual(['YOU_VIEWS', 'segmentsOf']);
    expect(segmentsOf('today')).toEqual(['today', 'feed']);
  });
});
