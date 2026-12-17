// The colour palette: the one chosen in Settings, or its dark partner when Match my phone is on and the phone is dark,
// with your own colour (15 Dec) worked out over it. The phone's copy of the plan is read before the first paint
// (loadPhoneCopy), so a tint shows from the start, with no Berry first.
import { LOOKS, effectiveLook } from '../../shared/model/defaults.ts';
import { cleanTint, type Tint, tintTokens } from '../../shared/model/tint.ts';
import type { Look } from '../../shared/model/types.ts';
import { cfg } from './docs.ts';
import { festiveOn } from '../festive/festive.ts';

function phoneDark(): boolean {
  return !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}
export function currentLook(): Look {
  const s = cfg().settings;
  return effectiveLook(s.look, s.matchPhone, phoneDark());
}
/** Every colour for a palette and tint (no tint: the palette as made). */
export function lookTokens(k: Look, tint?: Tint): Record<string, string> {
  const L = LOOKS[k],
    t = L.tokens as Record<string, string>;
  return tint ? { ...t, ...tintTokens(tint, L.dark, t) } : { ...t };
}
function paint(tokens: Record<string, string>, dark: boolean): void {
  const root = document.documentElement;
  for (const [n, v] of Object.entries(tokens)) root.style.setProperty(`--${n}`, v);
  root.style.setProperty('color-scheme', dark ? 'dark' : 'light');
  root.setAttribute('data-mode', dark ? 'dark' : 'light');
  // Both status-bar tags (light and dark phone) take the palette's background once the app has chosen it.
  for (const m of document.querySelectorAll('meta[name="theme-color"]'))
    m.setAttribute('content', tokens.bg ?? '#f6f4ef');
}
let shown = '';
/** Sets every colour for the palette on the page. Cheap to call on each render: it does nothing when unchanged. */
export function applyLook(): void {
  const k = currentLook(),
    tint = cleanTint(cfg().settings.tint),
    // Festive mode (15 Dec): pine (Sage's own colours) over any choice while it's on; the page gets its attribute.
    fest = festiveOn(),
    key = `${k}|${tint ?? ''}|${fest}`;
  if (key === shown) return;
  shown = key;
  const tokens = fest ? lookTokens(LOOKS[k].dark ? 'ocean' : 'sage') : lookTokens(k, tint);
  paint(tokens, LOOKS[k].dark);
  if (fest) document.documentElement.setAttribute('data-season', 'festive');
  else document.documentElement.removeAttribute('data-season');
}
