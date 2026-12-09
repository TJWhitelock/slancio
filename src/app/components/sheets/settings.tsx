// Sheets that change one thing in Settings (review L7): a target, the plan's dates, the exam, a study subject, the
// meal for a day, copying a day's schedule, and saving the week to the calendar. Each opens from a row that shows the
// value, and nothing is saved until Save (a date opens as a second step inside the sheet).
import { type ReactNode, useState } from 'react';
import { dayFull, num } from '../../../shared/model/dates.ts';
import { SLOTN } from '../../../shared/model/defaults.ts';
import type { NumSetting, Slot } from '../../../shared/model/types.ts';
import { SETTING_MAX } from '../../../shared/model/validate.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { classesLabel } from '../../lib/plan.ts';
import { dateLimits, fieldDate } from '../../lib/pickers.ts';
import { closeSheet, fail, type SettingKey } from '../../lib/ui.ts';
import { PlanLength } from '../PlanLength.tsx';
import { DateField } from '../pickers.tsx';
import { ChoiceRows, Input, RowBtn } from '../ui.tsx';
import { SheetPage } from './frame.tsx';

/** Each number's name (the row's title and the sheet's), the box's label, and how its value reads in the row. */
export const NUMS: Record<NumSetting, { t: () => string; f: string; v: (n: number) => string; step?: string }> = {
  kcal: { t: () => 'Calories a day', f: 'Calories a day (kcal)', v: (n) => `${n} kcal` },
  protein: { t: () => 'Protein a day', f: 'Protein a day (g)', v: (n) => `${n} g` },
  carbs: { t: () => 'Carbs a day', f: 'Carbs a day (g)', v: (n) => `${n} g` },
  fat: { t: () => 'Fat a day', f: 'Fat a day (g)', v: (n) => `${n} g` },
  fibre: { t: () => 'Fibre a day', f: 'Fibre a day (g)', v: (n) => `${n} g` },
  studyMin: { t: () => 'Study minimum', f: 'Study minimum (h)', v: (n) => `${n} h`, step: '0.5' },
  lifts: { t: () => 'Lifts a week', f: 'Lifts a week', v: String },
  pilates: { t: classesLabel, f: '', v: String },
  brisk: { t: () => 'Brisk minutes a week', f: 'Brisk minutes a week', v: (n) => `${n} min` },
  steps: { t: () => 'Steps a day', f: 'Steps a day', v: (n) => n.toLocaleString('en-GB') },
};
const TEXTS = {
  className: { t: 'Name of your class', max: 30 },
  goal: { t: 'Your goal', max: 200 },
} as const;
const isNum = (k: SettingKey): k is NumSetting => k !== 'className' && k !== 'goal';

/** One number, the class's name or the goal. */
export function SettingSheet({ k }: { k: SettingKey }): ReactNode {
  const s = cfg().settings,
    [v, setV] = useState(String(s[k]));
  if (isNum(k)) {
    const m = NUMS[k];
    return (
      <SheetPage
        title={m.t()}
        save={{
          l: 'Save',
          on: () => {
            const n = num(v);
            // The same range the plan keeps (validate.ts), said before saving rather than cut down after.
            if (n == null || n < 0 || n > SETTING_MAX[k]) {
              fail(`Enter a number from 0 to ${SETTING_MAX[k]}`);
              return;
            }
            A.setNumSetting(k, v);
            closeSheet();
          },
        }}
      >
        <Input type="number" label={m.f || m.t()} value={v} onChange={setV} step={m.step} />
        {k === 'kcal' && cfg().copy.kcalNote ? <small>{cfg().copy.kcalNote}</small> : null}
      </SheetPage>
    );
  }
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

/** When the plan starts (the calendar is a second step) and how long it runs. */
export function PlanSheet(): ReactNode {
  const s = cfg().settings,
    [start, setStart] = useState(s.start),
    [weeks, setWeeks] = useState(s.weeks);
  return (
    <SheetPage
      title="Plan"
      size="full"
      save={{
        l: 'Save',
        on: () => {
          A.savePlan(start, weeks);
          closeSheet();
        },
      }}
    >
      <DateField label="Plan start date" value={start} onChange={setStart} {...dateLimits('start', s.start)} />
      <PlanLength weeks={weeks} start={start} exam={s.exam} onPick={setWeeks} />
    </SheetPage>
  );
}

/** The exam's name and date (which can be cleared). */
export function ExamSheet(): ReactNode {
  const s = cfg().settings,
    [name, setName] = useState(s.examName),
    [date, setDate] = useState(s.exam);
  return (
    <SheetPage
      title="Exam"
      save={{
        l: 'Save',
        on: () => {
          A.saveExam(name, date);
          closeSheet();
        },
      }}
    >
      <Input label="Exam name" value={name} onChange={setName} max={60} placeholder="e.g. Practice Exam" />
      <DateField label="Exam date" value={date} onChange={setDate} optional {...dateLimits('exam', s.exam)} />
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

/** The planned meal for one slot on one weekday: picking one saves it. */
export function MealPickSheet({ weekday, slot }: { weekday: number; slot: Slot }): ReactNode {
  const c = cfg(),
    now = c.picks[weekday]?.[slot] ?? '',
    items = [...c.meals[slot].map((o) => ({ v: o.id, l: o.n })), { v: 'out', l: 'Eating out' }];
  return (
    <SheetPage title={`${dayFull(weekday)}, ${SLOTN[slot].toLowerCase()}`} done>
      <ChoiceRows label={`${dayFull(weekday)}, ${SLOTN[slot].toLowerCase()}`}>
        {items.map((x) => (
          <RowBtn
            key={x.v}
            title={x.l}
            checked={x.v === now}
            onClick={() => {
              A.setPick(weekday, slot, x.v);
              closeSheet();
            }}
          />
        ))}
      </ChoiceRows>
    </SheetPage>
  );
}

/** Copies one weekday's schedule onto another (with Undo). */
export function CopyDaySheet({ weekday }: { weekday: number }): ReactNode {
  const days = [1, 2, 3, 4, 5, 6, 0].filter((x) => x !== weekday),
    [to, setTo] = useState(days[0] ?? 0);
  return (
    <SheetPage
      title={`Copy ${dayFull(weekday)}`}
      save={{
        l: 'Copy',
        on: () => {
          A.copySchedule(weekday, to);
          closeSheet();
        },
      }}
    >
      <ChoiceRows label={`Copy ${dayFull(weekday)}'s schedule to`}>
        {days.map((x) => (
          <RowBtn key={x} title={dayFull(x)} checked={x === to} onClick={() => setTo(x)} />
        ))}
      </ChoiceRows>
      <small>Replaces what is on {dayFull(to)} from now on.</small>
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
      <p>
        Saves your timed gym, study and to-do blocks as a calendar file that repeats each week until the plan ends. Open
        it to add them to your phone's calendar, which reminds you 10 minutes before gym and study.
      </p>
      <small>If you change your schedule later, delete the old events and save the file again.</small>
    </SheetPage>
  );
}

/** "From 7 Dec 2026 · 26 weeks": the plan row's value. */
export const planValue = (): string => {
  const s = cfg().settings;
  return `From ${fieldDate(s.start)} · ${s.weeks} weeks`;
};
