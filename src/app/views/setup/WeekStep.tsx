// The set-up flow's Your week step (split from Flow.tsx, 20 Dec): sleep and work. The gym's days and time are asked in
// Exercise, and a session's length comes from the workouts (onboarding redesign, owner's answers, 20 Dec).
import { Grp, Seg } from './parts.tsx';
import type { ReactNode } from 'react';
import type * as F from '../../lib/flow.ts';
import { TimeField } from '../../components/pickers.tsx';
import { WorkEditor } from '../../components/WorkEditor.tsx';

export function WeekStep({ d, set }: { d: F.WeekDraft; set: (d: F.WeekDraft) => void }): ReactNode {
  return (
    <>
      {/* The time picker used everywhere, nothing preset (owner, 17 Dec: in place of chips and Other). */}
      <Grp title="Sleep">
        <TimeField label="Wake up" value={d.wake} onChange={(v) => set({ ...d, wake: v })} />
        <TimeField label="Go to bed" value={d.bed} onChange={(v) => set({ ...d, bed: v })} />
      </Grp>
      <Grp title="Work">
        {/* Yes or No as chips (Fable's review S2): an empty grey segmented control read as switched off. */}
        <Seg
          label="Do you work set hours? (optional)"
          wrap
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
    </>
  );
}
