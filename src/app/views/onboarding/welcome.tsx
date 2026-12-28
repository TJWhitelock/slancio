// The first screen (14 Dec; revamped 17 Dec, owner): what Slancio does, in a line and four rows in the tabs' colours, a
// small made-up example day, and Get started at the foot of the screen, with how data is handled under it.
import type { ReactNode } from 'react';
import { sync } from '../../lib/sync.ts';
import { openSheet } from '../../lib/ui.ts';
import { Logo } from '../../components/Logo.tsx';
import { Book, Dumbbell, Tick, Utensils } from '../../components/icons.tsx';
import { DayCard } from '../../components/DayCard.tsx';

/** What the app covers, one row each, in the tab's colour. */
const AREAS: { cls: string; icon: ReactNode; b: string; s: string }[] = [
  {
    cls: 's-train',
    icon: <Dumbbell />,
    b: 'Workouts that build week by week',
    s: 'Gym splits, cardio, an easier week built in',
  },
  {
    cls: 's-eat',
    icon: <Utensils />,
    b: 'Meals and targets worked out for you',
    s: 'Calories and protein from your weight aim',
  },
  { cls: 's-study', icon: <Book />, b: 'Study fitted round your week', s: 'Blocks, exams and a pace you can keep' },
  // The fourth area (#169), as "What should Slancio plan?" lists it (23 Dec rule: both list the same areas).
  { cls: 's-move', icon: <Tick />, b: 'Habits you want to keep up', s: 'Small things you want to do regularly' },
];

/** How data is handled (first-run review, 14 Dec), in a sheet from the line at the foot (17 Dec). */
const DATA_LINES = [
  'Your plan is stored with Cloudflare until you delete it, and this phone keeps a copy so it works offline.',
  "Other people who use Slancio can't see your plan, unless you share parts of it in What I share; anyone can find you on Friends by your name, username and photo.",
  'The person who runs Slancio has admin access to the database for support.',
  'You can delete everything at any time, under Export and delete.',
];

/** A made-up day, to show what the app is like (labelled "Example"; read out as one line). */
const ExampleDay = (): ReactNode => (
  <DayCard
    title="Tuesday"
    tag="Example"
    label="Example: Tuesday. Breakfast with 20 g protein done, Lower A done, study to do."
    rows={[
      { at: '07:30', label: 'Breakfast · 20 g protein', cls: 's-eat', done: true },
      { at: '18:00', label: 'Lower A · 45 min', cls: 's-train', done: true },
      { at: '19:30', label: 'Study · 1 h', cls: 's-study' },
    ]}
  />
);

export function Welcome({ onStart }: { onStart: () => void }): ReactNode {
  return (
    <section className="welcome3">
      <div className="whead">
        <Logo size={40} />
        <h1 tabIndex={-1}>Your whole day, on one plan</h1>
        <p>Training, meals and study, hour by hour.</p>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="wareas" role="list">
        {AREAS.map((a) => (
          <li key={a.cls} className={a.cls}>
            <span className="wic" aria-hidden="true">
              {a.icon}
            </span>
            <span>
              <b>{a.b}</b>
              <small>{a.s}</small>
            </span>
          </li>
        ))}
      </ul>
      <ExampleDay />
      <div className="wfoot">
        {sync === 'offline' ? (
          <small>You are offline. You can still set up now; it saves to your account when you're back online.</small>
        ) : null}
        <button type="button" className="btn" onClick={onStart}>
          Get started
        </button>
        <p className="wtrust">
          No ads or trackers ·{' '}
          <button
            type="button"
            className="textbtn sm"
            aria-haspopup="dialog"
            data-opener="welcome-data"
            onClick={() => openSheet({ k: 'about', title: 'How your data is handled', lines: DATA_LINES })}
          >
            How your data is handled
          </button>
        </p>
      </div>
    </section>
  );
}
