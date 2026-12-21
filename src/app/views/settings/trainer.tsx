// Train → Programme → the personal trainer (Phase K): five questions, then the split that suits them with the reason,
// and every split as a card with its trade-offs (Phase L4: the prebuilt splits of splits.ts, and "Your own"). It only suggests: nothing changes until a split is chosen, and then a
// sheet asks whether it carries on with no end date (the default) or runs for a block of weeks, with Undo after.
// Set-up's training step uses the same questions.
import { buildCtx, gatesNow } from '../../lib/health.ts';
import * as HW from '../../lib/healthwords.ts';
import type { ReactNode } from 'react';
import { cfg } from '../../lib/docs.ts';
import { answers } from '../../lib/coaching.ts';
import { go, openSheet } from '../../lib/ui.ts';
import { RadioGrid, RowBtn } from '../../components/ui.tsx';
import { Choices } from './parts.tsx';
import { SplitFacts } from '../setup/SplitPicker.tsx';
import { type HomeKit, kitText, type Level, OLD_HOME_KIT, type Place } from '../../../shared/model/library.ts';
import { EQUIPS, SPORT_CHOICES } from '../../../shared/model/trainer.ts';
import { ageNow } from '../../lib/born.ts';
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
  { v: 'back', l: 'Back after 3 months or more' },
  { v: 'some', l: 'Some experience' },
  { v: 'experienced', l: 'Experienced' },
];
const AIMS: { v: Aim; l: string }[] = [
  { v: 'strength', l: 'Get stronger' },
  { v: 'muscle', l: 'Build muscle' },
  { v: 'general', l: 'General fitness' },
  { v: 'run', l: 'Help with a sport' },
];
const PLACES: { v: Place; l: string }[] = [
  { v: 'gym', l: 'At a gym' },
  { v: 'home', l: 'At home' },
];
/** Things to avoid, as words matched against exercise names (trainer.ts avoids). */
const AVOID: { w: string; l: string }[] = [
  { w: 'squat', l: 'Squats' },
  { w: 'deadlift', l: 'Deadlifts' },
  { w: 'lunge', l: 'Lunges' },
  { w: 'overhead', l: 'Overhead pressing' },
  { w: 'bench', l: 'Bench press' },
];

/** What there is at home, as the row says it: what Settings keeps, else the answers' own, else (a plan from before the
 *  kit was asked) dumbbells and a bench. */
export const kitShown = (a: Answers): readonly HomeKit[] => cfg().settings.homeKit ?? a.kit ?? OLD_HOME_KIT;
/** The answers to start from: the ones given before, else what the plan says (workouts a week, length, place). */
export function startAnswers(): Answers {
  const s = cfg().settings;
  return (
    answers() ??
    cleanAnswers({
      days: s.lifts,
      length: 45,
      level: 'some',
      aim: 'general',
      place: s.progPlace,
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
  const put = (p: Partial<Answers>): void => set(cleanAnswers({ ...a, ...p })),
    noRun = gatesNow().noRun;
  return (
    <>
      <Q label="Days a week you can train">
        <RadioGrid
          label="Days a week you can train"
          className="seg tap"
          items={[1, 2, 3, 4, 5, 6].map((v) => ({ v, l: String(v) }))}
          value={a.days}
          onPick={(days) => put({ days })}
        />
      </Q>
      <Q label="Your experience">
        {/* Health answers (review): New or Back only, 6 to 12 weeks after the birth, as the first run. */}
        <Choices
          label="Your experience"
          items={noRun ? LEVELS.filter((x) => x.v === 'new' || x.v === 'back') : LEVELS}
          value={a.level}
          onPick={(level) => put({ level })}
        />
        {noRun ? <small className="fhint">{HW.levelsFrom(noRun)}</small> : null}
      </Q>
      <Q label="What you want from training">
        <Choices label="What you want from training" items={AIMS} value={a.aim} onPick={(aim) => put({ aim })} />
      </Q>
      {/* "Help with a sport" (21 Dec, mockup 2): which sport, only under that aim; none stored is Running. A change
          builds the split again only when one is chosen below, as a change of aim does. */}
      {a.aim === 'run' ? (
        <Q label="Which sport?">
          <Choices
            label="Which sport?"
            items={SPORT_CHOICES}
            value={a.sport ?? 'run'}
            onPick={(sport) => put({ sport: sport === 'run' ? undefined : sport })}
          />
        </Q>
      ) : null}
      <Q label="Where you train">
        <Choices label="Where you train" items={PLACES} value={a.place} onPick={(place) => put({ place })} />
        {/* Home-kit plan (section 11, mockup 6): what there is at home, under Home. */}
        {a.place === 'home' ? (
          <div className="list kitrow">
            <RowBtn
              title="What you have at home"
              value={kitText(kitShown(a))}
              chevron
              haspopup
              onClick={() => openSheet({ k: 'homeKit' })}
            />
          </div>
        ) : null}
      </Q>
      {a.place === 'gym' ? (
        <Q label="Equipment">
          <Choices
            label="Equipment"
            items={EQUIPS}
            value={a.equip ?? 'mix'}
            onPick={(equip) => put({ equip: equip === 'mix' ? undefined : equip })}
          />
        </Q>
      ) : null}
      {a.place === 'gym' ? (
        // For Gym the same row sits lower, for "Home workout today", optional.
        <div className="list kitrow">
          <RowBtn
            title="At home, for Home workout today"
            value={cfg().settings.homeKit ? kitText(cfg().settings.homeKit ?? []) : 'Not set'}
            chevron
            haspopup
            onClick={() => openSheet({ k: 'homeKit' })}
          />
        </div>
      ) : null}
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

/** One split: who it suits, what skipping a day costs, how often each muscle is trained, its sessions and notes. */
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
      {/* One card everywhere (splits review A, 16 Dec): the same facts as set-up's picker. */}
      {c.id === 'own' ? <p className="m0">{c.how}</p> : <SplitFacts c={c} />}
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
  // Health answers (20 Dec, Q7): under a stop no split is suggested; sessions you add, and logging, still work.
  const g = gatesNow();
  if (g.stop) return <p className="callout">{g.until ? HW.stopUntil(g.until) : HW.STOP}</p>;
  const r = recommend(a, ageNow(), buildCtx()),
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
      const pick = recommend(a, ageNow(), buildCtx()).pick;
      if (pick !== 'own') startOwn(pick, a);
    }
    go('more', 'own');
  };
}
