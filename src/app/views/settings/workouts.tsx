// Settings → Workouts: the exercises in each workout. Pick the workout (rows with a check), then tap an exercise to
// change it, or add one. Picking a ready-made programme lives on Train now; a row here goes there too.
import type { ReactNode } from 'react';
import { blkText, blockRanges, weeksText } from '../../lib/plan.ts';
import { cfg } from '../../lib/docs.ts';
import { go, openSheet, setUi, ui } from '../../lib/ui.ts';
import { PROGRAMMES } from '../../../shared/model/programmes.ts';
import * as A from '../../lib/actions.ts';
import { ChoiceRows, EditRow, RowBtn } from '../../components/ui.tsx';

import { NavBar } from '../../components/NavBar.tsx';
import { Clipboard, Plus } from '../../components/icons.tsx';
import { Group, Tile } from './parts.tsx';

export function Workouts(): ReactNode {
  const c = cfg(),
    keys = Object.keys(c.workouts),
    edW = c.workouts[ui.editingWorkout] ? ui.editingWorkout : (keys[0] ?? '');
  const w = c.workouts[edW];
  return (
    <>
      <NavBar title="Workouts" />
      <Group id="wk-prog">
        <RowBtn
          title="Programme"
          value={<span className="clip">{PROGRAMMES[c.settings.prog]?.name ?? 'Your own'}</span>}
          lead={
            <Tile>
              <Clipboard />
            </Tile>
          }
          chevron
          opener="page-programme"
          onClick={() => go('more', 'programme')}
        />
      </Group>
      <ChoiceRows label="Workout" className="group">
        {keys.map((k) => (
          <RowBtn
            key={k}
            title={c.workouts[k]?.name ?? k}
            checked={k === edW}
            onClick={() => setUi({ editingWorkout: k })}
          />
        ))}
      </ChoiceRows>
      <section className="sgroup" aria-labelledby="wx-h">
        <h2 className="over" id="wx-h">
          {w?.name ?? 'Exercises'}
        </h2>
        <ul className="rows group">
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
          <li className="row">
            <button
              type="button"
              className="rowbtn"
              onClick={() => {
                setUi({ editingWorkout: edW });
                const i = A.addExercise();
                if (i >= 0) openSheet({ k: 'exercise', i });
              }}
            >
              <span className="lead">
                <Plus />
              </span>
              <span className="lbl">
                <span className="what">Add an exercise</span>
              </span>
            </button>
          </li>
        </ul>
      </section>
      <small className="foot">
        {/* Training's dated goal names the blocks (r1b #3); with no end date there are none. */}
        {blockRanges()
          .map((r, i) => `Block ${i + 1} is ${weeksText(r)}.`)
          .join(' ') || 'Blocks come with a dated training goal (Settings, Goals).'}
      </small>
    </>
  );
}
