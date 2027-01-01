// Exercise's set-up parts used by more than one page (moved from ExerciseStep, Your week 27 Dec): the experience and
// aims with their lines, "Main aim" with Which sport?, the session sheet, and the list of set sessions.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { today } from '../../../shared/model/dates.ts';
import {
  type Activity,
  type CardioExtra,
  type CardioPlan,
  type CardioSession,
  defaultCardio,
  MAX_EXTRA_SESSIONS,
  setExtra,
  setFixed,
} from '../../../shared/model/cardio.ts';
import { SessionEditor, type SessionPick } from '../../components/sheets/cardio.tsx';
import { stageFor } from '../../../shared/model/runwalk.ts';
import type { Exp } from '../../../shared/model/experience.ts';
import { ownMeta, ownTitle } from '../train/Cardio.tsx';
import { extraMeta, extraTitle } from '../../lib/cardiowords.ts';
import { SPORT_CHOICES } from '../../../shared/model/trainer.ts';
import * as F from '../../lib/flow.ts';
import { cfg } from '../../lib/docs.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { OptionList } from '../../components/ui.tsx';
import { usePageSheet } from '../../components/pickers.tsx';
import { closeSheet, fail, openSheet } from '../../lib/ui.ts';

type Set = (d: F.ExDraft) => void;

/** Experience and aims, each with one line under it (owner, 23 Dec: point 5). */
export const LEVELS: { v: NonNullable<F.ExDraft['level']>; l: string; meta: string }[] = [
  { v: 'new', l: 'New', meta: 'Never lifted, or only a little' },
  { v: 'back', l: 'Back after 3 months or more', meta: 'Lifted before, then stopped' },
  { v: 'some', l: 'Some', meta: 'Lifting regularly for under a year' },
  { v: 'experienced', l: 'Lots', meta: 'A year or more; you know the main lifts' },
];
export const AIMS: { v: NonNullable<F.ExDraft['aim']>; l: string; meta: string }[] = [
  { v: 'strength', l: 'Get stronger', meta: 'Lift heavier; fewer reps, longer rests' },
  { v: 'muscle', l: 'Build muscle', meta: 'Moderate weights, more sets' },
  // Tom, 31 Dec: trained exactly as Build muscle (splits.ts muscleAim).
  { v: 'recomp', l: 'Lose fat, build muscle', meta: 'Trains as Build muscle' },
  { v: 'general', l: 'General fitness', meta: 'A bit of everything' },
  { v: 'run', l: 'Help with a sport', meta: 'Training around your matches or races' },
];
/**
 * "What's your aim?" (mockups 1 and 3, 21 Dec): "Help with a sport" opens "Which sport?" under it on the same page,
 * nothing picked, each answer saying what it sets. Team and Racket sport offer "Add your match or training days", the
 * session sheet at Something else with nothing filled in; skipping it changes nothing.
 */
