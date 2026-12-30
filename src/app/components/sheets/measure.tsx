// The measurement sheet (batch F, 28 Dec; mockup "body-mocks", the Recommended frames): Female and Male, starting from
// the person's Sex (neither picked, and both drawings, if it is somehow not set), the drawing of where to measure, then
// a row for each place, numbered as on the drawing, with its one line and a box in cm or inches. The choice only
// changes the drawing; the rows are the same. Save keeps the day's measurements (a second set that day replaces it, with
// Undo); a box left as it started keeps its stored value, and 0, a minus or junk is refused, naming the box (batch F
// review). Remove takes the day's measurements away, with Undo.
import { type ReactNode, useId, useState } from 'react';
import { fmtD } from '../../../shared/model/dates.ts';
import type { MeasKey } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { body, cfg } from '../../lib/docs.ts';
import { measProblem } from '../../lib/changes/body.ts';
import { boxesFrom, boxesToCm, type MeasBoxes, MEAS_PLACES } from '../../lib/measures.ts';
import { closeSheet } from '../../lib/ui.ts';
import { unitsNow } from '../../lib/units.ts';
import { RadioGrid } from '../ui.tsx';
import { type FigureKind, MeasureFigure } from '../MeasureFigure.tsx';
import { SheetPage } from './frame.tsx';

const FIGURES: { v: FigureKind; l: string }[] = [
  { v: 'female', l: 'Female' },
  { v: 'male', l: 'Male' },
];
/** The drawing to start on: the person's Sex, or none (both shown) when it isn't Female or Male. */
export const figureFrom = (sex: string | undefined): FigureKind | null =>
  sex === 'female' || sex === 'male' ? sex : null;

export function MeasureSheet({ d }: { d: string }): ReactNode {
  const mu = unitsNow().m,
    was = body().meas.find((x) => x.d === d),
    uid = useId();
  const [fig, setFig] = useState<FigureKind | null>(() => figureFrom(cfg().settings.sex));
  // The day's measurements already kept, in the person's units, so saving again changes them rather than losing them.
  const [start] = useState<MeasBoxes>(() => boxesFrom(was, mu)),
    [v, setV] = useState<MeasBoxes>(start),
    // The box a refused save named: marked, and focused.
    [bad, setBad] = useState<MeasKey | null>(null);
  const save = (): void => {
    const cm = boxesToCm(v, start, was, mu),
      k = measProblem(cm)?.k ?? null;
    setBad(k);
    if (!A.addMeasure(d, cm) && k) document.getElementById(`${uid}-${k}`)?.focus();
  };
  return (
    <SheetPage title="Measurements" size="full" save={{ l: 'Save', on: save }}>
      <small>{fmtD(d)}</small>
      <RadioGrid label="Drawing" items={FIGURES} value={fig} onPick={setFig} className="seg tap" />
      <div className={`measfig${fig ? '' : ' two'}`}>
        {fig ? (
          <MeasureFigure kind={fig} />
        ) : (
          <>
            <MeasureFigure kind="female" />
            <MeasureFigure kind="male" />
          </>
        )}
      </div>
      <ol className="msites">
        {MEAS_PLACES.map((p, i) => (
          <li key={p.k} className="msite">
            <span className="mnum" aria-hidden="true">
              {i + 1}
            </span>
            <span className="mwhat">
              <label htmlFor={`${uid}-${p.k}`}>{p.name}</label>
              <small id={`${uid}-${p.k}-d`}>{p.how}</small>
            </span>
            <span className="munit">
              <input
                id={`${uid}-${p.k}`}
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0"
                aria-describedby={`${uid}-${p.k}-d`}
                aria-invalid={bad === p.k || undefined}
                aria-label={`${p.name} in ${mu === 'in' ? 'inches' : 'cm'}`}
                value={v[p.k]}
                onChange={(e) => setV({ ...v, [p.k]: e.target.value })}
              />
              <span aria-hidden="true">{mu}</span>
            </span>
          </li>
        ))}
      </ol>
      {was ? (
        <button
          type="button"
          className="btn text bad"
          onClick={() => {
            closeSheet();
            A.deleteMeasure(d);
          }}
        >
          Remove these measurements
        </button>
      ) : null}
    </SheetPage>
  );
}
