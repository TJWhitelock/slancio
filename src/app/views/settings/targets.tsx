// Settings → Targets and dates: grouped rows showing each value; tapping one edits just that value in a sheet
// (sheets/settings.tsx). The exam's taper is a switch in place.
import { kcalCheck, kcalNotInUseText } from '../../lib/kcalfloor.ts';
import type { ReactNode } from 'react';
import type { NumSetting } from '../../../shared/model/types.ts';
import { cfg } from '../../lib/docs.ts';
import * as A from '../../lib/actions.ts';
import { openSheet } from '../../lib/ui.ts';
import { RowBtn } from '../../components/ui.tsx';
import { NUMS } from '../../components/sheets/settings.tsx';
import { Plus } from '../../components/icons.tsx';

/** A row showing one number setting, which opens its one-value sheet. */
export function NumRow({ k }: { k: NumSetting }): ReactNode {
  const s = cfg().settings;
  return (
    <RowBtn
      title={NUMS[k].t()}
      // Calorie floors (17 Dec): a target under the floor is kept but not in use, and the row says so.
      value={k === 'kcal' && kcalCheck(s.kcal, s.sex) === 'stop' ? kcalNotInUseText(s.sex) : NUMS[k].v(s[k])}
      chevron
      haspopup
      opener={`set-${k}`}
      onClick={() => openSheet({ k: 'setting', key: k })}
    />
  );
}
/** The class's name, which opens its sheet. */
export function ClassNameRow(): ReactNode {
  return (
    <RowBtn
      title="Name of your class"
      value={cfg().settings.className}
      chevron
      haspopup
      opener="set-className"
      onClick={() => openSheet({ k: 'setting', key: 'className' })}
    />
  );
}
/** Easing training before the exam: a switch in place, while there is an exam and training is on. */
export function TaperSwitch(): ReactNode {
  const s = cfg().settings;
  return s.exam && s.track.train ? (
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
          The last two weeks: a session fewer a week and a set fewer of each, the same weights. Nothing extra goes to
          study
        </small>
      </span>
      <span className={`switch${s.taper ? ' on' : ''}`} aria-hidden="true" />
    </button>
  ) : null;
}

/** The study subjects: tag study sessions with one, and see hours by subject on the Study tab. */
/** Tags for study sessions beyond the subjects above (set-up audit C11: one word, Subjects; the ones with a target are
 *  listed above, so no "None yet" beside them). */
export function Subjects({ list, plans = 0 }: { list: string[]; plans?: number }): ReactNode {
  return (
    <section className="sgroup" aria-labelledby="subj-h">
      <h2 className="over" id="subj-h">
        {plans ? 'Other subjects' : 'Subjects'}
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
            title={plans ? 'Add another subject' : 'Add a subject'}
            lead={<Plus />}
            haspopup
            opener="set-subject"
            onClick={() => openSheet({ k: 'subject' })}
          />
        </li>
      </ul>
      {list.length || plans ? null : (
        <small className="foot">None yet. Add the subjects you study to see hours for each.</small>
      )}
    </section>
  );
}
