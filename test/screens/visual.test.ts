// Phase 11a, the visual pass: each area has its own colour, every top card is tinted with it and stays readable,
// there are no text links left, and iPhones follow the phone's text size.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOKS } from '../../src/shared/model/defaults.ts';
import type { Look } from '../../src/shared/model/types.ts';

const ALL = Object.keys(LOOKS) as Look[];
const AREAS = ['plan', 'study', 'train', 'eat', 'move'] as const;

const rgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
function lum([r, g, b]: [number, number, number]): number {
  const f = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
/** The tab bar: the page colour at BAR over whatever scrolls under it (a white or dark surface at worst). */
const BAR = 0.86;
const mixAt = (f: number, area: string, card: string): [number, number, number] => {
  const a = rgb(area),
    c = rgb(card);
  return [0, 1, 2].map((i) => Math.round((a[i] ?? 0) * f + (c[i] ?? 0) * (1 - f))) as [number, number, number];
};

describe('area colours', () => {
  it('every palette has a Study colour', () => {
    for (const k of ALL) expect(LOOKS[k].tokens.study, k).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('each area colour stands out 3:1 from the card and the page, in every palette', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const a of AREAS)
        for (const bg of ['card', 'bg'] as const)
          expect(contrast(rgb(t[a] ?? ''), rgb(t[bg] ?? '')), `${k}: ${a} on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('Study looks different from the other areas in every palette', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const a of ['plan', 'train', 'eat', 'move'] as const) expect(t.study, `${k}: study vs ${a}`).not.toBe(t[a]);
    }
  });
  it('the open tab icon stands out 3:1 from the see-through tab bar, whatever scrolls under it', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const under of ['bg', 'surface'] as const) {
        const bar = mixAt(BAR, t.bar ?? '', t[under] ?? '');
        // The open tab's icon is the accent (spec 3.2), whichever tab is open.
        expect(contrast(rgb(t.accent ?? ''), bar), `${k}: accent icon on the bar over ${under}`).toBeGreaterThanOrEqual(
          3,
        );
        // The labels are text: ink-2 for the others, ink for the open tab.
        for (const fg of ['ink', 'ink2'] as const)
          expect(contrast(rgb(t[fg] ?? ''), bar), `${k}: ${fg} label on the bar over ${under}`).toBeGreaterThanOrEqual(
            4.5,
          );
      }
    }
  });
});

const css = readFileSync(new URL('../../src/app/styles.css', import.meta.url), 'utf8');

describe('styles', () => {
  it('draws the tab bar see-through by the amount the contrast test checks, blurred, with no pill behind the icon', () => {
    // The workout dock and the "Workout in progress" bar are bars too (spec 3.2, Elevation).
    expect(css).toContain(
      `#tabs,.navbar,.wdock,#wip{background:color-mix(in srgb,var(--bar) ${BAR * 100}%,transparent)`,
    );
    expect(css).toMatch(/#tabs,\.navbar,\.wdock,#wip\{[^}]*backdrop-filter:saturate\(1\.6\) blur\(20px\)/);
    // A solid bar where color-mix is missing, and a 0.5px line on top.
    expect(css).toMatch(/#tabs\{[^}]*background:var\(--bar\)[^}]*border-top:\.5px solid var\(--line\)/);
    expect(css).not.toMatch(/#tabs button\.on svg\{[^}]*background/);
  });
  it('labels the tabs at 11/600 in ink-2, with an ink label and an accent icon on the open tab', () => {
    expect(css).toMatch(
      /#tabs button\{[^}]*font-size:min\(var\(--t-over\),3\.4vw\)[^}]*font-weight:600;color:var\(--ink2\)/,
    );
    // Wide system fonts (e.g. DejaVu in a Linux codespace) at very large text: labels, day numbers and tile labels are
    // capped by the screen width and the columns can shrink, so nothing pushes the page sideways or splits a word.
    expect(css).toMatch(/#tabs div\{[^}]*grid-auto-columns:minmax\(0,1fr\)/);
    expect(css).toMatch(/\.dayb \.dn\{[^}]*font-size:min\(var\(--t-head\),4\.6vw\)/);
    expect(css).toMatch(/\.figs dt\{font-size:min\(var\(--t-cap\),5cqi\)/);
    expect(css).toMatch(/#tabs button\.on\{color:var\(--ink\)\}/);
    expect(css).toMatch(/#tabs button\.on svg\{[^}]*color:var\(--accent\)/);
    // No per-tab area colours left in the bar.
    expect(css).not.toMatch(/#tabs \.t-[a-z]+\{--area/);
  });
  it('has no global week header, plan bar, 26-week strip or avatar ring left', () => {
    for (const gone of ['#top', '.planbar', '.strip', '.me.on', '.tb1']) expect(css, gone).not.toContain(gone);
  });
  it('uses color-mix only where the browser supports it, so older phones keep a solid bar', () => {
    const outside = css.replace(
      /@supports \(color:color-mix\(in srgb,red 50%,blue\)\)\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,
      '',
    );
    expect(outside).not.toContain('color-mix(');
  });
  it('keeps every typing box at 16px or more, so iPhones never zoom in when one is tapped', () => {
    expect(css).toMatch(/\.stp input\{[^}]*font-size:max\(var\(--t3\),16px\)/);
    expect(css).toMatch(/textarea\{[^}]*font-size:max\(var\(--t3\),16px\)/);
  });
  it('starts with a Study colour that matches Berry and Night', () => {
    expect(LOOKS.berry.tokens.study && LOOKS.night.tokens.study).toBeTruthy();
    expect(/:root\{[^}]*--study:([^;}]+)/.exec(css)?.[1]).toBe(LOOKS.berry.tokens.study);
    expect(/:root:not\(\[data-mode\]\)\{[^}]*--study:([^;}]+)/.exec(css)?.[1]?.trim()).toBe(LOOKS.night.tokens.study);
  });
  it("follows the iPhone's text size setting on touch screens only (on a Mac the same rule makes text smaller)", () => {
    expect(css).toMatch(
      /@media \(pointer:coarse\)\{@supports \(font:-apple-system-body\)\{(?:\s|\/\*[^*]*\*\/)*html\{font:-apple-system-body\}/,
    );
  });
  it('turns tick drawing, ring and chevron motion and every slide off when the phone asks for reduced motion', () => {
    // Each reduced-motion block, split into its rules (balanced braces, so nothing after the block is read).
    const rules = [...css.matchAll(/@media \(prefers-reduced-motion:reduce\)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].flatMap(
      (m) =>
        [...(m[1] ?? '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((r) => ({
          sel: (r[1] ?? '').split(','),
          body: r[2] ?? '',
        })),
    );
    for (const [sel, prop] of [
      ['.tick path', 'transition:none'],
      ['.tick', 'transition:none'],
      ['.miniring .val', 'transition:none'],
      ['.rowlink .chev', 'transition:none'],
      ['.sheet .in', 'animation:fade'],
      ['#app.fwd', 'animation:fade'],
      ['#app.bwd', 'animation:fade'],
      ['#toast.on', 'animation:fade'],
    ])
      expect(
        rules.some((r) => r.sel.map((x) => x.trim()).includes(sel ?? '') && r.body.includes(prop ?? '')),
        `${sel} ${prop}`,
      ).toBe(true);
  });
});

/** Every .tsx file under src/app. */
function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? tsx(p) : p.endsWith('.tsx') ? [p] : [];
  });
}

describe('no text links', () => {
  it('uses rows and buttons instead of small coloured text links', () => {
    const app = new URL('../../src/app', import.meta.url).pathname;
    const found = tsx(app).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/className=(?:"|\{`)([^"`]*)/g)]
        .filter((m) => (m[1] ?? '').split(/\s+/).includes('link'))
        .map(() => f.slice(app.length + 1)),
    );
    expect(found).toEqual([]);
  });
  it('has no leftover .link styles', () => {
    expect(css).not.toMatch(/(^|[},\s])\.link\b/m);
  });
});

// Redesign A ("Quiet Ledger" tokens and type): one type scale, one font, three weights, tabular numbers, spacing and
// corner tokens, no outlines on surfaces, two shadows, and berry kept for what matters.
describe('redesign A: tokens and type', () => {
  /** The declarations of every rule whose selector list includes `sel` exactly. */
  const bodies = (sel: string): string[] =>
    [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
      .map((m) => m[2] ?? '');
  it('lays set-up out as Settings: grouped rows split by hairlines, no step on a card of its own (owner, 17 Dec)', () => {
    expect(bodies('.fgroup > * + *').join()).toContain('border-top:.5px solid var(--line)');
    // A picker is a row with its answer on the right; a number a row with its box on the right.
    expect(bodies('.fgroup div.f:has(> .pickbtn)').join()).toMatch(
      /flex-direction:row[\s\S]*justify-content:space-between/,
    );
    expect(bodies('.fgroup > label.f > input[type=number]').join()).toContain('text-align:right');
    // Set-up is split into a file per step (20 Dec): read as one.
    const SETUP = ['Flow', 'parts', 'ExerciseParts', 'DietStep', 'StudyStep', 'WeekStep'].map(
      (n) => `src/app/views/setup/${n}.tsx`,
    );
    for (const f of [SETUP, ['src/app/views/onboarding/about.tsx']]) {
      const src = f.map((x) => readFileSync(x, 'utf8')).join('\n');
      expect(src, f.join()).not.toContain('className="card about');
      expect(src, f.join()).toContain('fgroup');
      // Two questions side by side is the old form look.
      expect(src, f.join()).not.toContain('className="grid2"');
    }
  });
  it('keeps Exercise’s This week counts whole: wrapped between words at most, never a letter a line (13 Dec)', () => {
    expect(bodies('.thisweek .row .val').join()).toContain('min-width:min-content');
  });
  const root = /:root\{([^}]*)\}/.exec(css)?.[1] ?? '';
  it('has the type scale as tokens, sized by --fs, and the old sizes mapped onto it (no 18px)', () => {
    for (const [t, rem] of [
      ['display', '2.125'],
      ['title1', '1.75'],
      ['title2', '1.375'],
      ['head', '1.0625'],
      ['body', '1.0625'],
      ['sub', '.9375'],
    ])
      expect(root, t).toContain(`--t-${t}:calc(${rem}rem*var(--fs))`);
    // Phase L1: the two smallest have floors, so the 90% density never takes captions below 12px or overlines and tab
    // labels below 11px.
    expect(root).toContain('--t-cap:max(12px,calc(.8125rem*var(--fs)))');
    expect(root).toContain('--t-over:max(11px,calc(.6875rem*var(--fs)))');
    for (const [old, now] of [
      ['t1', 'cap'],
      ['t2', 'sub'],
      ['t3', 'body'],
      ['t4', 'head'],
      ['t5', 'title2'],
      ['t6', 'title1'],
    ])
      expect(root, old).toContain(`--${old}:var(--t-${now})`);
    expect(css).not.toContain('1.125rem');
  });
  it('uses one system font for headings and body, never the rounded one', () => {
    const stack = 'system-ui,-apple-system,"SF Pro Text","Segoe UI",Roboto,sans-serif';
    expect(root).toContain(`--body:${stack}`);
    expect(root).toContain('--display:var(--body)');
    expect(css).not.toContain('ui-rounded');
  });
  it('uses only the weights 400, 600 and 700, and bold text is 600 unless it is a title or a hero number', () => {
    const weights = [...css.matchAll(/font-weight:\s*([^;}]+)/g)].map((m) => (m[1] ?? '').trim());
    expect(weights.length).toBeGreaterThan(20);
    expect([...new Set(weights)].filter((w) => !['400', '600', '700', 'inherit'].includes(w))).toEqual([]);
    expect(bodies('b').join()).toContain('font-weight:600');
    expect(bodies('h2').join()).toMatch(/font-size:var\(--t-head\)[\s\S]*font-weight:600/);
    expect(bodies('h1').join()).toContain('font-weight:700');
  });
  it('sets numbers in tabular figures everywhere', () => {
    expect(bodies('body').join()).toContain('font-variant-numeric:tabular-nums');
  });
  it('has the spacing, corner and shadow tokens, light and dark', () => {
    // Phase L1: the scale is drawn at the density --dens (90%, the owner's choice); --s1 stays 4px.
    expect(root).toMatch(/--fs:\.9;--dens:\.9;/);
    expect(root).toContain(
      '--s1:4px;--s2:calc(8px*var(--dens));--s3:calc(12px*var(--dens));--s4:calc(16px*var(--dens));--s5:calc(20px*var(--dens));--s6:calc(24px*var(--dens));--s8:calc(32px*var(--dens));--s12:calc(48px*var(--dens))',
    );
    expect(root).toContain('--r-ctl:12px;--r-card:18px;--r-sheet:28px;--r-full:999px');
    expect(root).toContain('--r1:var(--r-ctl);--r2:var(--r-card)');
    expect(root).toContain('--e1:0 1px 2px rgba(23,21,26,.05),0 6px 20px rgba(23,21,26,.07)');
    expect(root).toContain('--e2:0 2px 6px rgba(23,21,26,.08),0 16px 40px rgba(23,21,26,.16)');
    const dark = /:root\[data-mode="dark"\]\{([^}]*)\}/.exec(css)?.[1] ?? '';
    const early = /:root:not\(\[data-mode\]\)\{([^}]*)\}/.exec(css)?.[1] ?? '';
    for (const block of [dark, early]) {
      expect(block).toContain('--e1:0 0 0 1px rgba(255,255,255,.06)');
      expect(block).toContain('--e2:0 0 0 1px rgba(255,255,255,.08),0 16px 40px rgba(0,0,0,.5)');
    }
  });
  it('draws cards and tiles without outlines, and gives the shadows only to the hero and floating things', () => {
    // The tiles are the figure strip's separate tiles now (.tile went in the G review).
    for (const sel of ['.card', '.figs.wrap > div']) {
      expect(bodies(sel).join(), sel).toMatch(/border-radius:var\(--r-card\)/);
      expect(bodies(sel).join(), sel).not.toMatch(/border:1px/);
    }
    expect(bodies('.card').join()).toContain('padding:var(--s4)');
    // Gutter 20; the top clears the status bar now that no header sits above the page.
    expect(bodies('#app').join()).toMatch(/padding:calc\(var\(--s5\) \+ env\(safe-area-inset-top\)\) var\(--s5\)/);
    for (const sel of ['.card.hero', '.todayhero']) expect(bodies(sel).join(), sel).toContain('box-shadow:var(--e1)');
    for (const sel of ['.sheet .in', '#toast', '.fab'])
      expect(bodies(sel).join(), sel).toContain('box-shadow:var(--e2)');
    // The rest timer now sits in the workout dock, a bar: the bar colour and a hairline on top, no shadow.
    for (const sel of ['.wdock', '#wip']) {
      expect(bodies(sel).join(), sel).toMatch(/background:var\(--bar\);border-top:\.5px solid var\(--line\)/);
      expect(bodies(sel).join(), sel).not.toContain('box-shadow');
    }
    const e1 = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*var\(--e1\)/g)]
      .flatMap((m) => (m[1] ?? '').split(','))
      .map((s) => s.trim());
    // The segmented control's thumb is the one other thing that rests on e1 (spec 3.2, Segmented), and its stand-in
    // when Schedule's days go two rows on a narrow screen (Phase G).
    // Progress's food choices on two rows (G review, 320px) do the same, and so do the cardio sessions a week (Phase L2),
    // and the Recipes Filters sheet's Meal and Ready in on two rows (P4, 21 Dec), and other choices one per row at 200%
    // text (22 Dec: once for settings groups, You's views and Trends' range, once for the cards), Hold each rep's
    // five choices three or two to a row at large text (workout extras, 23 Dec), and a segment's options wrapped as
    // chips (readiness R1).
    expect(e1.sort()).toEqual([
      '.card.hero',
      '.cardiobox .seg button.on',
      '.daysbox .seg.days button.on',
      '.macbox .seg.sm button.on',
      '.rcsegbox .seg button.on',
      '.seg button.chip.on',
      '.seg button.on',
      '.seg button.on',
      '.seg.five button.on',
      '.seg.thumb::before',
      '.todayhero',
    ]);
  });
  it('keeps berry off steppers, add links, back links and row links', () => {
    // The back chevron is the NavBar's icon button now (.back is gone).
    // (.addrow went once every add link became a row.)
    for (const sel of ['.stp button', '.iconbtn', '.rowlink']) {
      const b = bodies(sel).join();
      expect(b, sel).not.toContain('var(--accent)');
      expect(b, sel).toMatch(/color:var\(--ink2?\)/);
    }
  });
  it('keeps gaps and paddings on the 4/8/12/16/20/24/32/48 scale in the rules this phase reworked', () => {
    const scale = new Set(['0', '4px', '8px', '12px', '16px', '20px', '24px', '32px', '48px']);
    for (const sel of [
      '.grid2',
      '.figs.wrap',
      '.chip',
      '.rowlink',
      '.callout',
      '.exact',
      '.chips',
      '.btn',
      '.wdock .rest',
      '.wdock .rest .ctl',
      '.sets',
      '.setr',
      '.pips',
      '#wip button',
      '.areapick',
      'input[type=number]',
      '.pickbtn',
      '.donestats',
    ]) {
      const b = bodies(sel).join(';');
      expect(b, sel).toMatch(/(gap|padding):/);
      for (const m of b.matchAll(/(?:^|;)(gap|padding(?:-[a-z]+)?):([^;]+)/g))
        for (const v of (m[2] ?? '').trim().split(/\s+/))
          expect(scale.has(v) || /^var\(--s\d+\)$/.test(v), `${sel} ${m[1]}: ${v}`).toBe(true);
    }
  });
  it('sets the exercise name and the set table head as the type scale says', () => {
    expect(bodies('.exn').join()).toMatch(/line-height:calc\(28 \/ 22\)[^;]*;letter-spacing:-\.015em/);
    expect(bodies('.seth').join()).toContain('letter-spacing:.06em');
  });
  it('uses --ink-3 and --r-sheet now that the ticks and sheets have them', () => {
    expect(bodies('.tick').join()).toContain('border:1.75px solid var(--ink-3)');
    expect(bodies('.sheet .in').join()).toContain('border-radius:var(--r-sheet) var(--r-sheet) 0 0');
  });
  it('lets paired buttons share a line equally, but never wider than the row, so large text can wrap', () => {
    expect(bodies('.btns.fill > *').join()).toContain('flex:1 1 0;min-width:fit-content');
  });
  it('makes rows 48px for one line and 54px for two (Phase L1 density: they were 52 and 60)', () => {
    expect(bodies('.row').join()).toContain('min-height:48px');
    expect(bodies('.rowbtn').join()).toContain('min-height:48px');
    expect(css).toMatch(/\.row:has\(> \.lbl > :nth-child\(2\)\)[^{]*\{min-height:54px\}/);
  });
});

// Redesign C: one sheet, one row, one tick, one of each control, and motion from the 3.5 tokens.
describe('redesign C: sheets, rows and feedback', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodies = (sel: string): string[] =>
    [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
      .map((m) => m[2] ?? '');
  const root = /:root\{([^}]*)\}/.exec(css)?.[1] ?? '';
  it('has the motion tokens', () => {
    expect(root).toContain(
      '--ease-out:cubic-bezier(.2,.8,.2,1);--ease-in-out:cubic-bezier(.4,0,.2,1);--d1:120ms;--d2:200ms;--d3:320ms',
    );
  });
  it('has no bounce, no rise on every screen change, and no scale on a press', () => {
    expect(plain).not.toMatch(/@keyframes (pop|enter)\b/);
    expect(plain).not.toMatch(/(^|[},\s])(\.pop|#app\.enter)\b/m);
    expect(plain).not.toMatch(/:active\{[^}]*scale/);
  });
  it('draws the sheet as the spec says: 28 corners, a 36×5 grabber, a 40% scrim, a slide up in 320ms', () => {
    // The scrim is its own layer, so dragging fades it by opacity rather than repainting a colour.
    expect(bodies('.sheet::before').join()).toContain('background:rgba(0,0,0,.4)');
    expect(bodies('.sheet::before').join()).toContain('opacity:var(--scrim,1)');
    // Touches on the scrim never scroll the page behind (older iOS ignores the scroll lock), but pinch-zoom still
    // works; the grabber and header take the drag.
    expect(bodies('.sheet').join()).toContain('touch-action:pinch-zoom');
    for (const sel of ['.sheet .grab', '.shead']) expect(bodies(sel).join(), sel).toContain('touch-action:none');
    // A closing sheet's copy sits under the next sheet.
    expect(bodies('.sheet.out').join()).toContain('z-index:9');
    // A full sheet is full height, not just allowed to be.
    // Full: up to just under the status bar, or the room above the keyboard if that is less.
    expect(bodies('.sheet .in:has(> .spage.full)').join()).toMatch(/(^|;)height:min\(calc\(100dvh/);
    expect(bodies('.sheet .in').join()).toContain('animation:up var(--d3) var(--ease-out)');
    // At most 60% of the screen, and never taller than the room above the keyboard (13 Dec).
    expect(bodies('.sheet .in').join()).toContain('max-height:min(60dvh,100%)');
    expect(bodies('.sheet .grab::before').join()).toMatch(/width:36px;height:5px/);
    expect(bodies('html.locked').join()).toContain('overflow:hidden');
    expect(bodies('.shead h2').join()).toMatch(/font-size:var\(--t-head\)[\s\S]*font-weight:600/);
  });
  it('draws the tick as a ring that fills, with a check drawn in 200ms after the 120ms fill', () => {
    expect(bodies('.tick').join()).toContain('width:24px;height:24px;border-radius:50%');
    expect(bodies('.tick path').join()).toContain(
      'stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset var(--d2) var(--ease-out) var(--d1)',
    );
    expect(bodies('.tick.on').join()).toContain('background:var(--good)');
    expect(bodies('.tick.sq').join()).toContain('width:44px;height:44px');
  });
  it('sets the segmented choice apart by weight too', () => {
    expect(bodies('.seg button').join()).toContain('font-weight:400');
    expect(bodies('.seg button.on').join()).toContain('font-weight:600');
  });
  it('makes chosen chips ink, badges a dot with no pill, and fields borderless on the fill', () => {
    expect(bodies('.chip.on').join()).toContain('background:var(--ink)');
    expect(bodies('.badge').join()).not.toContain('background');
    expect(bodies('.badge::before').join()).toContain('width:8px;height:8px');
    expect(bodies('input[type=text]').join()).toContain('border:0');
    expect(bodies('input[type=text]').join()).toContain('background:var(--fill)');
    expect(bodies('.toast').join() + bodies('#toast').join()).toContain('border-radius:var(--r-ctl)');
  });
  it('has no styles left for the controls it replaced', () => {
    for (const old of [
      '.pill',
      '.note',
      '.hint',
      '.tip',
      '.newbest',
      '.quiet',
      '.mini',
      '.btn.ghost',
      '.btn.danger',
      '.opt.on',
      '.edrow',
      '.pgrid',
      '.pickh',
      '#tip',
      '.setok svg',
      '.bigtick',
      '.navrow',
      '.dots',
      '.setok',
      '.opt input[type=radio]',
    ])
      expect(
        [...plain.matchAll(/([^{}@]+)\{/g)].some((m) => (m[1] ?? '').split(',').some((s) => s.trim() === old)),
        old,
      ).toBe(false);
  });
  it('uses none of the replaced classes on screen', () => {
    const app = new URL('../../src/app', import.meta.url).pathname;
    const gone = new Set([
      'ghost',
      'danger',
      'mini',
      'quiet',
      'pill',
      'note',
      'hint',
      'tip',
      'newbest',
      'bigtick',
      'pop',
    ]);
    const found = tsx(app).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/className=(?:"|\{`)([^"`]*)/g)]
        .flatMap((m) => (m[1] ?? '').split(/[\s'$?:{}]+/))
        .filter((c) => gone.has(c))
        .map((c) => `${f.slice(app.length + 1)}: ${c}`),
    );
    expect(found).toEqual([]);
  });
});

// Redesign D: Today. The week strip without arrows beside it, the timeline with a line for now, the figure strip and
// the add button; the sticky bar, the Day/Week switch and the folded "done" list are gone.
describe('redesign D: Today', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodies = (sel: string): string[] =>
    [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
      .map((m) => m[2] ?? '');
  it('lays the seven days across the strip, the chosen one an ink circle', () => {
    expect(bodies('.days').join()).toContain('grid-template-columns:repeat(7,minmax(0,1fr))');
    // 58px since Phase L1's density (it was 64).
    expect(bodies('.dayb').join()).toContain('min-height:58px');
    expect(bodies('.dayb.on .dn').join()).toContain('background:var(--ink)');
  });
  it('draws now as a 2px accent line with the time on a flag, taking no room of its own', () => {
    expect(bodies('.nowline').join()).toContain('height:0');
    expect(bodies('.nowline .nl::before').join()).toMatch(/height:2px;background:var\(--accent\)/);
    expect(bodies('.nowline .nl b').join()).toMatch(/background:var\(--accent\);color:var\(--accent-ink\)/);
  });
  it('makes the add button a round 56px ink button that floats on e2, above the tab bar', () => {
    const b = bodies('.fab').join();
    for (const x of [
      'position:fixed',
      'width:56px',
      'height:56px',
      'border-radius:var(--r-full)',
      'background:var(--ink)',
    ])
      expect(b, x).toContain(x);
    expect(b).toContain('box-shadow:var(--e2)');
    expect(b).toMatch(/bottom:calc\(49px \+ env\(safe-area-inset-bottom\)/);
  });
  it('keeps the week arc still when the phone asks for reduced motion', () => {
    expect(plain).toMatch(/@media \(prefers-reduced-motion:reduce\)\{\.dayarc circle\{transition:none\}\}/);
  });
  it('has no styles left for the parts of Today it replaced', () => {
    for (const old of [
      '.todaybar',
      '.todaybar.on',
      '.daynav .nav',
      '.nav',
      '.viewseg',
      '.dayb .miniring',
      '.chips.sm .chip',
    ])
      expect(
        [...plain.matchAll(/([^{}@]+)\{/g)].some((m) => (m[1] ?? '').split(',').some((s) => s.trim() === old)),
        old,
      ).toBe(false);
  });
  it('uses none of the replaced classes on Today', () => {
    const today = ['views/Today.tsx', 'views/today/Hero.tsx', 'views/today/Timeline.tsx', 'views/today/Habits.tsx'].map(
      (f) => readFileSync(new URL(`../../src/app/${f}`, import.meta.url), 'utf8'),
    );
    for (const gone of ['todaybar', 'addrow', 'viewseg', 'Show done', 'chip'])
      expect(
        today.some((t) => t.includes(gone)),
        gone,
      ).toBe(false);
  });
});

// Redesign E: workout mode. Full screen with its own bar, the set table, a dock at the bottom that the page leaves room
// for, and the "Workout in progress" bar; the exercise chips, the floating rest timer and the in-card dock are gone.
describe('redesign E: workout mode', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodies = (sel: string): string[] =>
    [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
      .map((m) => m[2] ?? '');
  it('docks the rest timer in a bar fixed to the bottom, with room left for it under the page', () => {
    const d = bodies('.wdock').join();
    for (const x of ['position:fixed', 'bottom:0']) expect(d, x).toContain(x);
    expect(bodies('#app.v-workout').join()).toMatch(/padding-bottom:calc\(98px \+ env\(safe-area-inset-bottom\)\)/);
    expect(bodies('body:has(.wdock .rest) #app.v-workout').join()).toMatch(/padding-bottom:calc\(178px/);
  });
  it('makes set rows 60px with 44px boxes and tick, numbers at 20px (no zoom on iPhone), done rows green', () => {
    expect(bodies('.setr').join()).toContain('min-height:60px');
    expect(bodies('.setr input.in').join()).toMatch(/height:var\(--tap\).*font-size:calc\(1\.25rem\*var\(--fs\)\)/);
    // Done rows are green: the good-soft ground fills the row (it wipes in from the left since Phase H).
    expect(bodies('.setr').join()).toContain('background-image:linear-gradient(var(--good-soft),var(--good-soft))');
    expect(bodies('.setr.done').join()).toContain('background-size:100% 100%');
    // The set to do next is outlined as a row; its boxes don't wear the focus ring's look (review E r1a #2).
    expect(bodies('.setr.cur').join()).toContain('box-shadow:inset 0 0 0 1.5px var(--ink-3)');
    expect(bodies('.setr.cur input.in').join()).not.toContain('box-shadow');
  });
  it('keeps every kg and reps box at least 44px wide: the table moves last time under the boxes when narrow', () => {
    expect(bodies('.seth').join()).toMatch(/minmax\(44px,1fr\) minmax\(44px,1fr\) 44px/);
    expect(bodies('.sets').join()).toContain('container-type:inline-size');
    expect(plain).toMatch(
      /@container \(max-width:[\d.]+em\)\{[^}]*grid-template-columns:28px minmax\(44px,1fr\) minmax\(44px,1fr\) 44px/,
    );
  });
  it('sets the exercise name as the page title in a workout (28/34, 700)', () => {
    expect(bodies('.wtitle').join()).toMatch(
      /font-size:var\(--t-title1\);line-height:calc\(34 \/ 28\);font-weight:700;letter-spacing:-\.02em/,
    );
  });
  it('lifts the add button and the toast over the "Workout in progress" bar', () => {
    expect(bodies('body:has(#wip) .fab').join()).toMatch(/bottom:calc\(102px/);
    expect(bodies('body:has(#wip) #app').join()).toContain('padding-bottom:210px');
  });
  it('has no styles left for the parts of Train it replaced', () => {
    for (const old of [
      '.exnav',
      '.exchip',
      '.exchip.on',
      '.exchip.done',
      '#rest',
      '#rest .box',
      '.restdock',
      '.restdock .box',
    ])
      expect(
        [...plain.matchAll(/([^{}@]+)\{/g)].some((m) => (m[1] ?? '').split(',').some((s) => s.trim() === old)),
        old,
      ).toBe(false);
  });
  it('uses none of the replaced parts on Train', () => {
    const train = ['views/train/Home.tsx', 'views/train/Workout.tsx', 'views/train/Done.tsx'].map((f) =>
      readFileSync(new URL(`../../src/app/${f}`, import.meta.url), 'utf8'),
    );
    for (const gone of ['exchip', 'restdock', 'stp', 'gymShowAll', 'Whole workout', 'Or do a different one', 'eyebrow'])
      expect(
        train.some((t) => t.includes(gone)),
        gone,
      ).toBe(false);
  });
});

describe('redesign F: Settings and where features live', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodies = (sel: string): string[] =>
    [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
      .map((m) => m[2] ?? '');
  const src = (f: string): string => readFileSync(new URL(`../../src/app/${f}`, import.meta.url), 'utf8');
  it('draws row icons in a 30px tile, radius 8, on the fill, with the divider starting at the title', () => {
    expect(bodies('.itile').join()).toMatch(/width:30px;height:30px;border-radius:8px;background:var\(--fill\)/);
    expect(bodies('.row:has(> .lead > .itile)').join()).toContain('--inset:42px');
  });
  it('puts each Settings section under an overline on the page ground, 24px apart', () => {
    expect(bodies('.sgroup').join()).toMatch(/gap:var\(--s2\);margin-top:var\(--s3\)/);
  });
  it('has no styles left for the four-palette picker or the old Settings menu', () => {
    for (const old of ['.looks', '.look', '.look.on', '.card.navlist', '.card.navlist > h2'])
      expect(
        [...plain.matchAll(/([^{}@]+)\{/g)].some((m) => (m[1] ?? '').split(',').some((s) => s.trim() === old)),
        old,
      ).toBe(false);
  });
  it('leaves no single-choice chips on the Settings pages and the pages that moved', () => {
    for (const f of [
      'views/settings/index.tsx',
      'views/settings/schedule.tsx',
      'views/settings/workouts.tsx',
      'views/settings/targets.tsx',
      'components/PlanLength.tsx',
    ]) {
      const t = src(f);
      expect(t, f).not.toMatch(/<Chips\b/);
      // RadioGrid with `wrap` draws chips.
      expect(t, f).not.toMatch(/<RadioGrid(?:(?!\/>)[\s\S])*\swrap\s(?:(?!\/>)[\s\S])*\/>/);
      // ChoiceField on a page opened below its field; Settings pages use sheets now.
      if (f.startsWith('views/settings/')) expect(t, f).not.toContain('ChoiceField');
    }
  });
  it('has no date-only page sheet: in a sheet a date is a step; on a page every picker has one sheet (Phase G)', () => {
    expect(src('components/pickers.tsx')).not.toContain('DateSheet');
    expect(src('lib/ui.ts')).not.toMatch(/k: 'date'/);
    // Phase G moved set-up's pickers into sheets: nothing opens inline below its field any more.
    expect(src('components/pickers.tsx')).not.toMatch(/datepick|open && !st\.inSheet/);
    expect(src('styles.css')).not.toContain('.pick.datepick');
  });
});

describe('redesign G: Study, Eat, Progress, set-up and copy', () => {
  const src = (f: string): string => readFileSync(new URL(`../../src/app/${f}`, import.meta.url), 'utf8');
  // Phase L5: a hero's class can be built (the study timer takes its plan's shade).
  const heroes = (t: string): number => (t.match(/className=(?:"|\{`)card hero\b/g) ?? []).length;
  it('gives Study and Diet one hero each, built like Today’s, and Trends none', () => {
    // Study's hero is the timer (one card for each of its two states, never both).
    expect(heroes(src('components/StudyTimer.tsx'))).toBe(2);
    expect(src('views/Study.tsx')).not.toMatch(/className="card\b/);
    // Three forms of the one hero (18 Dec; batch E): protein with macros, meals ticked with "Tick meals", the aims with
    // "Just show my targets"; only one at a time.
    expect(heroes(src('views/Food.tsx'))).toBe(3);
    // Phase L1: Progress is no longer a tab; its charts are pages (Trends) and sections, with no hero.
    expect(heroes(src('views/Progress.tsx'))).toBe(0);
    expect(heroes(src('views/Week.tsx'))).toBe(0);
    for (const f of ['views/Study.tsx', 'views/Food.tsx', 'views/Progress.tsx', 'views/Week.tsx'])
      expect(src(f), f).not.toMatch(/className="card"/);
    expect(src('styles.css')).toMatch(/:is\(\.todayhero,\.tabhero\) h2\.daytitle\{/);
  });
  it('shows figures as number tiles, shared with Today', () => {
    // Phase L5 (design), deliberately: Study's figures are each study plan's card (its own target and exams), not
    // tiles of one target and one exam.
    // Nutrition says its carbs, fat and fibre in the hero's line since 14 Dec (no tiles to open).
    for (const f of ['views/Progress.tsx', 'views/today/Hero.tsx']) expect(src(f), f).toContain('<NumberTiles');
    expect(src('views/Study.tsx')).toContain('className="plans"');
    expect(src('views/Progress.tsx')).not.toMatch(/className="tile"|<Chips\b/);
  });
  it('draws empty states as a faint, inert example with one line (Progress); a week’s chart is never made up', () => {
    expect(src('components/Charts.tsx')).toMatch(/className="sampleart" aria-hidden="true" inert/);
    expect(src('styles.css')).toMatch(/\.sampleart\{[^}]*opacity:\.3/);
    expect(src('views/Progress.tsx')).toContain('<Ghost');
    // Combined review, 14 Dec: Study's and Nutrition's week charts show the real (empty) weeks, never example bars.
    for (const f of ['views/Study.tsx', 'views/Food.tsx']) expect(src(f), f).not.toMatch(/<Ghost|GHOST_/);
  });
  it('draws the week grid as fills, not "0/4" text', () => {
    const t = src('views/Week.tsx');
    expect(t).not.toMatch(/\{c\.done\}\/\{c\.total\}/);
    expect(t).toContain('<Fill');
    expect(src('styles.css')).toMatch(/\.weekgrid td \.fill\{[^}]*height:var\(--p\)/);
  });
  // Phase L2 replaced the long set-up: first run is a name and the areas; each area chosen is set up on its own tab,
  // and an area switched off asks nothing (its card shows only while the area is on).
  it('asks only About you (names, @handle and the areas) at first, and each area’s set-up only while it is on', () => {
    const t = src('views/onboarding/index.tsx');
    expect(t).toContain('<AboutYou');
    expect(src('views/onboarding/steps.tsx')).not.toContain('WeekStep');
    expect(src('lib/areas.ts')).toMatch(/needsSetup = [^;]*areaOn\(area, c\) && /);
  });
});

describe('G review fixes', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const src = (f: string): string => readFileSync(new URL(`../../src/app/${f}`, import.meta.url), 'utf8');
  const selectors = [...plain.matchAll(/([^{}@]+)\{/g)].flatMap((m) => (m[1] ?? '').split(',').map((s) => s.trim()));
  it('keeps a hero’s heading overline at overline size, over the hero title rule (r1a #1)', () => {
    expect(selectors).toContain('.card.hero h2.over');
  });
  it('has no styles left for the classes the redesign removed (r1b #4)', () => {
    for (const old of [
      '.addrow',
      '.tiles',
      '.tile',
      '.headline',
      '.changes',
      '.macro',
      '.mbar',
      '.planline',
      '.weekline',
    ])
      expect(
        selectors.some((s) => s === old || s.startsWith(`${old} `) || s.startsWith(`${old}.`)),
        old,
      ).toBe(false);
  });
  it('gives a past week-grid cell an edge you can see (r1a #10)', () => {
    expect(plain).toMatch(
      /\.weekgrid td:is\(\.zero,\.part,\.full\):not\(\.future\)\{box-shadow:inset 0 0 0 1px var\(--ink-3\)\}/,
    );
  });
  it('shows unplanned study as a plain callout, with minutes padded (r1a #8)', () => {
    expect(src('views/Study.tsx')).not.toContain('callout warn studygap');
    // The padded minutes ("1 h 05") are checked in test/screens/words.test.ts.
  });
  it('leaves no code behind for what was removed (r1a #12, r1b #10, #11)', () => {
    expect(src('components/sheets/food.tsx')).not.toContain("split(' ')");
    // Phase L5: Study's banked line went with the single target (each plan's card says where it stands).
    expect(src('views/Study.tsx')).not.toMatch(/banked|The one helper line/);
    expect(src('views/Week.tsx').match(/from 'react'/g)?.length).toBe(1);
    // A pick sheet whose field has gone closes, rather than staying open and empty: e2e/tabs.spec.ts checks it.
  });
});

describe('redesign H: swipe and finishing touches', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodies = (sel: string): string[] =>
    [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
      .map((m) => m[2] ?? '');
  const reduced = [...plain.matchAll(/@media \(prefers-reduced-motion:reduce\)\{([\s\S]*?\})\s*\}/g)]
    .map((m) => m[1])
    .join('\n');
  it('leaves vertical scrolling (and pinch zoom) to the browser on a row that can be swiped', () => {
    expect(bodies('.row.sw').join()).toContain('touch-action:pan-y pinch-zoom');
    // A swiped row clips what slides inside it; the list itself doesn't, so the now line's label is never cut off.
    expect(bodies('.row.swl').join()).toContain('overflow:clip');
    expect(bodies('.timeline').join()).not.toContain('overflow:clip');
  });
  it('slides a swiped row back into place in 200ms, and at once with reduced motion', () => {
    expect(bodies('.row.swl > :not(.swa)').join()).toMatch(/transform:translateX\(var\(--sx/);
    expect(bodies('.row.swl > :not(.swa)').join()).toMatch(/transition:transform var\(--d2\) var\(--ease-out\)/);
    expect(reduced).toMatch(/\.row\.swl > :not\(\.swa\)[^{]*\{[^}]*transition:none/);
  });
  it('gives the actions readable colours in every palette', () => {
    for (const look of ALL) {
      const t = LOOKS[look].tokens as Record<string, string>;
      const pair = (a: string, b: string): number => contrast(rgb(t[a] ?? ''), rgb(t[b] ?? ''));
      expect(pair('bad', 'bg'), `${look} delete`).toBeGreaterThanOrEqual(4.5);
      expect(pair('ink2', 'bg'), `${look} move`).toBeGreaterThanOrEqual(4.5);
      expect(pair('ink', 'fill-2'), `${look} skip`).toBeGreaterThanOrEqual(4.5);
      expect(pair('on-good', 'good'), `${look} tick`).toBeGreaterThanOrEqual(4.5);
    }
    expect(bodies('.swa .bad').join()).toMatch(/background:var\(--bad\);color:var\(--bg\)/);
    expect(bodies('.swa .mid').join()).toMatch(/background:var\(--ink2\);color:var\(--bg\)/);
    expect(bodies('.swa .plain').join()).toMatch(/background:var\(--fill-2\);color:var\(--ink\)/);
    expect(bodies('.swa.start').join()).toMatch(/background:var\(--good\);color:var\(--on-good\)/);
  });
  it('wipes a finished set’s row green from left to right in 200ms (no wipe with reduced motion)', () => {
    const r = bodies('.setr').join();
    expect(r).toMatch(/background-image:linear-gradient\(var\(--good-soft\),var\(--good-soft\)\)/);
    expect(r).toContain('background-repeat:no-repeat');
    expect(r).toContain('background-size:0 100%');
    expect(r).toMatch(/transition:background-size var\(--d2\) var\(--ease-out\)/);
    expect(bodies('.setr.done').join()).toContain('background-size:100% 100%');
    // Unticked, it empties at once (as a tick does).
    expect(bodies('.setr:not(.done)').join()).toContain('transition-duration:0s');
    expect(reduced).toMatch(/\.setr[,{]/);
  });
});
