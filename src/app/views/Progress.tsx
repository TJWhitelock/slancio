import type { ReactNode } from 'react';
import { addD, diffD, fmtD, fmtS, hrs, num, stlb, today } from '../../shared/model/dates.ts';
import { MAC, type MacKey } from '../../shared/model/defaults.ts';
import { classLabel, streak, weeklyAvg } from '../lib/plan.ts';
import { body, cfg, readDay } from '../lib/docs.ts';
import { setUi, ui } from '../lib/ui.ts';
import {
  briskByWeek,
  change,
  exerciseNames,
  isMacro,
  liftSessions,
  macroBars,
  measureSeries,
  rangeStart,
  studyByWeek,
  targets,
  totals,
  weeksIn,
  weightSeries,
  type Range,
} from '../lib/stats.ts';
import * as A from '../lib/actions.ts';
import { Bar, Chips, Empty, FormError, Input, SaveOnLeave } from '../components/ui.tsx';
import { DayStrip } from '../components/TopBar.tsx';
import { BarChart, LineChart } from '../components/Charts.tsx';
import { useState } from 'react';

const RANGES: { v: Range; l: string }[] = [
  { v: '1w', l: '1 week' },
  { v: '1m', l: '1 month' },
  { v: '3m', l: '3 months' },
  { v: 'all', l: 'All' },
];

