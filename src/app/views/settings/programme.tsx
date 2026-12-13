// Train → Pick a programme: pick a training programme by days, goal, experience, session length and gym or home. Using one replaces the
// workouts with its sessions (with Undo); everything already logged is kept.
import { useState, type ReactNode } from 'react';
import { cfg } from '../../lib/docs.ts';
import * as A from '../../lib/actions.ts';
import { RadioGrid } from '../../components/ui.tsx';
import {
  PROGRAMMES,
  buildProgramme,
  choices,
  lengthFor,
  notes,
  type Choice,
  type Goal,
  type Length,
  type Level,
  type Place,
} from '../../../shared/model/programmes.ts';
import { NavBar } from '../../components/NavBar.tsx';
import { Choices } from './parts.tsx';
import { words } from '../../lib/words.ts';

const GOALS: { v: Goal; l: string }[] = [
  { v: 'general', l: 'Strength and fitness' },
  { v: 'muscle', l: 'Build muscle' },
  { v: 'glute', l: 'Glute focus' },
];
const LEVELS: { v: Level; l: string }[] = [
  { v: 'new', l: 'New to lifting' },
  { v: 'some', l: 'Some experience' },
  { v: 'experienced', l: 'Experienced' },
];

/** A question with its words shown above the choices (the choices carry the same words for screen readers). */
function Q({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div className="q">
      <span className="ql" aria-hidden="true">
        {label}
      </span>
      {children}
    </div>
  );
}

/** How many weekdays have a gym slot in the schedule. */
const gymDays = (): number => Object.values(cfg().schedule).filter((list) => list.some((b) => b.kind === 'gym')).length;

function Option({
  c,
  length,
  place,
  goal,
  level,
}: {
  c: Choice;
  length: Length;
  place: Place;
  goal: Goal;
  level: Level;
}): ReactNode {
  const p = PROGRAMMES[c.id],
    b = buildProgramme(c, length, place),
    s = cfg().settings;
  if (!p || !b) return null;
  const mins = p.rotate ? 30 : length,
    // A rotating programme is always 30 minutes, so the length answer doesn't change it.
    current = s.prog === c.id && s.lifts === c.lifts && (p.rotate || s.progLen === length) && s.progPlace === place,
    slots = gymDays(),
    sets = Math.round(
      Object.values(b.workouts).reduce((n, w) => n + w.items.reduce((m, e) => m + e.sets, 0), 0) / b.order.length,
    );
  return (
    <section className="card prog" aria-labelledby={`pg-${c.id}-${c.lifts}-${c.cardio ?? 0}`}>
      <h2 id={`pg-${c.id}-${c.lifts}-${c.cardio ?? 0}`}>{p.name}</h2>
      <p className="m0">{p.who}</p>
      <p className="m0 num muted">
        {c.lifts} sessions a week · about {mins} min · about {sets} sets each
      </p>
      <p className="m0 num">
        {b.order.map((k) => b.workouts[k]?.name).join(', ')}
        {p.rotate && c.lifts > b.order.length ? ', in turn' : ''}
      </p>
      {notes(c, goal, length, place, level).map((n) => (
        <small key={n}>{n}</small>
      ))}
      {c.lifts > slots ? (
        <small>
          {slots === 0
            ? 'Your schedule has no gym slots yet.'
            : `Your schedule has gym slots on ${slots} ${slots === 1 ? 'day' : 'days'}.`}{' '}
          Add gym days to your schedule to fit {words(c.lifts)} sessions a week.
        </small>
      ) : null}
      {current ? (
        <p className="m0">
          <b>This is your programme now.</b>
        </p>
      ) : (
        <button
          type="button"
          className="btn tonal"
          onClick={() => {
            if (!A.applyProgramme(c, length, place)) return;
            // Train opens with the programme's first session: put the focus on its name.
            requestAnimationFrame(() => {
              const h =
                document.querySelector<HTMLElement>('#app h2.exn') ?? document.querySelector<HTMLElement>('#app h2');
              if (h) {
                if (!h.hasAttribute('tabindex')) h.tabIndex = -1;
                h.focus({ preventScroll: true });
              }
            });
          }}
        >
          {s.prog === c.id ? 'Use with these answers' : 'Use this programme'}
        </button>
      )}
    </section>
  );
}

export function Programme(): ReactNode {
  const s = cfg().settings;
  const [days, setDays] = useState(Math.min(5, Math.max(2, Math.round(s.lifts) || 3))),
    [goal, setGoal] = useState<Goal>('general'),
    [level, setLevel] = useState<Level>('some'),
    [asked, setLength] = useState<Length>(s.prog ? s.progLen : 45),
    [place, setPlace] = useState<Place>(s.prog ? s.progPlace : 'gym');
  const list = choices(days, goal, level),
    length = lengthFor(level, asked);
  return (
    <>
      <NavBar title="Pick a programme" />
      <p className="m0">
        Answer five questions and pick a starting programme. You can change any exercise afterwards, as with your own
        workouts.
      </p>
      <small>
        General guidance for healthy adults, based on published training research. It isn't personal medical advice. If
        you are pregnant, have a health condition, an injury or pain, or haven't been active for a long time, check with
        your GP or a physiotherapist first. Swap or skip any exercise that hurts.
      </small>
      <section className="card">
        <Q label="Days a week you can train">
          <RadioGrid
            label="Days a week you can train"
            items={[2, 3, 4, 5].map((v) => ({ v, l: String(v) }))}
            value={days}
            onPick={setDays}
          />
        </Q>
        <Q label="What you want from training">
          <Choices label="What you want from training" items={GOALS} value={goal} onPick={setGoal} />
        </Q>
        <Q label="Your experience">
          <Choices label="Your experience" items={LEVELS} value={level} onPick={setLevel} />
        </Q>
        <Q label="How long a session">
          <RadioGrid
            label="How long a session"
            items={([30, 45, 60] as const).map((v) => ({ v, l: `${v} min`, off: v === 60 && level === 'new' }))}
            value={length}
            onPick={setLength}
          />
          {level === 'new' ? <small>New to lifting: sessions stay at 45 minutes or less to start.</small> : null}
        </Q>
        <Q label="Where you train">
          <Choices
            label="Where you train"
            items={[
              { v: 'gym' as const, l: 'At a gym' },
              { v: 'home' as const, l: 'At home, with dumbbells and a bench' },
            ]}
            value={place}
            onPick={setPlace}
          />
        </Q>
      </section>
      {list.map((c) => (
        <Option
          key={`${c.id}-${c.lifts}-${c.cardio ?? 0}`}
          c={c}
          length={length}
          place={place}
          goal={goal}
          level={level}
        />
      ))}
      <small>
        Using a programme replaces your current workouts; you can undo it straight after. Everything you have logged is
        kept, and lifts you have done before keep their weights.
      </small>
    </>
  );
}
