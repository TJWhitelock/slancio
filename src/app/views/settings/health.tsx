// Settings › Your data › Health answers (backlog C1–C4, owner, 20 Dec, Mockup 5, the Recommended version): the same
// questions as the first run, with What changes as they are answered, Save (with Undo) and Clear my answers. The row on
// Settings says only Given or Not given. Changes apply from today; days gone by keep what they had.
import { type ReactNode, useState } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { cleanHealth, type Health } from '../../../shared/model/healthanswers.ts';
import { NavBar } from '../../components/NavBar.tsx';
import * as A from '../../lib/actions.ts';
import { areaOn } from '../../lib/areas.ts';
import { cfg } from '../../lib/docs.ts';
import { answersFrom, type Areas, type Switches, switchesFor } from '../../lib/health.ts';
import * as W from '../../lib/healthwords.ts';
import { HealthQuestions, WhatChanges } from '../setup/Health.tsx';

function Form(): ReactNode {
  const saved = cfg().settings.health,
    [d, setD] = useState<Health>(() => cleanHealth(saved) ?? { v: 1 }),
    [sw, setSw] = useState<Switches>(() => switchesFor(saved)),
    ex = areaOn('exercise'),
    diet = areaOn('diet'),
    // With neither Exercise nor Nutrition planned, every question (they are kept for when one is).
    areas: Areas = ex || diet ? { exercise: ex, diet } : { exercise: true, diet: true };
  return (
    <section className="about flowstep hpage" aria-label={W.TITLE}>
      <p className="m0 muted">{W.INTRO}</p>
      <HealthQuestions d={d} set={setD} areas={areas} settings />
      <WhatChanges d={d} sw={sw} setSw={setSw} areas={areas} extra={W.FROM_TODAY} />
      <button type="button" className="btn" onClick={() => A.saveHealthAnswers(answersFrom(d, sw, today()), sw)}>
        {W.SAVE}
      </button>
      <button type="button" className="btn text sm self-center bad" onClick={A.clearHealthAnswers}>
        {W.CLEAR}
      </button>
    </section>
  );
}
export function HealthAnswers(): ReactNode {
  return (
    <>
      <NavBar title="Health answers" />
      {/* Drawn afresh from what is saved after Save, Clear or Undo. */}
      <Form key={JSON.stringify(cfg().settings.health ?? null)} />
    </>
  );
}
