// Settings (the More tab): the palette, then pages for changing the plan and managing the account.
import type { ReactNode } from 'react';
import { ChevronRight } from '../../components/icons.tsx';
import { cfg } from '../../lib/docs.ts';
import { go, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { LOOKS } from '../../../shared/model/defaults.ts';
import type { Look as Palette } from '../../../shared/model/types.ts';

import { Targets } from './targets.tsx';
import { Schedule } from './schedule.tsx';
import { Programme } from './programme.tsx';
import { Workouts } from './workouts.tsx';
import { Meals } from './meals.tsx';
import { Look } from './look.tsx';
import { Track } from './track.tsx';
import { Data } from './data.tsx';
import { Privacy } from './privacy.tsx';
import { Guide } from './guide.tsx';
import { Notify } from './notify.tsx';
import { MealPlan } from './mealplan.tsx';
import { Shopping } from './shopping.tsx';

function NavRow({ k, t, d }: { k: string; t: string; d: string }): ReactNode {
  return (
    <button type="button" className="navrow" onClick={() => go('more', k)}>
      <span className="lbl">
        <b>{t}</b>
        <small>{d}</small>
      </span>
      <ChevronRight />
    </button>
  );
}

/** One card per palette: a small preview in its own colours, its name and whether it is light or dark. */
function Appearance(): ReactNode {
  const s = cfg().settings;
  return (
    <section className="card">
      <h2>Appearance</h2>
      <div className="looks">
        {(Object.keys(LOOKS) as Palette[]).map((k) => {
          const L = LOOKS[k],
            mode = L.dark ? 'Dark' : 'Light';
          return (
            <button
              type="button"
              key={k}
              className={`look${s.look === k ? ' on' : ''}`}
              onClick={() => A.setLook(k)}
              aria-label={`${L.name} palette, ${mode.toLowerCase()}`}
              aria-pressed={s.look === k}
            >
              <span className="prev" style={{ background: L.tokens.bg }} aria-hidden="true">
                <span style={{ background: L.tokens.accent }} />
              </span>
              <b>{L.name}</b>
              <small>{mode}</small>
            </button>
          );
        })}
      </div>
      <ul className="rows">
        <li className="row">
          <button
            type="button"
            className="rowbtn"
            role="switch"
            aria-checked={s.matchPhone}
            onClick={() => A.setMatchPhone(!s.matchPhone)}
          >
            <span className="lbl">
              <b>Match my phone</b>
              <small>Berry and Sage turn dark when your phone is in dark mode</small>
            </span>
            <span className={`switch${s.matchPhone ? ' on' : ''}`} aria-hidden="true" />
          </button>
        </li>
      </ul>
    </section>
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
    case 'programme':
      return <Programme />;
    case 'meals':
      return <Meals />;
    case 'look':
      return <Look />;
    case 'track':
      return <Track />;
    case 'data':
      return <Data />;
    case 'guide':
      return <Guide />;
    case 'privacy':
      return <Privacy />;
    case 'notify':
      return <Notify />;
    case 'mealplan':
      return <MealPlan />;
    case 'shopping':
      return <Shopping />;
    default:
      return (
        <>
          <h1>Settings</h1>
          <Appearance />
          <section className="card navlist">
            <h2>Your plan</h2>
            <NavRow
              k="track"
              t="What you track"
              d="Training, study, habits, weigh-ins, body and food: switch on what you use"
            />
            <NavRow k="schedule" t="Daily schedule" d="Add, change or remove blocks for each day" />
            <NavRow k="workouts" t="Workouts" d="Exercises, sets, reps and starting weights" />
            <NavRow k="meals" t="Meals" d="Meal options and the default for each day" />
            <NavRow
              k="targets"
              t="Targets and dates"
              d={
                [
                  s.track.food === 'off' ? '' : `${s.track.kcal ? `${s.kcal} kcal · ` : ''}${s.protein} g protein`,
                  s.track.study ? `${s.studyMin} h study` : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Start date and goal'
              }
            />
            <NavRow k="look" t="Habits" d="Your own habits, and what shows on Today" />
            <NavRow k="notify" t="Reminders" d="A notification in the morning and the evening, on this phone" />
          </section>
          <section className="card navlist">
            <h2>Your data</h2>
            <NavRow k="data" t="Backup and restore" d="Your account, backups, deleting and signing out" />
            <NavRow k="privacy" t="Your data and privacy" d="What is kept, where, and who can see it" />
            {c.copy.guide.length ? (
              <NavRow k="guide" t="The plan in one page" d="Goal, rules and when to see someone" />
            ) : null}
          </section>
          <section className="card">
            <h2>Your week in your calendar</h2>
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
