// The last step of choosing a split (Phase K; Phase L4's prebuilt splits): an honest note when it isn't the one
// suggested, what happens to the workouts (its days come from the days you could train and change on Exercise's Your
// week, 27 Dec), then whether it carries on with no end date (the default), keeps a dated goal already running, or runs for a block of weeks
// from this week. Use applies it all at once, with one Undo.
import { type ReactNode, useState } from 'react';
import { today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { goals } from '../../lib/coaching.ts';
import { cfg } from '../../lib/docs.ts';
import { effective } from '../../lib/goals.ts';
import { daysForSplit, splitLength } from '../../lib/flow.ts';
import { ageNow } from '../../lib/born.ts';
import { choose, type Answers, minsWords, type SplitId } from '../../lib/trainer.ts';
import { PlanLength } from '../PlanLength.tsx';
import { SheetPage } from './frame.tsx';

export function SplitSheet({ id, a }: { id: SplitId; a: Answers }): ReactNode {
  // A dated goal already running is kept unless another length is picked (r1a #7): it was dropped silently before.
  const t = today(),
    cur = effective(goals().training, t),
    keep = cur.kind === 'dated' ? cur.end : '',
    ch = choose(a, id, splitLength(), ageNow()),
    c = ch.card,
    [weeks, setWeeks] = useState(keep ? -1 : 0);
  const use = (): void => {
    A.applySplit(a, id, weeks, daysForSplit(id, c.days));
  };
  return (
    <SheetPage title={c.name} size="full" save={{ l: `Use ${c.name}`, on: use }}>
      {ch.note ? <p className="callout">{ch.note}</p> : null}
      <p className="m0">
        {`Your workouts become ${c.sessions.join(', ')}, ${minsWords(c.sessionRange)} each. Everything you have logged is kept.`}
      </p>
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