export function AimPage({
  d,
  set,
  advance,
  labelledBy,
}: {
  d: F.ExDraft;
  set: Set;
  advance: Set;
  /** The aims' heading, when it isn't the page's question (the slim first run's "Main aim"). */
  labelledBy?: string;
}): ReactNode {
  const id = useId(),
    aimTo = (v: NonNullable<F.ExDraft['aim']>): F.ExDraft => (v === d.aim ? d : { ...d, aim: v, sport: null }),
    // A match added here is a set session: Set sessions is answered Yes, so it is kept and listed there (bug 2).
    sheet = useSessionSheet(d, (n) => set(F.sessionAdded(d, n)));
  return (
    <>
      <div data-q="aim">
        <OptionList
          {...(labelledBy ? { labelledBy } : {})}
          items={AIMS}
          value={d.aim ?? null}
          onPick={(v) => set(aimTo(v))}
          onDone={(v) => advance(aimTo(v))}
        />
      </div>
      {d.aim === 'run' ? (
        <div className="f" data-q="sport">
          <span className="flab" id={id}>
            Which sport?
          </span>
          <OptionList
            labelledBy={id}
            items={SPORT_CHOICES}
            value={d.sport ?? null}
            onPick={(v) => set(F.pickSport(d, v))}
            onDone={(v) => advance(F.pickSport(d, v))}
          />
          {d.sport === 'team' || d.sport === 'racket' ? (
            <button
              type="button"
              className="btn text sm self-start"
              aria-haspopup="dialog"
              onClick={() => sheet.open('x', d.cardioExtra?.length ?? 0, undefined, 'other')}
            >
              Add your match or training days
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
/**
 * The session sheet in set-up (running batch 1; the lighter sheet, 20 Dec): add or change a set-day session, a walk or
 * something else, and with it the running question's answers when they were given there. `openDay` opens a day's
 * session, or adds one on that day.
 */
export function useSessionSheet(
  d: F.ExDraft,
  set: Set,
): {
  open: (k: 'f' | 'x', i: number, day?: number, act?: Activity) => void;
  openDay: (day: number) => void;
} {
  const id = useId(),
    list = d.cardioList ?? [],
    extra = d.cardioExtra ?? [],
    ans = F.runAnsOf(d),
    // What's open: a fixed session (f) or a walk or Other (x) by its place, or a new one (at the end).
    [at, setAt] = useState<{ k: 'f' | 'x'; i: number; day?: number; act?: Activity }>({ k: 'f', i: -1 }),
    [opened, setOpened] = useState(0),
    pick = useRef<SessionPick>(() => ({ ok: false, problem: '' })),
    cur = at.k === 'f' && at.i >= 0 ? list[at.i] : undefined,
    curX = at.k === 'x' ? extra[at.i] : undefined,
    taken = new Set(list.filter((x, i) => !(at.k === 'f' && i === at.i) && !x.any).map((x) => x.day)),
    put = (l: CardioSession[], x: CardioExtra[], e?: Exp): void =>
      set({
        ...d,
        cardioList: l,
        cardioExtra: x,
        ...(e ? { cardioExp: { ...d.cardioExp, run: e } } : {}),
      });
  usePageSheet(id, {
    title: cur ? ownTitle(cur) : curX ? extraTitle(curX) : 'Add a session',
    body: (
      <SessionEditor
        key={opened}
        light
        // The cardio picked on the Cardio page comes first (batch D), and How hard's lines follow the plan's setting.
        mine={[...(d.cardioActs ?? []), ...(d.cardioMore?.includes('class') ? (['class'] as Activity[]) : [])]}
        afterHard={exerciseOf(cfg()).plan?.cardio?.noHardBeforeLegs ?? true}
        askTime
        start={cur}
        {...(curX ? { startExtra: curX } : {})}
        {...(at.day != null && !cur && !curX ? { day: at.day } : {})}
        {...(at.act && !cur && !curX ? { act: at.act } : {})}
        extras={list.length < 7 || extra.length < MAX_EXTRA_SESSIONS || !!curX}
        taken={taken}
        pick={pick}
        run={{ ...(ans ? { ans } : {}), onLadder: ans != null && stageFor(ans) != null }}
      />
    ),
    set: () => {
      const got = pick.current();
      if (!got.ok) {
        fail(got.problem);
        return;
      }
      if ('x' in got) {
        const r = setExtra({ ...defaultCardio(today()), extra }, got.x);
        if (!r.ok) {
          fail(r.reason === 'too-many' ? 'Up to ten walks and others.' : 'Check the session.');
          return;
        }
        put(list, r.plan.extra ?? []);
        closeSheet();
        return;
      }
      const base: CardioPlan = {
          ...defaultCardio(today()),
          own: true,
          fixed: list.filter((_, i) => !(at.k === 'f' && i === at.i)),
        },
        r = setFixed(base, { ...got.s, ...(cur ? { id: cur.id } : {}) });
      if (!r.ok) {
        fail(r.reason === 'too-many' ? 'Up to seven sessions a week.' : 'Check the session.');
        return;
      }
      const next = [...list];
      const made =
        r.plan.fixed.find((x) => !list.some((y, i) => !(at.k === 'f' && i === at.i) && y.id === x.id)) ??
        r.plan.fixed.at(-1);
      if (!made) return;
      if (cur) next[at.i] = made;
      else next.push(made);
      put(next, extra, got.exp);
      closeSheet();
    },
    setLabel: cur || curX ? 'Done' : 'Add',
  });
  useEffect(() => {
    if (opened) openSheet({ k: 'pick', id });
  }, [opened, id]);
  const open = (k: 'f' | 'x', i: number, day?: number, act?: Activity): void => {
    setAt({ k, i, ...(day != null ? { day } : {}), ...(act ? { act } : {}) });
    setOpened((x) => x + 1);
  };
  return {
    open,
    openDay: (day) => {
      const f = list.findIndex((x) => x.day === day && !x.any),
        x = extra.findIndex((e) => e.days.includes(day) && e.act === 'other');
      if (f >= 0) open('f', f);
      else if (x >= 0) open('x', x);
      else open(list.length < 7 ? 'f' : 'x', list.length < 7 ? list.length : extra.length, day);
    },
  };
}

/**
 * Your own cardio week in set-up (running batch 1): each session a row ("Run 10 km", "Saturday · keep the same") that
 * opens the session sheet, with remove, and "Add a session". Up to seven, and up to ten walks and Others besides (C8:
 * on several days or every day, outside the seven). `addNow` opens the sheet for a new one each time it goes up.
 */
/** A session's line with its time of day after its day ("Saturday · 10:00 · hard effort"), when it has one. */
const withTime = (meta: string, at?: string): string => {
  if (!at) return meta;
  const [day, ...rest] = meta.split(' · ');
  return [day, at, ...rest].filter(Boolean).join(' · ');
};
export function OwnCardioList({
  d,
  set,
  addNow = 0,
  labelledBy,
  addLabel,
  noWalks = false,
}: {
  d: F.ExDraft;
  set: Set;
  addNow?: number;
  /** The question it answers (F9: "Anything on a fixed day?" on Your cardio week). */
  labelledBy?: string;
  /** The add row's words with nothing added yet (F9: "Add something fixed"). */
  addLabel?: string;
  /** Walk liked on the Cardio page (F3): its walks are asked above, not listed here. */
  noWalks?: boolean;
}): ReactNode {
  const list = d.cardioList ?? [],
    extra = d.cardioExtra ?? [],
    sheet = useSessionSheet(d, set),
    any = list.length + extra.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: opened once each time it goes up, not on each redraw
  useEffect(() => {
    if (addNow) sheet.open(list.length < 7 ? 'f' : 'x', list.length < 7 ? list.length : extra.length);
  }, [addNow]);
  const row = (key: string, title: string, meta: string, open: () => void, remove: () => void) => (
    <div key={key} className="row subjrow">
      <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={open}>
        <span className="lbl">
          <span className="what">{title}</span>
          <small>{meta}</small>
        </span>
      </button>
      <button type="button" className="iconbtn x" aria-label={`Remove ${title}`} onClick={remove}>
        ×
      </button>
    </div>
  );
  return (
    <div
      className="list group"
      data-q="cardio-list"
      {...(labelledBy ? { role: 'group', 'aria-labelledby': labelledBy } : {})}
    >
      {list.map((x, i) =>
        row(
          x.id,
          ownTitle(x),
          withTime(ownMeta(x), x.at),
          () => sheet.open('f', i),
          () => set({ ...d, cardioList: list.filter((_, j) => j !== i) }),
        ),
      )}
      {extra.map((x, i) =>
        noWalks && x.act === 'walk'
          ? null
          : row(
              x.id,
              extraTitle(x),
              withTime(extraMeta(x), x.at),
              () => sheet.open('x', i),
              () => set({ ...d, cardioExtra: extra.filter((_, j) => j !== i) }),
            ),
      )}
      {list.length < 7 || extra.length < MAX_EXTRA_SESSIONS ? (
        <button
          type="button"
          className="row rowb subjadd"
          aria-haspopup="dialog"
          data-q="cardio-add"
          onClick={() => sheet.open(list.length < 7 ? 'f' : 'x', list.length < 7 ? list.length : extra.length)}
        >
          <span className="lbl">
            <span className="what accent">+ {any ? 'Add another' : (addLabel ?? 'Add a session')}</span>
          </span>
        </button>
      ) : null}
    </div>
  );
}
