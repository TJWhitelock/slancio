// Sheets that change one thing in Settings (review L7): a target, the plan's dates, a study subject (the exam moved to
// the study plans' sheets, Phase L5: sheets/study.tsx), and
// saving the week to the calendar. Each opens from a row that shows the
// value, and nothing is saved until Save (a date opens as a second step inside the sheet).
import { type ReactNode, useState } from 'react';
import { num } from '../../../shared/model/dates.ts';
import type { NumSetting } from '../../../shared/model/types.ts';
import { SETTING_MAX } from '../../../shared/model/validate.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { timesMode } from '../../lib/areas.ts';
import { FIRST_MAX, LAST_MAX } from '../../lib/firstrun.ts';
import { kcalCheck, kcalCheckText, kcalStopText, kcalUseText } from '../../lib/kcalfloor.ts';
import { kcalRuleNow } from '../../lib/noloss.ts';
import { classesLabel } from '../../lib/plan.ts';
import { dateLimits, fieldDate } from '../../lib/pickers.ts';
import { renameAll } from '../../lib/rename.ts';
import { closeSheet, fail, focusWhenDrawn, go, type SettingKey, toast } from '../../lib/ui.ts';
import { BornField, DateField } from '../pickers.tsx';
import { Input, RadioGrid } from '../ui.tsx';
import { Suggest } from '../../views/onboarding/fields.tsx';
import { SheetPage } from './frame.tsx';

/** Each number's name (the row's title and the sheet's), the box's label, and how its value reads in the row. */
export const NUMS: Record<NumSetting, { t: () => string; f: string; v: (n: number) => string; step?: string }> = {
  kcal: { t: () => 'Calories a day', f: 'Calories a day (kcal)', v: (n) => `${n.toLocaleString('en-GB')} kcal` },
  protein: { t: () => 'Protein a day', f: 'Protein a day (g)', v: (n) => `${n} g` },
  carbs: { t: () => 'Carbs a day', f: 'Carbs a day (g)', v: (n) => `${n} g` },
  fat: { t: () => 'Fat a day', f: 'Fat a day (g)', v: (n) => `${n} g` },
  fibre: { t: () => 'Fibre a day', f: 'Fibre a day (g)', v: (n) => `${n} g` },
  studyMin: { t: () => 'Study minimum', f: 'Study minimum (h)', v: (n) => `${n} h`, step: '0.5' },
  lifts: { t: () => 'Lifts a week', f: 'Lifts a week', v: String },
  pilates: { t: classesLabel, f: '', v: String },
  brisk: { t: () => 'Activity minutes a week', f: 'Activity minutes a week', v: (n) => `${n} min` },
  steps: { t: () => 'Steps a day', f: 'Steps a day', v: (n) => n.toLocaleString('en-GB') },
};
const TEXTS = {
  className: { t: 'Name of your class', max: 30 },
  goal: { t: 'Your goal', max: 200 },
} as const;
const isNum = (k: SettingKey): k is NumSetting =>
  k !== 'className' && k !== 'goal' && k !== 'name' && k !== 'sex' && k !== 'born';

