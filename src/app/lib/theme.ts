// The colour palette: the one chosen in Settings, or its dark partner when Match my phone is on and the phone is dark.
import { LOOKS, effectiveLook } from '../../shared/model/defaults.ts';
import type { Look } from '../../shared/model/types.ts';
import { cfg } from './docs.ts';

function phoneDark(): boolean {
  return !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}
export function currentLook(): Look {
  const s = cfg().settings;
  return effectiveLook(s.look, s.matchPhone, phoneDark());
}
let shown = '';
/** Sets every colour for the palette on the page. Cheap to call on each render: it does nothing when unchanged. */
export function applyLook(): void {
  const k = currentLook();
  if (k === shown) return;
  shown = k;
  const L = LOOKS[k],
    root = document.documentElement;
  for (const [n, v] of Object.entries(L.tokens)) root.style.setProperty(`--${n}`, v);
  root.style.setProperty('color-scheme', L.dark ? 'dark' : 'light');
  root.setAttribute('data-mode', L.dark ? 'dark' : 'light');
  // Both status-bar tags (light and dark phone) take the palette's background once the app has chosen it.
  for (const m of document.querySelectorAll('meta[name="theme-color"]'))
    m.setAttribute('content', L.tokens.bg ?? '#f5f3ee');
}
