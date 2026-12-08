import type { ReactNode } from 'react';
import { addD, fmtD, fmtS, hm, num, stlb, today } from '../../shared/model/dates.ts';
import { MAC, type MacKey } from '../../shared/model/defaults.ts';
import { classLabel, streak, tracking, weekOnPlan, weeklyAvg } from '../lib/plan.ts';
import { body, cfg, readDay } from '../lib/docs.ts';
import { isOpen, openSheet, setUi, toggleOpen, ui } from '../lib/ui.ts';
import {
  daysOnPlan,
  hasAnyData,
  liftTrends,
  rolling7,
  sinceFirst,
  summary,
  type PlanDayState,
} from '../lib/progress.ts';
import {
  briskByWeek,
  change,
  isMacro,
  macroBars,
  measureSeries,
  rangeStart,
  targets,
  totals,
  weeksIn,
  weightSeries,
  type Range,
} from '../lib/stats.ts';
import * as A from '../lib/actions.ts';
import { Bar, Chips, Empty, FormError, Input, RadioGrid, RowLink, SaveOnLeave } from '../components/ui.tsx';
import { DayStrip } from '../components/TopBar.tsx';
import { BarChart, LineChart } from '../components/Charts.tsx';
import { useState } from 'react';

const SHOW = [
  { v: 'stats', l: 'Charts' },
  { v: 'body', l: 'Log body' },
] as const;
const RANGES: { v: Range; l: string }[] = [
  { v: '1m', l: 'Month' },
  { v: '3m', l: '3 months' },
  { v: 'all', l: 'All' },
];

/** A tiny trend line for one lift (no axes; the numbers beside it carry the meaning). */
function Spark({ pts }: { pts: number[] }): ReactNode {
  if (pts.length < 2) return <span className="spark" aria-hidden="true" />;
  const lo = Math.min(...pts),
    hi = Math.max(...pts),
    W = 72,
    H = 24,
    xy = pts.map(
      (v, i) =>
        `${((i / (pts.length - 1)) * (W - 4) + 2).toFixed(1)},${(H - 2 - ((v - lo) / (hi - lo || 1)) * (H - 4)).toFixed(1)}`,
    );
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <polyline points={xy.join(' ')} />
    </svg>
  );
}

const PLAN_WORDS: Record<PlanDayState, string> = {
  on: 'on plan',
  missed: 'not on plan',
  today: 'today, still going',
  none: 'nothing planned',
  before: 'before your plan started',
};

/** Before anything is logged: what Progress will show, instead of a page of empty charts. */
function FirstWeek(): ReactNode {
  const s = cfg().settings,
    tr = s.track;
  const items = [
    tr.weight ? 'your weight trend, from the weekly average' : '',
    tr.train ? 'your lifts going up' : '',
    tr.study ? 'study hours against your target' : '',
    tr.food !== 'off' ? 'protein day by day' : '',
    'which days you stayed on plan',
  ].filter(Boolean);
  return (
    <>
      {s.goal ? (
        <div className="note goal">
          <span className="eyebrow">Your goal</span>
          <b>{s.goal}</b>
        </div>
      ) : null}
      <section className="card" aria-labelledby="first-h">
        <h2 id="first-h">Your progress starts here</h2>
        <p className="m0">
          After your first few days you will see {items.join(', ').replace(/, ([^,]*)$/, ' and $1')}.
        </p>
        <small>
          {tr.weight && tr.body
            ? 'Tick things on Today, or add a weigh-in or measurements under Log body, and this page fills in.'
            : tr.weight
              ? 'Tick things on Today, or add a weigh-in, and this page fills in.'
              : tr.body
                ? 'Tick things on Today, or add measurements under Log body, and this page fills in.'
                : 'Tick things on Today and this page fills in.'}
        </small>
        {tracking().weight ? <WeighButton /> : null}
      </section>
    </>
  );
}

/** Opens the morning weigh-in for today, the same sheet as Today's weigh-in row. */
function WeighButton(): ReactNode {
  return (
    <button
      type="button"
      className="btn sm ghost self-start"
      aria-haspopup="dialog"
      onClick={() => openSheet({ k: 'weigh', d: today() })}
    >
      Add a weigh-in
    </button>
  );
}