/** One number, the class's name or the goal. */
export function SettingSheet({ k }: { k: SettingKey }): ReactNode {
  const s = cfg().settings,
    [v, setV] = useState(String(s[k] ?? ''));
  if (isNum(k)) {
    const m = NUMS[k],
      // Calories (17 Dec): refused under the floor, Save off; under the lowest suggested, asked in place of Save.
      n = num(v),
      // The target the plan has now, left as it is, is never asked about again (review).
      floor = k === 'kcal' && n != null && n !== s.kcal ? kcalCheck(n, s.sex, kcalRuleNow()) : 'ok',
      // Said only once three digits are typed, so typing "2000" doesn't announce "2" (review).
      say = n != null && n >= 100;
    return (
      <SheetPage
        title={m.t()}
        save={{
          l: 'Save',
          off: floor !== 'ok',
          on: () => {
            const n = num(v);
            // The same range the plan keeps (validate.ts), said before saving rather than cut down after.
            if (n == null || n < 0 || n > SETTING_MAX[k]) {
              fail(`Enter a number from 0 to ${SETTING_MAX[k]}`);
              return;
            }
            // Workouts and classes a week go through the week's own logic, which says when a raise counts from next
            // week; the rest are saved as they are (and say the same when a weekly one is raised mid-week).
            if (k === 'lifts' || k === 'pilates') A.setWeeklyTarget(k, n);
            else {
              A.setNumSetting(k, v);
              closeSheet();
            }
          },
        }}
      >
        <Input
          type="number"
          label={m.f || m.t()}
          value={v}
          onChange={setV}
          step={m.step}
          id={`set-${k}-box`}
          invalid={floor === 'stop' && say}
          describedBy={floor === 'ok' ? undefined : 'set-kcal-floor'}
        />
        {k === 'kcal' ? (
          // One live region, always there; filled when there is something to say.
          <p
            id="set-kcal-floor"
            role="status"
            className={floor === 'stop' && say ? 'err' : floor === 'check' && say ? undefined : 'sr'}
          >
            {!say || n == null
              ? ''
              : floor === 'stop'
                ? kcalStopText(s.sex, kcalRuleNow())
                : floor === 'check'
                  ? kcalCheckText(n, s.sex, kcalRuleNow())
                  : ''}
          </p>
        ) : null}
        {floor === 'check' && say && n != null ? (
          <div className="kcalask">
            <div className="acts">
              <button
                type="button"
                className="btn tonal"
                onClick={() => {
                  const box = document.getElementById(`set-${k}-box`);
                  if (box instanceof HTMLInputElement) {
                    box.focus();
                    box.select();
                  }
                }}
              >
                Change it
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  A.setNumSetting('kcal', v, { lowOk: true });
                  closeSheet();
                }}
              >
                {kcalUseText(n)}
              </button>
            </div>
          </div>
        ) : null}
        {k === 'kcal' && cfg().copy.kcalNote ? <small>{cfg().copy.kcalNote}</small> : null}
      </SheetPage>
    );
  }
  if (k === 'name') return <NameSheet />;
  if (k === 'sex') return <SexSheet />;
  if (k === 'born') return <BornSheet />;
  const m = TEXTS[k];
  return (
    <SheetPage
      title={m.t}
      save={{
        l: 'Save',
        on: () => {
          A.setTextSetting(k, v);
          closeSheet();
        },
      }}
    >
      <Input label={k === 'goal' ? 'Your goal, in your words' : m.t} value={v} onChange={setV} max={m.max} />
    </SheetPage>
  );
}

/** Your name, as About you asks it (15 Dec): first and last. */
function NameSheet(): ReactNode {
  const s = cfg().settings,
    [first, setFirst] = useState(s.name ?? ''),
    [last, setLast] = useState(s.lastName ?? '');
  return (
    <SheetPage
      title="Your name"
      save={{
        l: 'Save',
        on: () => {
          // As About you: a name with an @ is refused (it would look like a handle on Friends).
          if (first.includes('@') || last.includes('@')) {
            fail('Enter a name without @');
            return;
          }
          // One name everywhere (15 Dec): Friends gets it too. Set once, so no Undo; the focus goes to the row.
          closeSheet();
          focusWhenDrawn('#st-name-row');
          void renameAll(first, last).then((r) => {
            if (r.friends === 'saved') toast('Name saved, Friends too');
            else if (r.friends !== 'none') toast(`Name saved. ${r.friends}`);
          });
        },
      }}
    >
      <Input label="First name" value={first} onChange={setFirst} max={FIRST_MAX} autoComplete="given-name" />
      <Input label="Last name" value={last} onChange={setLast} max={LAST_MAX} autoComplete="family-name" />
    </SheetPage>
  );
}

