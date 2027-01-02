// Settings › Study › Plans and exams (Phase L5): every study plan, each with its target and its exams, and room for
// more (up to six plans, six exams each). A plan opens its own sheet (name, colour, DAILY or WEEKLY target); each exam
// opens its sheet (name and date). Every change applies from today, so days gone by keep what they had.
// It replaced the single Study minimum and exam rows; their old addresses (the exam sheet, the Study minimum sheet)
// open here or on the exam that matters today.
import { type ReactNode, useId, useState } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { MAX_EXAMS, MAX_PLANS } from '../../../shared/model/studyplans.ts';
import { cfg } from '../../lib/docs.ts';
import { studyPlans } from '../../lib/studyplans.ts';
import { examChip, shadeClass, targetText } from '../../lib/studyview.ts';
import { openSheet } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { setupOf } from '../../lib/areas.ts';
import { studyDaysNow } from '../../lib/flow.ts';
import { TimeField } from '../../components/pickers.tsx';
import { weekAndWeekend } from '../../../shared/model/weektimes.ts';
import { WeekendTime } from '../setup/parts.tsx';
import { RadioGrid, RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Plus } from '../../components/icons.tsx';
import { Group } from './parts.tsx';
import { Subjects, TaperSwitch } from './targets.tsx';

/** A subject's "After the exam", in set-up's words (set-up audit C13). */
const AFTER = [
  { v: 'exam', l: 'Stop at the exam' },
  { v: 'on', l: 'Keep going' },
] as const;

/** The plan's dot, in its shade. */
const Dot = ({ shade }: { shade: number }): ReactNode => (
  <i className={`pdot ${shadeClass({ shade })}`} aria-hidden="true" />
);

/** The study time and its "Different time at weekends" (walkthrough, 31 Dec: set-up's only, before), as set-up's Study
 *  page has them: only while a plan has study days, the switch only with weekday and weekend ones. Each change saves at
 *  once and places set-up's study at it; the switch stays as set while the page is open, even with no time yet. */
function StudyTimes(): ReactNode {
  const st = setupOf(),
    days = studyDaysNow(),
    hint = useId(),
    [wk, setWk] = useState(st.studyAt ?? ''),
    [we, setWe] = useState<string | null>(st.studyAtWeekend ?? null);
  if (!days.length) return null;
  const asked = weekAndWeekend(days),
    on = asked && we != null,
    put = (w: string, e: string | null): void => {
      setWk(w);
      setWe(e);
      A.setStudyTimes({ wk: w, ...(asked && e != null ? { we: e } : {}) });
    },
    line = wk
      ? 'Subjects go one after another, each moved after anything it clashes with, or before it if there’s no room after.'
      : `Leave blank for any time ${on ? 'on weekdays' : 'that day'}.`;
  return (
    <section className="sgroup" aria-labelledby="sp-time">
      <h2 className="over" id="sp-time">
        Study time
      </h2>
      <div className="f" data-q="study-time">
        <TimeField
          label={on ? 'Weekday study time (optional)' : 'Study time (optional)'}
          value={wk}
          optional
          recall
          describedBy={hint}
          onChange={(v) => put(v, we)}
        />
        <small className="fhint" id={hint}>
          {line}
        </small>
      </div>
      {asked ? <WeekendTime q="study" noun="study time" value={we} onChange={(v) => put(wk, v)} /> : null}
    </section>
  );
}

export function StudySet(): ReactNode {
  const s = cfg().settings,
    t = today(),
    plans = studyPlans(),
    paused = s.pausedPlans ?? [];
  return (
    <>
      <NavBar title="Subjects and exams" />
      {plans.map((p) => (
        <section className="sgroup" key={p.id} aria-labelledby={`pl-${p.id}`}>
          <h2 className="sr" id={`pl-${p.id}`}>
            {p.name}
          </h2>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="rows group" role="list">
            <li className="row">
              <RowBtn
                title={p.name}
                lead={<Dot shade={p.shade} />}
                value={paused.includes(p.id) ? 'Paused' : targetText(p)}
                chevron
                haspopup
                opener={`plan-${p.id}`}
                label={`${p.name}, ${paused.includes(p.id) ? 'paused' : targetText(p)}, edit subject`}
                onClick={() => openSheet({ k: 'studyPlan', id: p.id })}
              />
            </li>
            {p.exams.map((e) => {
              const x = examChip(p, e, t);
              return (
                <li className="row" key={e.id}>
                  <RowBtn
                    title={x.label}
                    meta={x.text}
                    chevron
                    haspopup
                    opener={`exam-${e.id}`}
                    label={`Exam ${x.label}, ${x.text}`}
                    onClick={() => openSheet({ k: 'studyExam', plan: p.id, id: e.id })}
                  />
                </li>
              );
            })}
            {p.exams.length < MAX_EXAMS ? (
              <li className="row">
                <RowBtn
                  title="Add an exam"
                  lead={<Plus />}
                  haspopup
                  opener={`addexam-${p.id}`}
                  label={`Add an exam to ${p.name}`}
                  onClick={() => openSheet({ k: 'studyExam', plan: p.id, id: null })}
                />
              </li>
            ) : null}
          </ul>
          {/* After the exam (final walk N2): each subject's own, as set-up asks it, once it has an exam. */}
          {p.exams.length ? (
            <div className="f">
              <span className="flab" aria-hidden="true">
                After the exam
              </span>
              <RadioGrid
                label={`After the exam: ${p.name}`}
                items={AFTER}
                // Never asked (an exam added here): nothing shown as picked; study keeps going (review nit).
                value={p.untilExam ? 'exam' : p.goOn ? 'on' : null}
                className="seg tap"
                onPick={(v) => {
                  if (v === 'exam' ? !p.untilExam : !p.goOn) A.editStudyPlan(p.id, { untilExam: v === 'exam' });
                }}
              />
            </div>
          ) : null}
        </section>
      ))}
      <Group id="pl-add">
        {plans.length < MAX_PLANS ? (
          <RowBtn
            title="Add a subject"
            lead={<Plus />}
            haspopup
            opener="addplan"
            onClick={() => openSheet({ k: 'studyPlan', id: null })}
          />
        ) : (
          <p className="row plain m0">Up to {MAX_PLANS} subjects.</p>
        )}
      </Group>
      {/* Read again from what is kept whenever the study days change (a plan edit can drop the weekend time). */}
      <StudyTimes key={studyDaysNow().join()} />
      <Group id="sp-rows">
        <TaperSwitch />
      </Group>
      <Subjects list={s.subjects} plans={plans.length} />
    </>
  );
}
