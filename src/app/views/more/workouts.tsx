// More: The workout editor.
import type { ReactNode } from 'react';
import { blkText, blockRanges, weeksText } from '../../lib/plan.ts';
import { cfg } from '../../lib/docs.ts';
import { go, openSheet, setUi, ui } from '../../lib/ui.ts';
import { PROGRAMMES } from '../../../shared/model/programmes.ts';
import * as A from '../../lib/actions.ts';
import { Chips, EditRow } from '../../components/ui.tsx';

import { Back } from './parts.tsx';
import { Plus } from '../../components/icons.tsx';

export function Workouts(): ReactNode {
  const c = cfg(),
    keys = Object.keys(c.workouts),
    edW = c.workouts[ui.editingWorkout] ? ui.editingWorkout : (keys[0] ?? '');
  const w = c.workouts[edW];
  return (
    <>
      <Back />
      <h1>Workouts</h1>
      <section className="card">
        <p className="m0">
          {PROGRAMMES[c.settings.prog] ? (
            <>
              From the programme <b>{PROGRAMMES[c.settings.prog]?.name}</b>, with any changes you have made.
            </>
          ) : (
            'Your own workouts. A ready-made programme can replace them, built from published training research.'
          )}
        </p>
        <button type="button" className="btn ghost self-start" onClick={() => go('more', 'programme')}>
          Pick a programme
        </button>
      </section>
      <Chips
        items={keys.map((k) => ({ v: k, l: c.workouts[k]?.name ?? k }))}
        value={edW}
        onPick={(v) => setUi({ editingWorkout: v })}
        label="Workout"
      />
      <section className="card">
        <ul className="rows">
          {(w?.items ?? []).map((e, i) => (
            <EditRow
              key={e.id + i}
              onTap={() => {
                setUi({ editingWorkout: edW });
                openSheet({ k: 'exercise', i });
              }}
            >
              <span>{e.n}</span>
              <small className="num">
                {e.sets} × {e.lo === e.hi ? e.lo : `${e.lo}–${e.hi}`}
                {e.u === 'sec' ? ' sec' : ''}
                {e.w != null ? ` · starts at ${e.w} kg` : ''}
                {e.blk ? ` · ${blkText(e.blk)}` : ''}
              </small>
            </EditRow>
          ))}
        </ul>
        <button
          type="button"
          className="addrow"
          onClick={() => {
            setUi({ editingWorkout: edW });
            const i = A.addExercise();
            if (i >= 0) openSheet({ k: 'exercise', i });
          }}
        >
          <Plus />
          Add an exercise
        </button>
      </section>
      <small>
        Tap an exercise to change it.{' '}
        {blockRanges()
          .map((r, i) => `Block ${i + 1} is ${weeksText(r)}.`)
          .join(' ')}
      </small>
    </>
  );
}
