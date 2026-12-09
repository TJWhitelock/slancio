// Settings → Targets and dates: grouped rows showing each value; tapping one edits just that value in a sheet
// (sheets/settings.tsx). The exam's taper is a switch in place.
import type { ReactNode } from 'react';
import type { NumSetting } from '../../../shared/model/types.ts';
import { cfg } from '../../lib/docs.ts';
import * as A from '../../lib/actions.ts';
import { fieldDate } from '../../lib/pickers.ts';
import { openSheet } from '../../lib/ui.ts';
import { RowBtn } from '../../components/ui.tsx';
import { NUMS, planValue } from '../../components/sheets/settings.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Plus } from '../../components/icons.tsx';
import { Group } from './parts.tsx';

export function Targets(): ReactNode {
  const c = cfg(),
    s = c.settings;
  const n = (k: NumSetting) => (
    <RowBtn
      key={k}
      title={NUMS[k].t()}
      value={NUMS[k].v(s[k])}
      chevron
      haspopup
      opener={`set-${k}`}
      onClick={() => openSheet({ k: 'setting', key: k })}
    />
  );
  return (
    <>
      <NavBar title="Targets and dates" />
      <Group id="tg-food" title="Food">
        {s.track.kcal ? n('kcal') : null}
        {n('protein')}
        {n('carbs')}
        {n('fat')}
        {n('fibre')}
      </Group>
      <Group id="tg-week" title="Week">
        {n('studyMin')}
        {n('lifts')}
        {n('pilates')}
        <RowBtn
          title="Name of your class"
          value={s.className}
          chevron
          haspopup
          opener="set-className"
          onClick={() => openSheet({ k: 'setting', key: 'className' })}
        />
        {n('brisk')}
        {n('steps')}
      </Group>
      {s.track.study ? <Subjects list={s.subjects} /> : null}
      <Group id="tg-dates" title="Dates and goal">
        <RowBtn
          title="Plan"
          value={planValue()}
          chevron
          haspopup
          opener="set-plan"
          onClick={() => openSheet({ k: 'plan' })}
        />
        <RowBtn
          title="Exam"
          value={s.exam ? `${s.examName ? `${s.examName} · ` : ''}${fieldDate(s.exam)}` : 'None'}
          chevron
          haspopup
          opener="set-exam"
          onClick={() => openSheet({ k: 'exam' })}
        />
        {s.exam && s.track.train ? (
          <button
            type="button"
            className="row rowb"
            role="switch"
            aria-checked={s.taper}
            aria-labelledby="taper-t"
            aria-describedby="taper-d"
            onClick={() => A.setTaper(!s.taper)}
          >
            <span className="lbl">
              <span className="what" id="taper-t">
                Ease training before the exam
              </span>
              <small id="taper-d">
                The last two weeks: a session fewer a week, a set fewer of each, the same weights, and the time goes to
                study
              </small>
            </span>
            <span className={`switch${s.taper ? ' on' : ''}`} aria-hidden="true" />
          </button>
        ) : null}
        <RowBtn
          title="Your goal"
          value={s.goal ? <span className="clip">{s.goal}</span> : 'Not set'}
          chevron
          haspopup
          opener="set-goal"
          onClick={() => openSheet({ k: 'setting', key: 'goal' })}
        />
      </Group>
    </>
  );
}

/** The study subjects: tag study sessions with one, and see hours by subject on the Study tab. */
function Subjects({ list }: { list: string[] }): ReactNode {
  return (
    <section className="sgroup" aria-labelledby="subj-h">
      <h2 className="over" id="subj-h">
        Study subjects
      </h2>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {list.map((x) => (
          <li key={x} className="row">
            <span className="lbl">
              <span className="what">{x}</span>
            </span>
            <button type="button" className="iconbtn x" onClick={() => A.removeSubject(x)} aria-label={`Remove ${x}`}>
              ×
            </button>
          </li>
        ))}
        <li className="row">
          <RowBtn
            title="Add a subject"
            lead={<Plus />}
            haspopup
            opener="set-subject"
            onClick={() => openSheet({ k: 'subject' })}
          />
        </li>
      </ul>
      {list.length ? null : <small className="foot">None yet. Add the subjects you study to see hours for each.</small>}
    </section>
  );
}