function Stats(): ReactNode {
  const t = today(),
    s = cfg().settings,
    from = rangeStart(ui.range, t),
    weeks = weeksIn(from, t);
  const dayX = (d: string) => diffD(d, from),
    fx = (x: number) => fmtS(addD(from, x));
  const tot = totals(from, t),
    tg = targets(from, t);
  const { dots: wd, weekly: wa } = weightSeries(from, t);
  const { all, inRange: ms, waist: wp, hips: hp } = measureSeries(from, t);
  const f0 = all[0],
    f1 = all[all.length - 1];
  const names = exerciseNames(),
    sess = liftSessions();
  const exId = names[ui.progressLift] ? ui.progressLift : (Object.keys(names)[0] ?? '');
  const cur = (sess[exId] ?? []).filter((x) => x.d >= from && x.d <= t),
    useW = cur.some((x) => x.top > 0);
  const sb = studyByWeek(weeks),
    bb = briskByWeek(weeks);
  const mk: MacKey = isMacro(ui.macro) ? ui.macro : 'p',
    M = MAC[mk],
    pb = macroBars(ui.range, from, weeks, mk),
    tgt = s[M[1]];
  const tile = (l: string, shown: string, v: number, target: number, u = ''): ReactNode => (
    <div className="tile" key={l}>
      <span className="eyebrow">{l}</span>
      <div className="v num">
        {shown}
        {target > 0 ? (
          <small>
            {' '}
            of {u === ' h' ? hrs(target * 60) : target}
            {u}
          </small>
        ) : null}
      </div>
      {target > 0 ? <Bar v={v} t={target} /> : null}
    </div>
  );
  const wch = wa.length > 1 ? change(wa[0]?.y, wa[wa.length - 1]?.y, ' kg') : null;
  return (
    <>
      {s.goal ? (
        <div className="note goal">
          <span className="eyebrow">Your goal</span>
          <b>{s.goal}</b>
        </div>
      ) : null}
      <Chips items={RANGES} value={ui.range} onPick={(v) => setUi({ range: v })} label="Time range" />
      <small>
        {fmtS(from)} to {fmtS(t)}
      </small>
      <div className="tiles">
        {tile('Lifts done', String(tot.lifts), tot.lifts, tg.lifts)}
        {cfg().settings.pilates > 0 ? tile(classLabel(), String(tot.classes), tot.classes, tg.classes) : null}
        {tile('Study', `${hrs(tot.studyMin)} h`, tot.studyMin / 60, tg.studyMin / 60, ' h')}
        <div className="tile">
          <span className="eyebrow">Protein on target</span>
          <div className="v num">
            {tot.proteinDays}
            <small> of {tot.loggedDays} days logged</small>
          </div>
        </div>
        {tile('Brisk minutes', String(tot.brisk), tot.brisk, tg.brisk)}
        <div className="tile">
          <span className="eyebrow">Streak</span>
          <div className="v num">
            {streak()}
            <small> days</small>
          </div>
        </div>
      </div>
      <small>
        Targets are your weekly targets, counted only for the days in this period you have been using the plan, up to
        today.
      </small>
      <section className="card">
        <h2>Weight, weekly average</h2>
        {wch ? (
          <p className="headline num">
            {wch} <small>since the week of {fx(wa[0]?.x ?? 0)}</small>
          </p>
        ) : null}
        {wa.length ? (
          <>
            <LineChart
              label="Weight, weekly average"
              series={[{ pts: wd, dots: true }, { pts: wa }]}
              unit=" kg"
              fmtX={fx}
              minSpan={4}
            />
            <small>
              Faint dots are single weigh-ins. The line is the weekly average, which is the number that matters.
            </small>
          </>
        ) : (
          <Empty>No weigh-ins in this period yet.</Empty>
        )}
      </section>
      <section className="card">
        <h2>Waist and hips</h2>
        {ms.length ? (
          <>
            {wp.length ? (
              <>
                <h3>
                  Waist (cm)
                  {wp.length > 1 ? (
                    <span className="headline-s num"> · {change(wp[0]?.y, wp[wp.length - 1]?.y, ' cm')}</span>
                  ) : null}
                </h3>
                <LineChart label="Waist in cm" series={[{ name: 'Waist', pts: wp }]} unit=" cm" fmtX={fx} minSpan={6} />
              </>
            ) : null}
            {hp.length ? (
              <>
                <h3>
                  Hips (cm)
                  {hp.length > 1 ? (
                    <span className="headline-s num"> · {change(hp[0]?.y, hp[hp.length - 1]?.y, ' cm')}</span>
                  ) : null}
                </h3>
                <LineChart label="Hips in cm" series={[{ name: 'Hips', pts: hp }]} unit=" cm" fmtX={fx} minSpan={6} />
              </>
            ) : null}
          </>
        ) : (
          <Empty>No measurements in this period yet.</Empty>
        )}
        {all.length > 1 && f0 && f1 ? (
          <table>
            <thead>
              <tr>
                <th>
                  <span className="sr">Measurement</span>
                </th>
                <th className="r">First</th>
                <th className="r">Latest</th>
                <th className="r">Change</th>
              </tr>
            </thead>
            <tbody>
              {(['waist', 'hips'] as const).map((k) => {
                const a = f0[k],
                  b = f1[k];
                if (!a || !b) return null;
                const ch = Math.round((b - a) * 10) / 10;
                return (
                  <tr key={k}>
                    <td>{k === 'waist' ? 'Waist' : 'Hips'}</td>
                    <td className="r">{a}</td>
                    <td className="r">{b}</td>
                    <td className="r">{(ch > 0 ? '+' : '') + ch} cm</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </section>
      <section className="card">
        <h2>Lift progress</h2>
        <label className="f">
          Exercise
          <select value={exId} onChange={(e) => setUi({ progressLift: e.target.value })}>
            {Object.keys(names).map((id) => (
              <option key={id} value={id}>
                {names[id]}
              </option>
            ))}
          </select>
        </label>
        {cur.length ? (
          <>
            <LineChart
              label="Lift progress"
              series={[{ pts: cur.map((x) => ({ x: dayX(x.d), y: useW ? x.top : x.reps })) }]}
              unit={useW ? ' kg' : ' reps'}
              fmtX={fx}
              minSpan={useW ? 10 : 4}
            />
            <small>Heaviest set each session{useW ? '' : ' (reps, as no weight is logged)'}.</small>
          </>
        ) : (
          <Empty>No sessions logged for this lift in this period.</Empty>
        )}
        {Object.keys(sess).length ? (
          <table>
            <thead>
              <tr>
                <th>Lift</th>
                <th className="r">First</th>
                <th className="r">Latest</th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(sess)
                .filter((id) => names[id])
                .map((id) => {
                  const list = sess[id] ?? [],
                    a = list[0],
                    b = list[list.length - 1];
                  const f = (x?: { top: number; reps: number }) =>
                    !x ? '' : x.top ? `${x.top} kg × ${x.reps}` : `${x.reps} reps`;
                  return (
                    <tr key={id}>
                      <td>{names[id]}</td>
                      <td className="r">{f(a)}</td>
                      <td className="r">{f(b)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        ) : null}
      </section>
      <section className="card">
        <h2>Study hours by week</h2>
        {sb.some((x) => x.v > 0) ? (
          <>
            <BarChart label="Study hours by week" items={sb} unit=" h" target={s.studyMin} />
            <small>The dashed line is your {s.studyMin} hour minimum.</small>
          </>
        ) : (
          <Empty>No study ticked in this period yet.</Empty>
        )}
      </section>
      <section className="card">
        <h2>
          {M[0]}
          {ui.range === '1w' ? ' by day' : ', daily average by week'}
        </h2>
        <Chips
          items={(Object.keys(MAC) as MacKey[]).map((k) => ({ v: k, l: MAC[k][0] }))}
          value={mk}
          onPick={(v) => setUi({ macro: v })}
          label="Macro"
        />
        {pb.some((x) => x.v > 0) ? (
          <>
            <BarChart label={M[0]} items={pb} unit={M[2]} target={tgt} />
            <small>
              The dashed line is your target of {tgt}
              {M[2]}. Averages count only days with food logged.
            </small>
          </>
        ) : (
          <Empty>
            {mk === 'p' || mk === 'kcal'
              ? 'No food logged in this period yet.'
              : 'Enter MyFitnessPal totals on the Food tab to see this.'}
          </Empty>
        )}
      </section>
      <section className="card">
        <h2>Brisk minutes by week</h2>
        {bb.some((x) => x.v > 0) ? (
          <>
            <BarChart label="Brisk minutes by week" items={bb} unit=" min" target={s.brisk} />
            <small>The dashed line is your {s.brisk} minute target for a healthy heart.</small>
          </>
        ) : (
          <Empty>No brisk minutes logged in this period yet.</Empty>
        )}
      </section>
      <section className="card">
        <h2>Ticks</h2>
        <p className="m0">
          <b className="num">{tot.ticks}</b> schedule items ticked in this period.
        </p>
      </section>
    </>
  );
}

function BodyLog(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    b = body(),
    wa = weeklyAvg('0000', '9999').slice(-6).reverse();
  const [waist, setWaist] = useState(''),
    [hips, setHips] = useState('');
  const blank = { f: '', h: '', b: '', v: '', n: '' };
  const [bl, setBl] = useState(blank);
  return (
    <>
      <DayStrip />
      <section className="card">
        <h2>Weight</h2>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: NumField renders the input inside this label */}
        <label className="f">
          Weight on {fmtD(d)} (kg)
          <SaveOnLeave
            hideLabel
            type="number"
            key={`wb${d}`}
            value={rec.w}
            onCommit={(v) => A.setWeight(num(v))}
            label={`Weight on ${fmtD(d)} in kg`}
            step="0.1"
          />
        </label>
        {rec.w ? (
          <small className="num">
            {rec.w} kg is {stlb(rec.w)}
          </small>
        ) : null}
        {wa.length ? (
          <table>
            <thead>
              <tr>
                <th>Week of</th>
                <th className="r">Average</th>
                <th className="r">Weigh-ins</th>
              </tr>
            </thead>
            <tbody>
              {wa.map((x) => (
                <tr key={x.d}>
                  <td>{fmtS(x.d)}</td>
                  <td className="r">{x.v.toFixed(1)} kg</td>
                  <td className="r">{x.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>Weekly averages appear after your first weigh-in.</Empty>
        )}
        <small>Single days swing with salt, sleep and hormones. Compare weekly averages only.</small>
      </section>
      <section className="card">
        <h2>Measurements</h2>
        <small>Every 2 weeks. Waist at the navel, hips at the widest point.</small>
        <div className="grid2">
          <Input type="number" label="Waist (cm)" value={waist} onChange={setWaist} step="0.5" />
          <Input type="number" label="Hips (cm)" value={hips} onChange={setHips} step="0.5" />
        </div>
        <FormError at="meas" />
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            if (A.addMeasure(num(waist), num(hips))) {
              setWaist('');
              setHips('');
            }
          }}
        >
          Save for {fmtS(d)}
        </button>
        {b.meas.length ? (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th className="r">Waist</th>
                <th className="r">Hips</th>
                <th>
                  <span className="sr">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {b.meas
                .slice()
                .reverse()
                .map((x) => (
                  <tr key={x.d}>
                    <td>{fmtS(x.d)}</td>
                    <td className="r">{x.waist ?? '–'}</td>
                    <td className="r">{x.hips ?? '–'}</td>
                    <td className="r">
                      <button
                        type="button"
                        className="x"
                        onClick={() => A.deleteMeasure(x.d)}
                        aria-label={`Remove measurements for ${fmtS(x.d)}`}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        ) : null}
      </section>
      <section className="card">
        <h2>Photos</h2>
        <small>Every 4 weeks, same light and clothes. They stay in your phone's album.</small>
        <button type="button" className="btn ghost" onClick={A.logPhotos}>
          I took photos on {fmtS(d)}
        </button>
        {b.photos.length ? (
          <div className="chips">
            {b.photos.map((p) => (
              <span key={p} className="chip">
                {fmtS(p)}{' '}
                <button
                  type="button"
                  className="x"
                  onClick={() => A.deletePhoto(p)}
                  aria-label={`Remove photos for ${fmtS(p)}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </section>
      {cfg().flags.bloods ? (
        <section className="card">
          <h2>Blood results</h2>
          <small>Record what the GP gives you. Leave blanks for anything not tested.</small>
          <div className="grid2">
            <Input type="number" label="Ferritin" value={bl.f} onChange={(v) => setBl({ ...bl, f: v })} />
            <Input type="number" label="Haemoglobin" value={bl.h} onChange={(v) => setBl({ ...bl, h: v })} />
            <Input type="number" label="B12" value={bl.b} onChange={(v) => setBl({ ...bl, b: v })} />
            <Input type="number" label="Vitamin D" value={bl.v} onChange={(v) => setBl({ ...bl, v })} />
          </div>
          <label className="f">
            Notes (GP advice, supplement dose)
            <input type="text" maxLength={300} value={bl.n} onChange={(e) => setBl({ ...bl, n: e.target.value })} />
          </label>
          <FormError at="blood" />
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              if (A.addBlood({ f: num(bl.f), h: num(bl.h), b: num(bl.b), v: num(bl.v), n: bl.n })) setBl(blank);
            }}
          >
            Save for {fmtS(d)}
          </button>
          {b.bloods.length ? (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="r">Ferr.</th>
                    <th className="r">Hb</th>
                    <th className="r">B12</th>
                    <th className="r">Vit D</th>
                    <th>
                      <span className="sr">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {b.bloods
                    .map((x, i) => ({ x, i }))
                    .reverse()
                    .map(({ x, i }) => (
                      <BloodRows key={x.d + i} x={x} onDelete={() => A.deleteBlood(i)} />
                    ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
function BloodRows({ x, onDelete }: { x: ReturnType<typeof body>['bloods'][number]; onDelete: () => void }): ReactNode {
  return (
    <>
      <tr>
        <td>{fmtS(x.d)}</td>
        <td className="r">{x.f ?? '–'}</td>
        <td className="r">{x.h ?? '–'}</td>
        <td className="r">{x.b ?? '–'}</td>
        <td className="r">{x.v ?? '–'}</td>
        <td className="r">
          <button type="button" className="x" onClick={onDelete} aria-label={`Remove results for ${fmtS(x.d)}`}>
            ×
          </button>
        </td>
      </tr>
      {x.n ? (
        <tr>
          <td colSpan={6}>
            <small>{x.n}</small>
          </td>
        </tr>
      ) : null}
    </>
  );
}

export function Progress(): ReactNode {
  return (
    <>
      <div className="seg" role="group" aria-label="Show">
        <button
          type="button"
          className={ui.progressView === 'stats' ? 'on' : ''}
          aria-pressed={ui.progressView === 'stats'}
          onClick={() => setUi({ progressView: 'stats' })}
        >
          Charts
        </button>
        <button
          type="button"
          className={ui.progressView === 'body' ? 'on' : ''}
          aria-pressed={ui.progressView === 'body'}
          onClick={() => setUi({ progressView: 'body' })}
        >
          Log body
        </button>
      </div>
      {ui.progressView === 'body' ? <BodyLog /> : <Stats />}
    </>
  );
}
