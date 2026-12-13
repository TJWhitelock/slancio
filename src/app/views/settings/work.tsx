// Settings › Planner › Work (Phase L3): the work hours' pattern (the same each week, a repeating rota, or changing every
// week), and the one-off days to come. Work shows on the day so the Planner can fit the rest around it; it is never
// ticked. Saving applies from today: days gone by keep the hours they had.
import { useState, type ReactNode } from 'react';
import { fmtD, today } from '../../../shared/model/dates.ts';
import { newerWork, type OneOff, type WorkHours, workOn } from '../../../shared/model/work.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { openSheet } from '../../lib/ui.ts';
import { workNow, workStored } from '../../lib/workplan.ts';
import { NavBar } from '../../components/NavBar.tsx';
import { FormError, RowBtn } from '../../components/ui.tsx';
import { shiftText, WorkEditor } from '../../components/WorkEditor.tsx';

/** "Leave", "Day off" or the shift, for a one-off day. */
export const onceText = (o: OneOff): string =>
  o.k === 'shift' ? `${o.s}–${o.e}` : o.k === 'leave' ? 'Leave' : 'Day off';

/** The Settings row's value: the pattern in a few words. */
export function workValue(): string {
  const c = cfg(),
    w = workNow(c);
  if (w.mode === 'rota')
    return w.rota?.kind === 'onoff'
      ? `Rota, ${w.rota.on} on ${w.rota.off} off`
      : `Rota, ${w.rota?.weeks.length ?? 2} weeks`;
  if (w.mode === 'weekly') return 'Changes every week';
  const n = w.week.filter(Boolean).length;
  return n ? `${n} ${n === 1 ? 'day' : 'days'} a week` : 'None';
}

export function WorkPage(): ReactNode {
  const c = cfg(),
    [w, setW] = useState<WorkHours>(() => workNow(c)),
    t = today(),
    // The one-off days are saved as they are set (in their own sheet); the preview shows them with the pattern here.
    once = workNow(c).once ?? {},
    ahead = Object.keys(once)
      .filter((d) => d >= t)
      .sort();
  if (newerWork(c.settings.work))
    return (
      <>
        <NavBar title="Work" />
        <p className="m0 hsub">
          Your work hours were saved by a newer version of Slancio. Update the app to change them.
        </p>
      </>
    );
  return (
    <>
      <NavBar title="Work" />
      <p className="m0 hsub">
        Work shows on your day so the Planner can fit the rest around it. It never needs ticking.
      </p>
      <section className="sgroup" aria-labelledby="wk-pat">
        <h2 className="over" id="wk-pat">
          Your work pattern
        </h2>
        <WorkEditor w={{ ...w, ...(Object.keys(once).length ? { once } : {}) }} set={setW} idp="wk" />
        <FormError at="work" />
        <button type="button" className="btn" onClick={() => A.saveWork(w)}>
          {workStored(c) ? 'Save' : 'Save work hours'}
        </button>
      </section>
      <section className="sgroup" aria-labelledby="wk-once">
        <h2 className="over" id="wk-once">
          One-off days
        </h2>
        <small>An extra shift, other hours, leave or a day off, just for that day.</small>
        {ahead.length ? (
          <div className="list group">
            {ahead.map((d) => (
              <RowBtn
                key={d}
                title={fmtD(d)}
                value={onceText(once[d] as OneOff)}
                meta={`Usually ${shiftText(workOn({ ...w, once: {} }, d).usual)}`}
                chevron
                haspopup
                opener={`once-${d}`}
                onClick={() => openSheet({ k: 'workDay', d })}
              />
            ))}
          </div>
        ) : null}
        <div className="list group">
          <RowBtn
            title="Change one day…"
            chevron
            haspopup
            opener="once-new"
            onClick={() => openSheet({ k: 'workDay', d: '' })}
          />
        </div>
      </section>
      <small className="foot">Changes apply from today. Days gone by keep the hours they had.</small>
    </>
  );
}