export const SEX_NAMES = { female: 'Female', male: 'Male', unsaid: 'Prefer not to say' } as const;
/** Sex (15 Dec), as About you asks it (Female or Male): set once, for a plan made before it was asked. */
function SexSheet(): ReactNode {
  const [v, setV] = useState<'female' | 'male' | null>(null);
  return (
    <SheetPage
      title="Sex"
      save={{
        l: 'Save',
        off: !v,
        on: () => {
          if (v) A.setSex(v);
          closeSheet();
          focusWhenDrawn('#st-sex-row');
        },
      }}
    >
      <RadioGrid
        items={(['female', 'male'] as const).map((x) => ({ v: x, l: SEX_NAMES[x] }))}
        value={v}
        onPick={setV}
        label="Sex"
        wrap
      />
    </SheetPage>
  );
}

/** Born (17 Dec), as About you asks it: set once, for a plan made before it was asked. */
function BornSheet(): ReactNode {
  const [v, setV] = useState('');
  return (
    <SheetPage
      title="Born"
      save={{
        l: 'Save',
        off: !v,
        on: () => {
          A.setBorn(v);
          closeSheet();
          focusWhenDrawn('#st-born-row');
        },
      }}
    >
      <BornField label="Born" value={v} onChange={setV} />
    </SheetPage>
  );
}

/** When the plan starts (the calendar is a second step). How long training runs is on Your programme (14 Dec). */
export function PlanSheet(): ReactNode {
  const s = cfg().settings,
    [start, setStart] = useState(s.start);
  return (
    <SheetPage
      title="Plan"
      save={{
        l: 'Save',
        on: () => {
          A.savePlan(start, s.weeks);
          closeSheet();
        },
      }}
    >
      <DateField label="Plan start date" value={start} onChange={setStart} {...dateLimits('start', s.start)} />
      {/* What the date does, and a way to where the length is set now (r1a #6). */}
      <small>Days before it don't count towards your targets.</small>
      {/* Only with training on: Your programme is an Exercise page (programme review M1). */}
      {s.track.train ? (
        <button
          type="button"
          className="btn text sm self-start"
          onClick={() => {
            closeSheet();
            go('more', 'programme');
          }}
        >
          How long training runs: Your programme
        </button>
      ) : null}
    </SheetPage>
  );
}

/** A study subject to tag sessions with. */
export function SubjectSheet(): ReactNode {
  const [name, setName] = useState('');
  return (
    <SheetPage title="Add a subject" save={{ l: 'Add', on: () => A.addSubject(name, 'sheet'), off: !name.trim() }}>
      <Input label="Subject" value={name} onChange={setName} placeholder="e.g. Subject A" max={40} />
      <small>Removing a subject later keeps the hours already logged under it.</small>
    </SheetPage>
  );
}

/** Saves the week as a calendar file (the detail that used to sit in a paragraph on the Settings hub). */
export function CalendarSheet(): ReactNode {
  return (
    <SheetPage
      title="Add to Calendar"
      save={{
        l: 'Save file',
        on: () => {
          A.saveCalendar();
          closeSheet();
        },
      }}
    >
      {timesMode() ? (
        <p>
          Saves your timed gym, study and to-do blocks as a calendar file that repeats each week until the plan ends.
          Open it to add them to your phone's calendar, which reminds you 10 minutes before gym and study.
        </p>
      ) : (
        <p>
          Saves your timed to-do blocks as a calendar file that repeats each week until the plan ends. Open it to add
          them to your phone's calendar. Gym and study have no set times with Just the days, so they aren’t in it.
        </p>
      )}
      <small>If you change your schedule later, delete the old events and save the file again.</small>
    </SheetPage>
  );
}

/** "From 7 Dec 2026 · 26 weeks": the plan row's value. */
export const planValue = (): string => {
  const s = cfg().settings;
  return `From ${fieldDate(s.start)}`;
};

/** Settings → Nutrition → Work my targets out again (17 Dec): the calculator, from the answers kept and the latest
 *  weight; "Use these targets" sets them (and keeps or clears the answers) at once. */
export function CalcSheet(): ReactNode {
  const s = cfg().settings;
  return (
    <SheetPage title={s.calc ? 'Work my targets out again' : 'Work out my targets'} cancel>
      <Suggest
        kcal={s.track.kcal}
        onUse={(v) => {
          A.setFoodTargets(v);
          closeSheet();
        }}
      />
    </SheetPage>
  );
}
