// Settings → Appearance's colour choice (15 Dec): Berry, Sage and Festive are the old two fields (look and matchPhone);
// Blue, Violet, Rose, Graphite and the "More colours" are `tint`, over Berry's palette (Night in dark). No picker
// (owner, 15 Dec: "no picker, just more colour options"): every colour is one tap, made readable in code.
import { type Accent, appearanceOf, lookFor, type Theme } from '../../shared/model/defaults.ts';
import { cleanTint, strip, type Tint, TINT_PRESETS, type TintPreset, tintHue } from '../../shared/model/tint.ts';
import * as A from './actions.ts';
import { cfg } from './docs.ts';

export const THEMES: { v: Theme; l: string }[] = [
  { v: 'auto', l: 'Auto' },
  { v: 'light', l: 'Light' },
  { v: 'dark', l: 'Dark' },
];
/** A colour on offer: a hand-made palette, a preset, or one of the more colours (`h` and its hue). */
export type Choice = Accent | Tint;
export const NAMES: Record<Accent | TintPreset, string> = {
  berry: 'Berry',
  sage: 'Sage',
  blue: 'Blue',
  violet: 'Violet',
  rose: 'Rose',
  graphite: 'Graphite',
};
/** The more colours' names, one each, so a screen reader tells them apart. */
const HUE_NAMES: Record<number, string> = {
  0: 'Pink',
  105: 'Olive',
  120: 'Moss',
  135: 'Fern',
  150: 'Green',
  165: 'Emerald',
  195: 'Teal',
  210: 'Lagoon',
  225: 'Ocean',
  240: 'Sky',
  255: 'Cobalt',
  270: 'Indigo',
  285: 'Iris',
  300: 'Amethyst',
  315: 'Orchid',
  330: 'Plum',
  345: 'Magenta',
};
export const isPreset = (v: string): v is TintPreset => Object.hasOwn(TINT_PRESETS, v);
const apart = (a: number, b: number): number => Math.min(Math.abs(a - b) % 360, 360 - (Math.abs(a - b) % 360));
/** The more colours: every hue on offer, less those that would repeat a preset (within 10°). */
export function moreColours(): { v: Tint; l: string }[] {
  // Graphite is grey: its nominal hue repeats nothing.
  const near = [TINT_PRESETS.blue, TINT_PRESETS.violet, TINT_PRESETS.rose];
  return strip()
    .filter((h) => near.every((p) => apart(h, p) > 10))
    .map((h) => ({ v: `h${h}` as Tint, l: HUE_NAMES[h] ?? `${h}°` }));
}
export const colourName = (c: Choice): string =>
  isPreset(c) || c === 'berry' || c === 'sage' ? NAMES[c] : (HUE_NAMES[tintHue(c)] ?? '');

/** What is chosen now: a tint, or the palette's accent. */
export function choiceNow(): Choice {
  const s = cfg().settings;
  return cleanTint(s.tint) ?? appearanceOf(s.look, s.matchPhone).accent;
}
/** Saves a choice under a theme. A tint sits over Berry (or Night), so an older app shows Berry. */
export function pick(theme: Theme, c: Choice): void {
  if (c === 'berry' || c === 'sage') A.setAppearance(lookFor(theme, c));
  else A.setAppearance({ ...lookFor(theme, 'berry'), tint: c });
}

/** "Berry · Auto": the hub row's value. */
export function appearanceText(): string {
  const s = cfg().settings;
  return `${colourName(choiceNow())} · ${THEMES.find((x) => x.v === appearanceOf(s.look, s.matchPhone).theme)?.l ?? ''}`;
}
