// The set-up flow's Your week step (split from Flow.tsx, 20 Dec): sleep, work and the gym.
import { Grp, Seg } from './parts.tsx';
import type { ReactNode } from 'react';
import { cfg } from '../../lib/docs.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import * as F from '../../lib/flow.ts';
import { GymDays } from './GymDays.tsx';
import { TimeField } from '../../components/pickers.tsx';
import { WorkEditor } from '../../components/WorkEditor.tsx';
import { DayPicker } from '../onboarding/fields.tsx';

export function WeekStep({ d, set }: { d: F.WeekDraft; set: (d: F.WeekDraft) => void }): ReactNode {
  // C5: the Gym group only for someone who lifts; its days are the split's (one place for them).
  const gym = F.liftsNow(),
    n = exerciseOf(cfg()).plan?.split?.weekdays.length ?? 0;
  return (
    <>
      {/* The time picker used everywhere, nothing preset (owner, 17 Dec: in place of chips and Other). */}
      <Grp title="Sleep">
        <TimeField label="Wake up" value={d.wake} onChange={(v) => set({ ...d, wake: v })} />
        <TimeField label="Go to bed" value={d.bed} onChange={(v) => set({ ...d, bed: v })} />
      </Grp>
      <Grp title="Work">
        <Seg
          label="Do you work set hours?"
          items={[
            { v: 'yes', l: 'Yes' },
            { v: 'no', l: 'No' },
          ]}
          value={d.works === null ? null : d.works ? 'yes' : 'no'}
          onPick={(v) => set({ ...d, works: v === 'yes' })}
        />
        {/* Which days, the hours once and the pattern (owner, 18 Dec); no "next two weeks" here. */}
        {d.works ? <WorkEditor w={d.work} set={(w) => set({ ...d, work: w })} idp="fl-wk" next={false} /> : null}
      </Grp>
      {gym ? (
        <Grp title="Gym">
          {n ? (
            <GymDays
              label="Gym days"
              days={d.gymDays}
              n={n}
              hint="Same days as Your workouts in Exercise."
              onChange={(v) => set({ ...d, gymDays: v })}
            />
          ) : (
            <DayPicker
              label="Days you could go to the gym"
              value={d.gymDays}
              onChange={(v) => set({ ...d, gymDays: v })}
            />
          )}
          <TimeField label="Gym time" value={d.gymTime} onChange={(v) => set({ ...d, gymTime: v })} />
          <Seg
            label="Session length"
            items={[45, 60, 75, 90].map((v) => ({ v, l: `${v} min` }))}
            value={d.gymMins}
            onPick={(v) => set({ ...d, gymMins: v })}
          />
        </Grp>
      ) : null}
    </>
  );
}
