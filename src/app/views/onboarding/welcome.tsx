// The first screen (14 Dec; revamped 17 Dec, owner): what Slancio does, in a line and three rows in the tabs' colours, a
// small made-up example day, and Get started at the foot of the screen, with a profile file to import and how data is
// handled under it.
import { useRef, useState, type ReactNode } from 'react';
import { sync } from '../../lib/sync.ts';
import { go, openSheet, toast } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Logo } from '../../components/Logo.tsx';
import { FilePick } from '../../components/ui.tsx';
import { KeptCard } from '../../components/KeptCard.tsx';
import { Book, Dumbbell, Utensils } from '../../components/icons.tsx';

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
    s: 'Calories and protein from your aim',
  },
  { cls: 's-study', icon: <Book />, b: 'Study fitted round your week', s: 'Blocks, exams and a pace you can keep' },
];

/** How data is handled (first-run review, 14 Dec), in a sheet from the line at the foot (17 Dec). */
const DATA_LINES = [
  'Your plan is stored with Cloudflare until you delete it, and this phone keeps a copy so it works offline.',
  "Other people who use Slancio can't see your plan, unless you share parts of it in What I share; anyone can find you on Friends by your name, @handle and photo.",
  'The person who runs Slancio has admin access to the database for support.',
  'You can download or delete everything at any time, under Backup and export.',
];

/** A made-up day, to show what the app is like (labelled "Example"; read out as one line). */
function ExampleDay(): ReactNode {
  return (
    <div
      className="exday"
      role="img"
      aria-label="Example: Tuesday. Breakfast with 20 g protein done, Lower A done, study to do."
    >
      <div className="exhead" aria-hidden="true">
        <b>Tuesday</b>
        <span className="extag">Example</span>
      </div>
      <ul aria-hidden="true">
        <li className="s-eat">
          <span className="tm">07:30</span>
          <i className="on" />
          Breakfast · 20 g protein
        </li>
        <li className="s-train">
          <span className="tm">18:00</span>
          <i className="on" />
          Lower A · 45 min
        </li>
        <li className="s-study">
          <span className="tm">19:30</span>
          <i />
          Study · 1 h
        </li>
      </ul>
    </div>
  );
}

export function Welcome({ onStart }: { onStart: () => void }): ReactNode {
  const [importing, setImporting] = useState(false);
  return importing ? (
    <ImportBox onBack={() => setImporting(false)} />
  ) : (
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
        {/* After deleting everything, set-up is where the app lands: the old data can be restored from here. */}
        <KeptCard at="welcome" />
        {sync === 'offline' ? (
          <small>You are offline. You can still set up now; it saves to your account when you're back online.</small>
        ) : null}
        <button type="button" className="btn" onClick={onStart}>
          Get started
        </button>
        <button type="button" className="btn text sm self-center" onClick={() => setImporting(true)}>
          I was sent a profile file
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

/** After an import: Today from its top, with the focus on its title (Today is already the screen on record behind
    set-up, so nothing else resets the scroll). */
function start(): void {
  window.scrollTo(0, 0);
  go('today');
  requestAnimationFrame(() => document.querySelector<HTMLElement>('#app h1')?.focus({ preventScroll: true }));
}

function ImportBox({ onBack }: { onBack: () => void }): ReactNode {
  const [txt, setTxt] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const run = (): void => {
    const f = file.current?.files?.[0];
    if (f) {
      if (f.size > A.MAX_FILE) {
        toast('That file is too large');
        return;
      }
      f.text().then(
        (t) => {
          if (A.restoreFrom(t)) start();
        },
        () => toast('Could not read that file'),
      );
    } else if (txt.trim()) {
      if (A.restoreFrom(txt)) start();
    } else toast('Choose your profile file or paste its text');
  };
  return (
    <section className="card">
      <h1 className="h2">Import a profile</h1>
      <small>
        Choose the profile file you were sent. It sets up your schedule, workouts, meals and targets. You only do this
        once, and it saves to your account.
      </small>
      <FilePick inputRef={file} accept=".json,application/json,text/plain" label="Profile file" />
      <textarea
        rows={3}
        placeholder="Or paste the profile text here"
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
        aria-label="Profile text"
      />
      <button type="button" className="btn" onClick={run}>
        Import and start
      </button>
      <button type="button" className="btn tonal" onClick={onBack}>
        Back
      </button>
    </section>
  );
}
