// The measurement sheet (batch F, 28 Dec; mockup "body-mocks", the Recommended frames): Female and Male, starting from
// the person's Sex (neither picked, and both drawings, if it is somehow not set), the drawing of where to measure, then
// a row for each place, numbered as on the drawing, with its one line and a box in cm or inches. The choice only
// changes the drawing; the rows are the same. Save keeps the day's measurements (a second set that day replaces it).
import { type ReactNode, useId, useState } from 'react';
import { fmtD, num } from '../../../shared/model/dates.ts';
import { MEAS_KEYS, type MeasKey } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { body, cfg } from '../../lib/docs.ts';
import { MEAS_PLACES } from '../../lib/measures.ts';
import { cmFrom, lenAxis, unitsNow } from '../../lib/units.ts';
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
    lax = lenAxis(mu),
    was = body().meas.find((x) => x.d === d),
    uid = useId();
  const [fig, setFig] = useState<FigureKind | null>(() => figureFrom(cfg().settings.sex));
  // The day's measurements already kept, in the person's units, so saving again changes them rather than losing them.
  const [v, setV] = useState<Record<MeasKey, string>>(
    () =>
      Object.fromEntries(MEAS_KEYS.map((k) => [k, was?.[k] != null ? String(lax.of(was[k] as number)) : ''])) as Record<
        MeasKey,
        string
      >,
  );
  const save = (): void => {
    const cm = Object.fromEntries(MEAS_KEYS.map((k) => [k, cmFrom(mu, num(v[k]))])) as Record<MeasKey, number | null>;
    A.addMeasure(d, cm);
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
                aria-label={`${p.name} in ${mu === 'in' ? 'inches' : 'cm'}`}
                value={v[p.k]}
                onChange={(e) => setV({ ...v, [p.k]: e.target.value })}
              />
              <span aria-hidden="true">{mu}</span>
            </span>
          </li>
        ))}
      </ol>
    </SheetPage>
  );
}
