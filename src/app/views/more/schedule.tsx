// Settings → Schedule: the weekly schedule editor. Pick a weekday (segmented), tap a block to change it, add one, or
// copy the whole day to another (a sheet).
import type { ReactNode } from 'react';
import { DN, dayFull } from '../../../shared/model/dates.ts';
import { KINDS } from '../../../shared/model/defaults.ts';
import { timeOf } from '../../lib/plan.ts';
import { cfg } from '../../lib/docs.ts';
import { openSheet, setUi, ui } from '../../lib/ui.ts';
import { EditRow, RadioGrid, RowBtn } from '../../components/ui.tsx';

import { WEEK } from './parts.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Copy, Plus } from '../../components/icons.tsx';

export function Schedule(): ReactNode {
  const c = cfg(),
    day = ui.editingWeekday;
  const list = (c.schedule[day] ?? []).slice().sort((p, q) => (p.s || 'zz').localeCompare(q.s || 'zz'));
  return (
    <>
      <NavBar title="Schedule" />
      {/* Measured, so on a small phone or with large text the days go two rows of 44px buttons (styles.css). */}
      <div className="daysbox">
        <RadioGrid
          items={WEEK.map((v) => ({ v, l: DN[v] ?? '', aria: dayFull(v) }))}
          value={day}
          onPick={(v) => setUi({ editingWeekday: v })}
          label="Day"
          className="seg days"
        />
      </div>
      <section className="sgroup" aria-labelledby="sch-h">
        <h2 className="over" id="sch-h">
          Every {dayFull(day)}
        </h2>
        <ul className="rows group">
          {list.length ? (
            list.map((b) => (
              <EditRow key={b.id} onTap={() => openSheet({ k: 'block', id: b.id, weekday: day })}>
                <span className="time">
                  {timeOf(b)} · {KINDS[b.kind]}
                </span>
                <span>{b.label}</span>
              </EditRow>
            ))
          ) : (
            <li className="row empty">Nothing on this day yet.</li>
          )}
          <li className="row">
            <button type="button" className="rowbtn" onClick={() => openSheet({ k: 'addItem', weekday: day })}>
              <span className="lead">
                <Plus />
              </span>
              <span className="lbl">
                <span className="what">Add a block to every {dayFull(day)}</span>
              </span>
            </button>
          </li>
        </ul>
      </section>
      <div className="list group">
        <RowBtn
          title={`Copy ${dayFull(day)} to another day`}
          lead={<Copy />}
          chevron
          haspopup
          opener="copy-day"
          onClick={() => openSheet({ k: 'copyDay', weekday: day })}
        />
      </div>
      <small className="foot">Changes apply from now on, and past ticks keep their hours.</small>
    </>
  );
}
