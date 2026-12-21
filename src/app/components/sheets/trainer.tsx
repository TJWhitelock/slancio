// The last step of choosing a split (Phase K; Phase L4's prebuilt splits): an honest note when it isn't the one
// suggested, what happens to the workouts, which weekdays the sessions fall on (as many as the split has sessions), then
// whether it carries on with no end date (the default), keeps a dated goal already running, or runs for a block of weeks
// from this week. Use applies it all at once, with one Undo.
import { type ReactNode, useState } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import * as A from '../../lib/actions.ts';
import { goals } from '../../lib/coaching.ts';
import { cfg } from '../../lib/docs.ts';
import { effective } from '../../lib/goals.ts';
import { choose, numWord, type Answers, type SplitId } from '../../lib/trainer.ts';
import { buildCtx } from '../../lib/health.ts';
import { fail } from '../../lib/ui.ts';
import { DayPicker } from '../../views/onboarding/fields.tsx';
import { PlanLength } from '../PlanLength.tsx';
import { SheetPage } from './frame.tsx';

export function SplitSheet({ id, a }: { id: SplitId; a: Answers }): ReactNode {
  // A dated goal already running is kept unless another length is picked (r1a #7): it was dropped silently before.
  const t = today(),
    cur = effective(goals(t).training, t),
    keep = cur.kind === 'dated' ? cur.end : '',
    ch = choose(a, id, buildCtx()),
    c = ch.card,
    now = exerciseOf(cfg()).plan?.split,
    [weeks, setWeeks] = useState(keep ? -1 : 0),
    // The days chosen before for this split, else its usual ones.
    [days, setDays] = useState<number[]>(
      now?.id === id && now.weekdays.length === c.days ? [...now.weekdays] : [...c.weekdays],
    );
  const use = (): void => {
    if (days.length !== c.days) {
      fail(`Pick ${numWord(c.days)} different days.`);
      return;
    }
    // In week order (Monday first): the sessions take them in turn.
    A.applySplit(
      a,
      id,
      weeks,
      [...days].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)),
    );
  };
  return (
    <SheetPage title={c.name} size="full" save={{ l: `Use ${c.name}`, on: use }}>
      {ch.note ? <p className="callout">{ch.note}</p> : null}
      <p className="m0">
        {`Your workouts become ${c.sessions.join(', ')}, about ${c.sessionMins} minutes each. Everything you have logged is kept.`}
      </p>
      <DayPicker label={`Days you train (pick ${numWord(c.days)})`} value={days} onChange={setDays} />
      <PlanLength
        label="How long"
        ongoing
        weeks={weeks}
        start={t}
        keep={keep}
        exam={cfg().settings.track.study ? cfg().settings.exam : ''}
        onPick={setWeeks}
      />
    </SheetPage>
  );
}
