// Settings › Study › Plans and exams (Phase L5): every study plan, each with its target and its exams, and room for
// more (up to six plans, six exams each). A plan opens its own sheet (name, colour, DAILY or WEEKLY target); each exam
// opens its sheet (name and date). Every change applies from today, so days gone by keep what they had.
// It replaced the single Study minimum and exam rows; their old addresses (the exam sheet, the Study minimum sheet)
// open here or on the exam that matters today.
import type { ReactNode } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { MAX_EXAMS, MAX_PLANS } from '../../../shared/model/studyplans.ts';
import { cfg } from '../../lib/docs.ts';
import { studyPlans } from '../../lib/studyplans.ts';
import { examChip, shadeClass, targetText } from '../../lib/studyview.ts';
import { go, openSheet } from '../../lib/ui.ts';
import { RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Plus } from '../../components/icons.tsx';
import { FROM_TODAY } from '../../components/sheets/study.tsx';
import { goalsValue } from './goals.tsx';
import { Group } from './parts.tsx';
import { Subjects, TaperSwitch } from './targets.tsx';

/** The plan's dot, in its shade. */
const Dot = ({ shade }: { shade: number }): ReactNode => (
  <i className={`pdot ${shadeClass({ shade })}`} aria-hidden="true" />
);

export function StudySet(): ReactNode {
  const s = cfg().settings,
    t = today(),
    plans = studyPlans();
  return (
    <>
      <NavBar title="Plans and exams" />
      <small className="foot">{FROM_TODAY}</small>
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
                value={targetText(p)}
                chevron
                haspopup
                opener={`plan-${p.id}`}
                label={`${p.name}, ${targetText(p)}, edit plan`}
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
        </section>
      ))}
      <Group id="pl-add">
        {plans.length < MAX_PLANS ? (
          <RowBtn
            title="Add a plan"
            lead={<Plus />}
            haspopup
            opener="addplan"
            meta={plans.length ? 'Another course or subject, with its own target' : undefined}
            onClick={() => openSheet({ k: 'studyPlan', id: null })}
          />
        ) : (
          <p className="row plain m0">Up to {MAX_PLANS} study plans.</p>
        )}
      </Group>
      <Group id="sp-rows">
        <TaperSwitch />
        <RowBtn title="Goal" value={goalsValue()} chevron opener="page-goals" onClick={() => go('more', 'goals')} />
      </Group>
      <Subjects list={s.subjects} />
    </>
  );
}
