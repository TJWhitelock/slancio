// Train → Programme → the personal trainer (Phase K): five questions, then the split that suits them with the reason,
// and every split as a card with its trade-offs (Phase L4: the prebuilt splits of splits.ts, and "Your own"). It only suggests: nothing changes until a split is chosen, and then a
// sheet asks whether it carries on with no end date (the default) or runs for a block of weeks, with Undo after.
// Pick a programme (the full list of programmes) is one row away. Set-up's training step uses the same questions.
import { useState, type ReactNode } from 'react';
import { cfg } from '../../lib/docs.ts';
import { answers } from '../../lib/coaching.ts';
import { go, openSheet } from '../../lib/ui.ts';
import { RadioGrid, RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Clipboard } from '../../components/icons.tsx';
import { Choices, Group, Tile } from './parts.tsx';
import type { Level, Place } from '../../../shared/model/programmes.ts';
import {
  cleanAnswers,
  numWord,
  recommend,
  type Aim,
  type Answers,
  type SplitCard,
  type SplitId,
} from '../../lib/trainer.ts';
import { DN } from '../../../shared/model/dates.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { startOwn } from '../../lib/ownedit.ts';

const LEVELS: { v: Level; l: string }[] = [
  { v: 'new', l: 'New to lifting' },
  { v: 'some', l: 'Some experience' },
  { v: 'experienced', l: 'Experienced' },
];
const AIMS: { v: Aim; l: string }[] = [
  { v: 'strength', l: 'Get stronger' },
  { v: 'muscle', l: 'Build muscle' },
  { v: 'general', l: 'General fitness' },
];
const PLACES: { v: Place; l: string }[] = [
  { v: 'gym', l: 'At a gym' },
  { v: 'home', l: 'At home, with dumbbells and a bench' },
];
/** Things to avoid, as words matched against exercise names (trainer.ts avoids). */
const AVOID: { w: string; l: string }[] = [
  { w: 'squat', l: 'Squats' },
  { w: 'deadlift', l: 'Deadlifts' },
  { w: 'lunge', l: 'Lunges' },
  { w: 'overhead', l: 'Overhead pressing' },
  { w: 'bench', l: 'Bench press' },
];

/** The answers to start from: the ones given before, else what the plan says (workouts a week, length, place). */
export function startAnswers(): Answers {
  const s = cfg().settings;
  return (
    answers() ??
    cleanAnswers({
      days: s.lifts,
      length: s.prog ? s.progLen : 45,
      level: 'some',
      aim: 'general',
      place: s.prog ? s.progPlace : 'gym',
      avoid: [],
    })
  );
}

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

/** The five questions: days, experience, aim, gym or home, and things to avoid. (Phase K asked how long a session too;
 *  since Phase L4 the prebuilt splits set their own length, so the card says it instead.) */
