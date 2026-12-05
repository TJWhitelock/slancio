// More: The weekly schedule editor.
import { useState, type ReactNode } from 'react';
import { DN, dayFull } from '../../../shared/model/dates.ts';
import { KINDS } from '../../../shared/model/defaults.ts';
import { timeOf } from '../../lib/plan.ts';
import { cfg } from '../../lib/docs.ts';
import { openSheet, setUi, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Chips, EditRow } from '../../components/ui.tsx';

import { Back, WEEK } from './parts.tsx';

export function Schedule(): ReactNode {
  const c = cfg(),
    day = ui.editingWeekday;
  const [copyTo, setCopyTo] = useState<number>(WEEK.find((x) => x !== day) ?? 0);
  const list = (c.schedule[day] ?? []).slice().sort((p, q) => (p.s || 'zz').localeCompare(q.s || 'zz'));
  return (
    <>
      <Back />
      <h1>Daily schedule</h1>
      <Chips
        items={WEEK.map((v) => ({ v, l: DN[v] }))}
        value={day}
        onPick={(v) => setUi({ editingWeekday: v })}
        label="Day"
        scroll
      />
      <section className="card">
        <ul className="rows">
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
            <li className="empty">Nothing on this day yet.</li>
          )}
        </ul>
        <button type="button" className="addrow" onClick={() => openSheet({ k: 'addItem', weekday: day })}>
          + Add a block to every {dayFull(day)}
        </button>
      </section>
      <section className="card">
        <label className="f">
          Copy {dayFull(day)}'s schedule to
          <select value={copyTo} onChange={(e) => setCopyTo(Number(e.target.value))}>
            {WEEK.filter((x) => x !== day).map((x) => (
              <option key={x} value={x}>
                {DN[x]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn ghost" onClick={() => A.copySchedule(day, copyTo)}>
          Copy it
        </button>
        <small>Tap a block to change it. Changes apply from now on, and past ticks keep their hours.</small>
      </section>
    </>
  );
}
