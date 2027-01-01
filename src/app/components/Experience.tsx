// One activity's experience (Tom, 1 Jan 11:07, design B; mockup 17-experience-history): the history scale, "At the
// moment?" with "When did you stop?" where a break changes the plan, "How long can you … today", and the "What this
// means for you" box. Set-up's Cardio page, the Activities sheet and Add a session ask it the same way (experience.ts).
import { type ReactNode, useId } from 'react';
import type { Sport } from '../../shared/model/cardio.ts';
import {
  asksNow,
  BREAK_Q,
  BREAK_WORDS,
  type Exp,
  expMeans,
  expOf,
  expTitle,
  histLine,
  histName,
  histsOf,
  NOW_WORDS,
  nowQ,
  todayQ,
  todayWords,
} from '../../shared/model/experience.ts';
import { StepScale } from './StepScale.tsx';
import { OptionList, RadioGrid } from './ui.tsx';

const HEAD: Record<Sport, string> = {
  run: 'Your running so far, at your best',
  cycle: 'Your riding so far, at your best',
  swim: 'Your swimming so far, at your best',
  row: 'Your rowing so far, at your best',
};
export function Experience({ a, value, onChange }: { a: Sport; value: Exp; onChange: (e: Exp) => void }): ReactNode {
  const id = useId(),
    x = expOf(a, value),
    means = expMeans(a, x);
  return (
    <div className="xpcard" data-q={`exp-${a}`}>
      <StepScale
        label={expTitle(a)}
        head={HEAD[a]}
        q={`exp-hist-${a}`}
        steps={histsOf(a).map((h) => ({ v: h, name: histName(a, h), line: histLine(a, h) }))}
        value={x.hist}
        onPick={(hist) => onChange({ ...x, hist, ...(asksNow(hist) ? {} : { now: null, brk: null }) })}
      />
      {asksNow(x.hist) ? (
        <div className="f" data-q={`exp-now-${a}`}>
          <span className="flab" aria-hidden="true">
            {nowQ(a)}
          </span>
          <RadioGrid
            label={nowQ(a)}
            // Chips that wrap, so "Yes, most weeks" stays whole at 200% text on 320 px.
            className="chips optchips"
            wrap
            items={NOW_WORDS}
            value={x.now}
            onPick={(now) => onChange({ ...x, now, ...(now === 'yes' ? { brk: null } : {}) })}
          />
        </div>
      ) : null}
      {x.now === 'break' ? (
        <div className="f" data-q={`exp-brk-${a}`}>
          <span className="flab" id={`${id}b`}>
            {BREAK_Q}
          </span>
          <OptionList
            chips
            labelledBy={`${id}b`}
            items={BREAK_WORDS}
            value={x.brk}
            onPick={(brk) => onChange({ ...x, brk })}
          />
        </div>
      ) : null}
      {x.hist ? (
        <div className="f" data-q={`exp-today-${a}`}>
          <span className="flab" id={`${id}t`}>
            {todayQ(a)}
          </span>
          <OptionList
            chips
            labelledBy={`${id}t`}
            items={todayWords(a)}
            value={x.today}
            onPick={(today) => onChange({ ...x, today })}
          />
        </div>
      ) : null}
      {means ? (
        <div className="ssbox xpmeans" role="status">
          <p className="over m0">What this means for you</p>
          <p className="ssname m0">{means.name}</p>
          <p className="m0">{means.start}</p>
          <p className="m0 xpplan">
            <b>Your plan:</b> {means.plan}
          </p>
        </div>
      ) : null}
    </div>
  );
}