function Stats(): ReactNode {
  if (!hasAnyData()) return <FirstWeek />;
  const t = today(),
    s = cfg().settings,
    tr = s.track,
    from = rangeStart(ui.range, t),
    weeks = weeksIn(from, t);
  const fx = (x: number) => fmtS(addD(from, x));
  const tot = totals(from, t),
    tg = targets(from, t);
  const { dots: wd } = weightSeries(from, t),
    r7 = rolling7(from, t),
    sf = sinceFirst(from, t),
    lifts = liftTrends(from, t),
    showAll = isOpen('pg-lifts'),
    dop = daysOnPlan(from, t),
    summ = summary(from, t, r7),
    wop = weekOnPlan(t),
    sk = streak();
  const { all } = measureSeries();
  const f0 = all[0],
    f1 = all[all.length - 1];
  const bb = briskByWeek(weeks);
  const mk: MacKey = isMacro(ui.macro) && (ui.macro !== 'kcal' || tr.kcal) ? ui.macro : 'p',
    M = MAC[mk],
    pb = macroBars(weeks, mk),
    tgt = s[M[1]];
  const tile = (l: string, shown: string, v: number, target: number, u = ''): ReactNode => (
    <div className="tile" key={l}>
      <span className="eyebrow">{l}</span>
      <div className="v num">
        {shown}
        {target > 0 ? <small> of {u === ' h' ? hm(Math.round(target * 12) * 5) : `${target}${u}`}</small> : null}
      </div>
      {target > 0 ? <Bar v={v} t={target} /> : null}
    </div>
  );
  const wch = r7.length > 1 ? change(r7[0]?.y, r7[r7.length - 1]?.y, ' kg') : null;
  return (
    <>
      {s.goal ? (
        <div className="note goal">
          <span className="eyebrow">Your goal</span>
          <b>{s.goal}</b>
        </div>
      ) : null}
      <RadioGrid items={RANGES} value={ui.range} onPick={(v) => setUi({ range: v })} label="Time range" />
      <small>
        {fmtS(from)} to {fmtS(t)}
      </small>
      <p className="summary">{summ ?? 'Keep logging, and what is changing shows here.'}</p>
      <div className="tiles">
        {tr.train ? tile('Lifts done', String(tot.lifts), tot.lifts, tg.lifts) : null}
        {tr.train && s.pilates > 0 ? tile(classLabel(), String(tot.classes), tot.classes, tg.classes) : null}
        {tr.study ? tile('Study', hm(tot.studyMin), tot.studyMin / 60, tg.studyMin / 60, ' h') : null}
        {tr.food === 'off' ? null : (
          <div className="tile">
            <span className="eyebrow">Protein on target</span>
            <div className="v num">
              {tot.proteinDays}
              <small> of {tot.loggedDays} days logged</small>
            </div>
          </div>
        )}
        {tr.habits ? tile('Brisk minutes', String(tot.brisk), tot.brisk, tg.brisk) : null}
        <div className="tile">
          <span className="eyebrow">This week</span>
          <div className="v num">
            {wop.on}
            <small> of {wop.of} days on plan</small>
          </div>
          {/* A streak shows once it means something: two days or more (one rest day a week never breaks it). */}
          {sk >= 2 ? <small className="num">{sk}-day streak</small> : null}
        </div>
      </div>
      <small>
        Targets are your weekly targets, counted only for the days in this period you have been using the plan, up to
        today.
      </small>
      {tr.weight ? (
        <section className="card">
          <h2>Weight trend</h2>
          {wch ? <p className="headline num">{wch}</p> : null}
          {r7.length ? (
            <>
              <LineChart
                label="Weight trend"
                series={[{ pts: wd, dots: true }, { pts: r7 }]}
                unit=" kg"
                fmtX={fx}
                minSpan={4}
              />
              <small>Dots are single weigh-ins. The line is the 7-day average, which is what counts.</small>
            </>
          ) : (
            <Empty>No weigh-ins in this period yet.</Empty>
          )}
          <WeighButton />
        </section>
      ) : null}
      {tr.body ? (
        <section className="card">
          <h2>Waist and hips</h2>
          {sf.waist.length || sf.hips.length ? (
            <>
              <small>Change since your first measurement, in cm.</small>
              <LineChart
                label="Waist and hips, change since week 1"
                series={[
                  { name: 'Waist', pts: sf.waist, color: 'var(--plan)' },
                  { name: 'Hips', pts: sf.hips, color: 'var(--move)', dash: true },
                ]}
                unit=" cm"
                fmtX={fx}
                minSpan={2}
              />
              {sf.ratio ? (
                <small className="num">
                  Waist to hip ratio {sf.ratio.now.toFixed(2)}
                  {sf.ratio.now !== sf.ratio.was
                    ? `, ${sf.ratio.now < sf.ratio.was ? 'down' : 'up'} from ${sf.ratio.was.toFixed(2)}`
                    : ''}
                  .
                </small>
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
      ) : null}
      {tr.train ? (
        <section className="card" aria-labelledby="lifts-h">
          <h2 id="lifts-h">Lifts</h2>
          {lifts.length ? (
            <>
              <small>Best set in this period, and the change from its first session to its latest.</small>
              {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
              <ul className="lifts" role="list">
                {(showAll ? lifts : lifts.slice(0, 6)).map((l) => (
                  <li key={l.id}>
                    <span className="ln">{l.name}</span>
                    <Spark pts={l.pts} />
                    <span className="lb num">
                      <span className="sr">best </span>
                      {l.best}
                    </span>
                    <span className="lu num">
                      {l.up ? (
                        <>
                          <span className="sr">change </span>
                          {l.up}
                        </>
                      ) : (
                        ''
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {lifts.length > 6 ? (
                <RowLink expanded={showAll} onClick={() => toggleOpen('pg-lifts', showAll)}>
                  {showAll ? 'Show fewer' : `See all ${lifts.length} exercises`}
                </RowLink>
              ) : null}
            </>
          ) : (
            <Empty>No lifts logged in this period yet.</Empty>
          )}
        </section>
      ) : null}
      <section className="card" aria-labelledby="dop-h">
        <h2 id="dop-h">Days on plan</h2>
        <p className="planline">
          {dop.of ? `${dop.on} of ${dop.of} ${dop.of === 1 ? 'day' : 'days'}` : 'Nothing to count yet'}
        </p>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ol className="dgrid" aria-label="Each day" role="list">
          {dop.days
            .filter((x) => x.state !== 'before')
            .map((x) => (
              <li key={x.d} className={x.state}>
                <span className="sr">
                  {fmtS(x.d)}: {PLAN_WORDS[x.state]}
                </span>
              </li>
            ))}
        </ol>
        <ul className="dkey" aria-hidden="true">
          <li>
            <i className="on" /> On plan
          </li>
          <li>
            <i className="today" /> Today
          </li>
          <li>
            <i className="missed" /> Other days
          </li>
        </ul>
        <small>A day is on plan when at least 80% of it is done, or it is a day off.</small>
      </section>
      {tr.food !== 'off' ? (
        <section className="card">
          <h2>{M[0]}, daily average by week</h2>
          <Chips
            items={(Object.keys(MAC) as MacKey[])
              .filter((k) => k !== 'kcal' || tr.kcal)
              .map((k) => ({ v: k, l: MAC[k][0] }))}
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
                : tr.food === 'mfp'
                  ? 'Enter MyFitnessPal totals on the Eat tab to see this.'
                  : 'Add macros when you log what you ate to see this.'}
            </Empty>
          )}
        </section>
      ) : null}
      {tr.habits ? (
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
      ) : null}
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
      {tracking().weight ? (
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
              onCommit={(v) => A.logWeight(String(v ?? ''))}
              label={`Weight on ${fmtD(d)} in kg`}
              step="0.1"
            />
          </label>
          <FormError at="weighlog" />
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
      ) : null}
      {tracking().body ? (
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
      ) : null}
      {tracking().body ? (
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
      ) : null}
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
  // Nothing to log about the body when weigh-ins and measurements are off and blood tests aren't part of the plan.
  const t = tracking(),
    log = t.weight || t.body || cfg().flags.bloods;
  return (
    <>
      {log ? (
        <RadioGrid
          items={SHOW}
          value={ui.progressView === 'body' ? 'body' : 'stats'}
          onPick={(v) => setUi({ progressView: v })}
          label="Show"
        />
      ) : null}
      {log && ui.progressView === 'body' ? <BodyLog /> : <Stats />}
    </>
  );
}
