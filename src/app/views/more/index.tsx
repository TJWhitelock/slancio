// The More tab: a list of pages for changing the plan and managing the account.
import type { ReactNode } from 'react';
import { cfg } from '../../lib/docs.ts';
import { go, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';

import { Targets } from './targets.tsx';
import { Schedule } from './schedule.tsx';
import { Workouts } from './workouts.tsx';
import { Meals } from './meals.tsx';
import { Look } from './look.tsx';
import { Data } from './data.tsx';
import { Privacy } from './privacy.tsx';
import { Guide } from './guide.tsx';

function NavRow({ k, t, d }: { k: string; t: string; d: string }): ReactNode {
  return (
    <button type="button" className="navrow" onClick={() => go('more', k)}>
      <span className="lbl">
        <b>{t}</b>
        <small>{d}</small>
      </span>
    </button>
  );
}

export function More(): ReactNode {
  const c = cfg(),
    s = c.settings;
  switch (ui.morePage) {
    case 'targets':
      return <Targets />;
    case 'schedule':
      return <Schedule />;
    case 'workouts':
      return <Workouts />;
    case 'meals':
      return <Meals />;
    case 'look':
      return <Look />;
    case 'data':
      return <Data />;
    case 'guide':
      return <Guide />;
    case 'privacy':
      return <Privacy />;
    default:
      return (
        <>
          <h1>More</h1>
          <section className="card navlist">
            <NavRow k="schedule" t="Daily schedule" d="Add, change or remove blocks for each day" />
            <NavRow k="workouts" t="Workouts" d="Exercises, sets, reps and starting weights" />
            <NavRow k="meals" t="Meals" d="Meal options and the default for each day" />
            <NavRow
              k="targets"
              t="Targets and dates"
              d={`${s.kcal} kcal · ${s.protein} g protein · ${s.studyMin} h study`}
            />
            <NavRow k="look" t="Look and Today screen" d="Colour, and which habits show on Today" />
            <NavRow k="data" t="Backup and restore" d="Your account, backups, deleting and signing out" />
            <NavRow k="privacy" t="Your data and privacy" d="What is kept, where, and who can see it" />
            {c.copy.guide.length ? (
              <NavRow k="guide" t="The plan in one page" d="Goal, rules and when to see someone" />
            ) : null}
          </section>
          <section className="card">
            <h2>Reminders in your calendar</h2>
            <small>
              Saves your timed gym, study and to-do blocks as a calendar file that repeats each week until the plan
              ends. Open it to add them to your phone's calendar, which reminds you 10 minutes before gym and study. If
              you change your schedule later, delete the old events and save the file again.
            </small>
            <button type="button" className="btn ghost" onClick={A.saveCalendar}>
              Add my week to Calendar
            </button>
          </section>
        </>
      );
  }
}