export function TrainerQuestions({ a, set }: { a: Answers; set: (a: Answers) => void }): ReactNode {
  const put = (p: Partial<Answers>): void => set(cleanAnswers({ ...a, ...p }));
  return (
    <>
      <Q label="Days a week you can train">
        <RadioGrid
          label="Days a week you can train"
          items={[2, 3, 4, 5, 6].map((v) => ({ v, l: String(v) }))}
          value={a.days}
          onPick={(days) => put({ days })}
        />
      </Q>
      <Q label="Your experience">
        <Choices label="Your experience" items={LEVELS} value={a.level} onPick={(level) => put({ level })} />
      </Q>
      <Q label="What you want from training">
        <Choices label="What you want from training" items={AIMS} value={a.aim} onPick={(aim) => put({ aim })} />
      </Q>
      <Q label="Where you train">
        <Choices label="Where you train" items={PLACES} value={a.place} onPick={(place) => put({ place })} />
      </Q>
      <fieldset className="q avoid">
        <legend className="ql">Anything to avoid</legend>
        <div className="list">
          {AVOID.map((x) => {
            const on = a.avoid.includes(x.w);
            return (
              <button
                key={x.w}
                type="button"
                className="row rowb"
                role="switch"
                aria-checked={on}
                onClick={() => put({ avoid: on ? a.avoid.filter((w) => w !== x.w) : [...a.avoid, x.w] })}
              >
                <span className="lbl">
                  <span className="what">{x.l}</span>
                </span>
                <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}

/** "Mon, Wed, Fri". */
export const daysText = (ws: readonly number[]): string => ws.map((d) => DN[d]).join(', ');

/** One split: who it suits, what a missed day means, how often each muscle is trained, its sessions and notes. */
function SplitCardView({
  c,
  pick,
  onChoose,
  chosen,
}: {
  c: SplitCard;
  pick: SplitId;
  onChoose: (id: SplitId) => void;
  chosen?: SplitId | null;
}): ReactNode {
  const h = `split-${c.id}`;
  return (
    <section className={`card prog split${c.id === pick ? ' pick' : ''}`} aria-labelledby={h}>
      <h3 id={h}>
        {c.name}
        {c.id === pick ? <span className="badge accent">Suggested</span> : null}
      </h3>
      <dl className="facts">
        <div>
          <dt>Suits</dt>
          <dd>{c.suits}</dd>
        </div>
        <div>
          <dt>If you miss a day</dt>
          <dd>{c.ifMissed}</dd>
        </div>
        <div>
          <dt>Each muscle</dt>
          <dd>{c.perMuscle}</dd>
        </div>
      </dl>
      {c.sessions.length ? (
        <p className="m0 num muted">
          {c.days} {c.days === 1 ? 'session' : 'sessions'} a week · about {c.sessionMins} min · {c.sessions.join(', ')}
        </p>
      ) : null}
      {c.weekdays.length ? <p className="m0 num muted">Usually {daysText(c.weekdays)}</p> : null}
      {c.notes.map((n) => (
        <small key={n}>{n}</small>
      ))}
      {c.avoid.map((x) => (
        <small key={x.n}>{x.swap ? `${x.n} is swapped for ${x.swap}.` : `${x.n} has no swap yet.`}</small>
      ))}
      {chosen === c.id ? (
        <p className="m0">
          <b>Chosen</b>
        </p>
      ) : (
        <button type="button" className="btn tonal" onClick={() => onChoose(c.id)}>
          {c.id === 'own' ? 'Make your own' : `Choose ${c.name}`}
        </button>
      )}
    </section>
  );
}

/**
 * The recommendation with its reason, then the other splits for the same days (Push, pull, legs 3 beside Full body 3),
 * then the rest and "Your own". `own` false leaves "Your own" out (set-up's picker: it is made on Exercise).
 */
export function SplitChoice({
  a,
  onChoose,
  chosen,
  own = true,
}: {
  a: Answers;
  onChoose: (id: SplitId) => void;
  chosen?: SplitId | null;
  own?: boolean;
}): ReactNode {
  const r = recommend(a),
    by = (id: SplitId) => r.cards.find((c) => c.id === id),
    best = by(r.pick),
    alts = r.alts.map(by).filter((c): c is SplitCard => !!c),
    rest = r.cards.filter((c) => c.id !== r.pick && !r.alts.includes(c.id) && c.id !== 'own'),
    mine = own ? by('own') : undefined,
    card = (c: SplitCard) => (
      <SplitCardView key={c.id} c={c} pick={r.pick} onChoose={onChoose} chosen={chosen ?? null} />
    );
  return (
    <>
      <section className="card hero" aria-labelledby="tr-pick">
        <p className="over hl">Suggested for you</p>
        <h2 id="tr-pick" className="exn">
          {best?.name}
        </h2>
        <p className="hsub">{r.reason}</p>
      </section>
      {best ? card(best) : null}
      {alts.length ? (
        <>
          <h2 className="sect">Also for {numWord(a.days)} days</h2>
          {alts.map(card)}
        </>
      ) : null}
      <h2 className="sect">Other splits</h2>
      {rest.map(card)}
      {mine ? card(mine) : null}
    </>
  );
}

/** What choosing a split does on the trainer and the split picker: a prebuilt one asks how long and which days (the
 *  sheet); "Your own" opens its editor, started from the suggested split unless one was made before. */
export function onChooseSplit(a: Answers): (id: SplitId) => void {
  return (id) => {
    if (id !== 'own') {
      openSheet({ k: 'split', id, a });
      return;
    }
    if (!exerciseOf(cfg()).plan?.own) {
      const pick = recommend(a).pick;
      if (pick !== 'own') startOwn(pick, a);
    }
    go('more', 'own');
  };
}

export function Trainer(): ReactNode {
  const [a, setA] = useState<Answers>(startAnswers);
  return (
    <>
      <NavBar title="Personal trainer" />
      <p className="m0">
        Five questions, and the trainer suggests a split that fits your week. Nothing changes until you choose one.
      </p>
      <small>
        General guidance for healthy adults, not personal medical advice. If you are pregnant, have a health condition,
        an injury or pain, check with your GP or a physiotherapist first. Stop and swap any exercise that hurts.
      </small>
      <section className="card">
        <TrainerQuestions a={a} set={setA} />
      </section>
      <SplitChoice a={a} onChoose={onChooseSplit(a)} />
      <Group id="tr-all">
        <RowBtn
          title="All programmes"
          lead={
            <Tile>
              <Clipboard />
            </Tile>
          }
          chevron
          opener="page-programme"
          onClick={() => go('more', 'programme')}
        />
      </Group>
    </>
  );
}
