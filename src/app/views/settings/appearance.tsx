// Settings → Appearance (review V7): Theme (Auto follows the phone, Light, Dark) and Colour. Berry and Sage
// are stored in the old two fields (look and matchPhone; see appearanceOf and lookFor), so older backups load the
// same; Blue, Violet, Rose, Graphite and More colours (15 Dec) are `tint`, over Berry's palette.
import { FestiveSwitch } from '../../festive/Festive.tsx';
import type { ReactNode } from 'react';
import { appearanceOf, LOOKS, lookFor } from '../../../shared/model/defaults.ts';
import { type Choice, choiceNow, colourName, moreColours, pick, THEMES } from '../../lib/appearance.ts';
import { cfg } from '../../lib/docs.ts';
import { currentLook, lookTokens } from '../../lib/theme.ts';
import { RadioGrid } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Switch } from './parts.tsx';
import * as A from '../../lib/actions.ts';
import { numbersHidden } from '../../lib/hidenumbers.ts';

export { appearanceText } from '../../lib/appearance.ts';
export function Appearance(): ReactNode {
  const s = cfg().settings,
    theme = appearanceOf(s.look, s.matchPhone).theme,
    now = choiceNow(),
    dark = LOOKS[currentLook()].dark,
    hidden = numbersHidden();
  // Each swatch shows its colour as it looks on screen now (light or dark).
  const dot = (c: Choice): string =>
    c === 'berry' || c === 'sage'
      ? (LOOKS[lookFor(dark ? 'dark' : 'light', c).look].tokens.accent ?? '')
      : (lookTokens(dark ? 'night' : 'berry', c).accent ?? '');
  const main: readonly Choice[] = ['berry', 'sage', 'blue', 'violet', 'rose', 'graphite'];
  const all: { v: Choice; l: string }[] = [...main.map((v) => ({ v, l: colourName(v) })), ...moreColours()];
  return (
    <>
      <NavBar title="Appearance" />
      <section className="sgroup" aria-labelledby="ap-theme">
        <h2 className="over" id="ap-theme">
          Theme
        </h2>
        <RadioGrid items={THEMES} value={theme} onPick={(v) => pick(v, now)} label="Theme" />
        {theme === 'auto' ? <small className="foot">Light or dark, as your phone is.</small> : null}
      </section>
      <FestiveSwitch />
      <section className="sgroup" aria-labelledby="ap-accent">
        <h2 className="over" id="ap-accent">
          Colour
        </h2>
        {/* One grid (owner, 15 Dec): the presets first, then the rest, each one tap. */}
        <RadioGrid
          items={all.map((x) => ({ ...x, dot: dot(x.v) }))}
          value={all.some((x) => x.v === now) ? now : null}
          onPick={(v) => pick(theme, v)}
          label="Colour"
          cols={4}
          className="swgrid"
        />
      </section>
      {/* Ranked list 10 (17 Dec): one switch for every score, count and goal. */}
      <section className="sgroup" aria-labelledby="ap-num">
        <h2 className="over" id="ap-num">
          Numbers
        </h2>
        <div className="list group">
          <Switch
            id="ap-hidenum"
            title="Hide numbers"
            sub="Scores, counts, goals and kg totals"
            on={hidden}
            flip={() => A.setHideNumbers(!hidden)}
          />
        </div>
      </section>
    </>
  );
}
