// Settings → Appearance (review V7): Theme (Auto follows the phone, Light, Dark) and Accent (Berry, Sage). They are
// stored in the old two fields (look and matchPhone; see appearanceOf and lookFor), so older backups load the same.
import type { ReactNode } from 'react';
import { type Accent, appearanceOf, LOOKS, lookFor, type Theme } from '../../../shared/model/defaults.ts';
import { cfg } from '../../lib/docs.ts';
import { currentLook } from '../../lib/theme.ts';
import { festiveUnlocked } from '../../lib/rewards.ts';
import * as A from '../../lib/actions.ts';
import { ChoiceRows, RadioGrid, RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';

const THEMES: { v: Theme; l: string }[] = [
  { v: 'auto', l: 'Auto' },
  { v: 'light', l: 'Light' },
  { v: 'dark', l: 'Dark' },
];
const ACCENTS: { v: Accent; l: string }[] = [
  { v: 'berry', l: 'Berry' },
  { v: 'sage', l: 'Sage' },
  { v: 'festive', l: 'Festive' },
];
/** The accents on offer: Festive once the Advent calendar's door 24 has been opened (or while it is in use). */
const accents = (now: Accent): typeof ACCENTS =>
  ACCENTS.filter((x) => x.v !== 'festive' || now === 'festive' || festiveUnlocked());

/** "Berry · Auto": the hub row's value. */
export function appearanceText(): string {
  const s = cfg().settings,
    a = appearanceOf(s.look, s.matchPhone);
  return `${ACCENTS.find((x) => x.v === a.accent)?.l ?? ''} · ${THEMES.find((x) => x.v === a.theme)?.l ?? ''}`;
}

export function Appearance(): ReactNode {
  const s = cfg().settings,
    a = appearanceOf(s.look, s.matchPhone);
  const set = (theme: Theme, accent: Accent): void => A.setAppearance(lookFor(theme, accent));
  return (
    <>
      <NavBar title="Appearance" />
      <section className="sgroup" aria-labelledby="ap-theme">
        <h2 className="over" id="ap-theme">
          Theme
        </h2>
        <RadioGrid items={THEMES} value={a.theme} onPick={(v) => set(v, a.accent)} label="Theme" />
        {a.theme === 'auto' ? <small className="foot">Light or dark, as your phone is.</small> : null}
      </section>
      <section className="sgroup" aria-labelledby="ap-accent">
        <h2 className="over" id="ap-accent">
          Accent
        </h2>
        <ChoiceRows label="Accent" className="group">
          {accents(a.accent).map((x) => {
            // The swatch shows the accent as it looks on screen now (light or dark).
            const L = LOOKS[lookFor(LOOKS[currentLook()].dark ? 'dark' : 'light', x.v).look];
            return (
              <RowBtn
                key={x.v}
                title={x.l}
                lead={<span className="swatch" style={{ background: L.tokens.accent }} aria-hidden="true" />}
                checked={a.accent === x.v}
                onClick={() => set(a.theme, x.v)}
              />
            );
          })}
        </ChoiceRows>
      </section>
    </>
  );
}
