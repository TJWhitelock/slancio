import { type ReactNode, useState } from 'react';
import { numbersHidden } from '../lib/hidenumbers.ts';
import type { Pt } from '../lib/stats.ts';
import { cmFrom, fmtLen, fmtWeight, kgText, lenAxis, unitsNow, weightAxis } from '../lib/units.ts';
import { addD, diffD, DN, fmtD, fmtS, num, pd, stlb, today } from '../../shared/model/dates.ts';
import { fig } from '../lib/studyview.ts';
import { MAC, type MacKey } from '../../shared/model/defaults.ts';
import { cap, classLabel, weeklyAvg } from '../lib/plan.ts';
import { GOOD_WEEK, planOn, trackingOn, weekScore } from '../lib/dated.ts';
import { hasGymPlan } from '../lib/areas.ts';
import { body, cfg, frozenDay, readDay } from '../lib/docs.ts';
import { savedWeeks } from '../lib/rewards.ts';
import { go, isOpen, openSheet, setUi, toggleOpen, ui } from '../lib/ui.ts';
import { hasAnyData, liftTrends, rolling7, sinceFirst, summary, weeklyTrend } from '../lib/progress.ts';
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
import { Empty, FormError, Input, RadioGrid, RowLink, SaveOnLeave } from '../components/ui.tsx';
import { DayStrip } from '../components/TopBar.tsx';
import { BarChart, GHOST_WEEKS, Ghost, LineChart, NumberTiles, type NumTile } from '../components/Charts.tsx';
import { NavBar } from '../components/NavBar.tsx';
import { Plus } from '../components/icons.tsx';
import { InfoButton } from '../components/sheets/about.tsx';
import { cycleNow, lastCycleWeight, periodOn } from '../lib/period.ts';
import { toast } from '../lib/ui.ts';

// Phase L1: Progress is no longer a tab. Its parts moved: the week view to You's Week review (Week.tsx), the lifts to
// Exercise (LiftsSection), the food by week to Diet (MacroSection), and the rest to Trends (#you/trends), opened from
// You, as is the Body log. Logging the body is a + on the body charts and in Today's + button (review N2).

/** The + on a body chart: a weigh-in, or the Body log page with measurements, photos and blood results. */
function LogBody(): ReactNode {
  return (
    <button
      type="button"
      className="iconbtn"
      aria-label="Log body"
      aria-haspopup="dialog"
      onClick={() => openSheet({ k: 'body' })}
    >
      <Plus />
    </button>
  );
}
const RANGES: { v: Range; l: string }[] = [
  { v: '1m', l: 'Month' },
  { v: '3m', l: '3 months' },
  { v: 'all', l: 'All' },
];

/** A tiny trend line for one lift (no axes; the numbers beside it carry the meaning). Also Nutrition's Body card. */
export function Spark({ pts }: { pts: number[] }): ReactNode {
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

/** Made-up points for the faint example a new person sees: a weight trend easing down, nobody's real data. */
const GHOST_WEIGHT = [68.6, 68.5, 68.6, 68.3, 68.2, 68.2, 67.9, 67.8, 67.8, 67.6].map((y, x) => ({ x: x * 3, y }));

/** Before anything is logged (review L8): faint example charts, one kind line and one action, not a page of empty boxes. */
function FirstWeek(): ReactNode {
  // Progress is about today: the plan in effect today (I-int r3), never another day's.
  const s = planOn(today()).settings,
    tr = s.track;
  return (
    <>
      {s.goal ? (
        <div className="callout goal">
          <span className="over">Your goal</span>
          <b>{s.goal}</b>
        </div>
      ) : null}
      <section className="tsec tight" aria-labelledby="first-h">
        <div className="secth">
          <h2 id="first-h">Nothing to chart yet</h2>
        </div>
        <div className="surf">
          <Ghost
            line="Tick things on Today and your trends fill in here."
            action={
              // The weigh-in is the hero's button, just above.
              <button type="button" className="btn sm tonal" onClick={() => go('today')}>
                Go to Today
              </button>
            }
          >
            {tr.weight ? (
              <LineChart
                label="Example"
                series={[{ pts: GHOST_WEIGHT }]}
                unit={weightAxis('kg').unit}
                fmtX={() => ''}
                minSpan={2}
              />
            ) : (
              <BarChart label="Example" items={GHOST_WEEKS} unit="" />
            )}
          </Ghost>
        </div>
      </section>
    </>
  );
}

/** A chart's section: a heading on the page ground (with an optional figure beside it) over a plain surface. */
function Sec(p: { id: string; title: string; cnt?: ReactNode; action?: ReactNode; children: ReactNode }): ReactNode {
  return (
    <section className="tsec" aria-labelledby={p.id}>
      <div className="secth">
        <h2 id={p.id}>{p.title}</h2>
        {p.cnt ? <span className="cnt num">{p.cnt}</span> : null}
        {p.action}
      </div>
      <div className="surf">{p.children}</div>
    </section>
  );
}

/** Which of Trends' charts show: an area tracked today, or one switched off since whose chart has data in the range
 *  being viewed (the owner's rule: the past stays visible, its values unchanged; only an empty chart is hidden). */
interface Shown {
  weight: boolean;
  body: boolean;
  train: boolean;
  food: boolean;
  habits: boolean;
}
/** The lifts' and the food by week's own range (L1 r1a #5: they lost Trends' month and all when they moved): one
 *  setting for both, three months to start with. */
function AreaRange(): ReactNode {
  // Small, as the food choices are: inside a card it has less room than Trends' own (320px with large text).
  return (
    <RadioGrid
      items={RANGES}
      value={ui.areaRange}
      onPick={(v) => setUi({ areaRange: v })}
      label="Time range"
      className="seg sm"
    />
  );
}
/** "in the last 3 months", for a chart with nothing in its range. */
const RANGE_WORDS: Record<Range, string> = { '1m': 'in the last month', '3m': 'in the last 3 months', all: '' };
const inRange = (r: Range): string => (RANGE_WORDS[r] ? ` ${RANGE_WORDS[r]}` : '');
const RANGE_CNT: Record<Range, string> = { '1m': 'Last month', '3m': 'Last 3 months', all: 'All time' };
/** What Trends' charts mean, for its info button: one line for each chart on show. */
function aboutTrends(tr: Shown): string[] {
  return [
    'Targets count only the days you’ve been on the plan.',
    tr.weight
      ? `Weight trend: dots are weigh-ins; the line is the seven-day average${weeklyTrend(today()) ? ', or with weigh-ins about once a week the average of your last 4' : ''}, which is what counts.`
      : '',
    tr.body
      ? `Waist and hips: the change since your first measurement, in ${unitsNow().m === 'in' ? 'inches' : 'cm'}.`
      : '',
    tr.habits ? 'Activity minutes (brisk walking and cardio): the dashed line is your weekly target.' : '',
  ].filter(Boolean);
}

function Stats(): ReactNode {
  if (!hasAnyData())
    return (
      <>
        <NavBar title="Trends" />
        <FirstWeek />
      </>
    );
  const t = today(),
    s = planOn(t).settings,
    tr = s.track,
    from = rangeStart(ui.range, t),
    weeks = weeksIn(from, t);
  const fx = (x: number) => fmtS(addD(from, x));
  const tot = totals(from, t),
    tg = targets(from, t);
  const { dots: wd } = weightSeries(from, t),
    r7 = rolling7(from, t),
    // Period days on the weight chart (15 Dec): only with period tracking on.
    // Each day as its switch was then, so a later change never redraws the past.
    per = Array.from({ length: diffD(t, from) + 1 }, (_, i) => i).filter(
      (i) => readDay(addD(from, i)).period === true && periodOn(addD(from, i)),
    ),
    lcw = periodOn(t) ? lastCycleWeight(t) : null,
    sf = sinceFirst(from, t),
    lifts = liftTrends(from, t),
    // Each week's score (the owner, 14 Dec), in place of days on plan: the weeks with something to aim at.
    scores = weeks.flatMap((w) => {
      const sc = weekScore(w, t);
      return sc ? [{ w, pct: sc.pct, good: sc.good }] : [];
    }),
    // Banked good weeks stay counted, as on the Logbook (score review #3).
    kept = new Set(savedWeeks() ?? []),
    goodN = scores.filter((x) => (x.good || kept.has(x.w)) && addD(x.w, 6) < t).length,
    pastN = scores.filter((x) => addD(x.w, 6) < t).length,
    summ = summary(from, t, r7);
  const { all } = measureSeries();
  const f0 = all[0],
    f1 = all[all.length - 1];
  const bb = briskByWeek(weeks);
  // An area switched off today still shows when this range has data for it (the owner's rule, I-int r4).
  const on: Shown = {
    weight: tr.weight || wd.length > 0,
    body: tr.body || sf.waist.length > 0 || sf.hips.length > 0,
    train: tr.train || lifts.length > 0 || tot.lifts > 0 || tot.classes > 0,
    // Protein and calories show only with Track macros (18 Dec); kept while this range has macros logged.
    food: tr.food === 'mfp' || (tr.food === 'off' && tot.loggedDays > 0),
    habits: tr.habits || tot.brisk > 0,
  };
  const tile = (k: string, l: string, shown: string, v: number, target: number, area: string, u = ''): NumTile => ({
    k,
    l,
    v: shown,
    area,
    ...(target > 0
      ? { of: `/ ${u === ' h' ? fig(Math.round(target * 12) * 5) : `${target}${u}`}`, f: v / target, ok: v >= target }
      : {}),
  });
  const tiles: NumTile[] = [
    ...(on.train ? [tile('lifts', 'Workouts', String(tot.lifts), tot.lifts, tg.lifts, 'train')] : []),
    ...((tr.train && s.pilates > 0) || tot.classes > 0
      ? [tile('classes', cap(classLabel()), String(tot.classes), tot.classes, tg.classes, 'train')]
      : []),
    ...(tr.study || tot.studyMin > 0
      ? [tile('study', 'Study', fig(tot.studyMin), tot.studyMin / 60, tg.studyMin / 60, 'study', ' h')]
      : []),
    ...(!on.food
      ? []
      : [
          {
            k: 'protein',
            l: 'Protein days',
            v: String(tot.proteinDays),
            of: `/ ${tot.loggedDays} logged`,
            area: 'eat',
          },
        ]),
    ...(on.habits || on.train
      ? [tile('brisk', 'Activity minutes', String(tot.brisk), tot.brisk, tg.brisk, 'move')]
      : []),
    { k: 'ticks', l: 'Ticked off', v: String(tot.ticks), area: 'plan' },
  ];
  // In the person's units (Settings → Units, 16 Dec): the chart in kg, stone or pounds, a change in kg or pounds.
  const wax = weightAxis(),
    cax = weightAxis(unitsNow().w === 'st' ? 'lb' : unitsNow().w),
    lax = lenAxis(),
    wch = r7.length > 1 ? change(cax.of(r7[0]?.y ?? 0), cax.of(r7[r7.length - 1]?.y ?? 0), cax.unit) : null,
    inW = (pts: Pt[]): Pt[] => pts.map((p) => ({ ...p, y: wax.of(p.y) })),
    inL = (pts: Pt[]): Pt[] => pts.map((p) => ({ ...p, y: lax.of(p.y) }));
  return (
    <>
      {/* How the figures and charts are counted, in the top bar's right (readiness P7). */}
      <NavBar title="Trends" trailing={<InfoButton title="About these charts" lines={aboutTrends(on)} />} />
      {s.goal ? (
        <div className="callout goal">
          <span className="over">Your goal</span>
          <b>{s.goal}</b>
        </div>
      ) : null}
      {/* A box of its own, so the choices can go one per row at 200% text. */}
      <div className="segbox">
        <RadioGrid items={RANGES} value={ui.range} onPick={(v) => setUi({ range: v })} label="Time range" />
      </div>
      <p className="summary">
        {summ ?? 'What’s changing shows here as you log.'}{' '}
        <small className="num">
          {fmtS(from)} to {fmtS(t)}
        </small>
      </p>
      <NumberTiles tiles={tiles} label="This period" />
      {/* Phase J slot: the logbook (good weeks, momentum, stamps) goes here, under the figures. */}
      {on.weight ? (
        <Sec id="wt-h" title="Weight trend" cnt={wch} action={<LogBody />}>
          {r7.length ? (
            <>
              <LineChart
                label="Weight trend"
                series={[{ pts: inW(wd), dots: true }, { pts: inW(r7) }]}
                unit={wax.unit}
                fmtX={fx}
                minSpan={4}
                marks={per}
                markName="period day"
              />
              {per.length ? (
                <small className="legend">
                  <span className="hatch" aria-hidden="true" /> Period days
                </small>
              ) : null}
              {lcw ? <small className="num">Same cycle day last cycle: {fmtWeight(lcw.was)}</small> : null}
            </>
          ) : (
            <Empty>Weigh-ins in this period show here.</Empty>
          )}
        </Sec>
      ) : null}
      {on.body ? (
        <Sec id="wh-h" title="Waist and hips" action={<LogBody />}>
          {sf.waist.length || sf.hips.length ? (
            <>
              <LineChart
                label="Waist and hips, change since week 1"
                series={[
                  { name: 'Waist', pts: inL(sf.waist), color: 'var(--plan)' },
                  { name: 'Hips', pts: inL(sf.hips), color: 'var(--move)', dash: true },
                ]}
                unit={lax.unit}
                fmtX={fx}
                minSpan={2}
              />
              {sf.ratio ? (
                <small className="num">
                  Waist to hip ratio {sf.ratio.now.toFixed(2)}
                  {sf.ratio.now !== sf.ratio.was
                    ? `, ${sf.ratio.now < sf.ratio.was ? 'down' : 'up'} from ${sf.ratio.was.toFixed(2)}`
                    : ''}
                </small>
              ) : null}
            </>
          ) : (
            <Empty>Measurements in this period show here.</Empty>
          )}
          {all.length > 1 && f0 && f1 ? (
            // Scrolls sideways inside the card when it is wider (200% text), as Blood results' table does. Nothing in
            // the table takes focus, so the box does, named by the section's heading.
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus to scroll from the keyboard
            <div className="scroll" tabIndex={0} role="region" aria-labelledby="wh-h">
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
                        <td className="r">{lax.of(a)}</td>
                        <td className="r">{lax.of(b)}</td>
                        <td className="r">{(ch > 0 ? '+' : ch < 0 ? '−' : '') + fmtLen(Math.abs(ch))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </Sec>
      ) : null}
      {/* Hide numbers (ranked list 10): the weekly scores are numbers through and through. */}
      {numbersHidden() ? null : (
        <Sec
          id="dop-h"
          title="Your weeks"
          cnt={pastN ? `${goodN} of ${pastN} good ${pastN === 1 ? 'week' : 'weeks'}` : 'Nothing to count yet'}
        >
          {scores.length ? (
            <BarChart
              label="Each week's score, as a share of your plan"
              items={scores.map((x) => ({ l: fmtS(x.w), v: Math.round(x.pct * 100) }))}
              unit="%"
              target={Math.round(GOOD_WEEK * 100)}
            />
          ) : (
            <Empty>Each week's score shows here.</Empty>
          )}
          <small>A good week is {Math.round(GOOD_WEEK * 100)}% or more of your plan.</small>
        </Sec>
      )}
      {/* An area whose tab is hidden (switched off) keeps its chart here while it has data (the owner's rule, I-int r4;
          L1 r1b #2): the lifts and the food by week live on their tabs otherwise. */}
      {!tr.train && on.train ? <LiftsSection trends /> : null}
      {/* The food by week is here since 14 Dec (Nutrition keeps today and this week). */}
      {on.food ? <MacroSection trends /> : null}
      {on.habits ? (
        <Sec id="bb-h" title="Activity minutes by week">
          {bb.some((x) => x.v > 0) ? (
            <BarChart label="Activity minutes by week" items={bb} unit=" min" target={s.brisk} />
          ) : (
            <Empty>Activity minutes in this period show here.</Empty>
          )}
        </Sec>
      ) : null}
    </>
  );
}

/** Period tracking's one home (15 Dec, Fable's first version): "Period started" for the day chosen above, the two
 *  weeks up to it to tap, and the cycle day from your own dates. Nothing on Today, no reminders, no advice. */
function PeriodCard({ d }: { d: string }): ReactNode {
  const rec = readDay(d),
    c = cycleNow(d),
    days = Array.from({ length: 14 }, (_, i) => addD(d, i - 13));
  return (
    <section className="tsec" aria-labelledby="per-h">
      <div className="secth">
        <h2 id="per-h">Period</h2>
      </div>
      <div className="surf">
        {c?.day ? (
          <p className="m0">
            <b>Day {c.day}</b>
            {c.length ? <small> · {c.length} days between your last two starts</small> : null}
          </p>
        ) : null}
        {rec.period || frozenDay(d) ? null : (
          <button type="button" className="btn tonal" onClick={() => A.periodStarted(d)}>
            Period started
          </button>
        )}
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ul className="pdays" role="list" aria-label="Period days, the two weeks to the day chosen">
          {days.map((x) => {
            const on = !!readDay(x).period,
              // A day saved as it was can't change (period review): shown, but not a button that does nothing.
              still = frozenDay(x);
            return (
              <li key={x}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={still ? `${fmtD(x)}, saved as it was` : fmtD(x)}
                  aria-disabled={still || undefined}
                  className={`${on ? 'on' : ''}${still ? ' still' : ''}`.trim()}
                  onClick={() => {
                    if (!still) A.togglePeriodOn(x);
                  }}
                >
                  <small aria-hidden="true">{DN[pd(x).getDay()]?.[0]}</small>
                  <b aria-hidden="true">{pd(x).getDate()}</b>
                </button>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          className="btn text sm self-start"
          onClick={() => toast('Period days removed', A.removePeriodDays())}
        >
          Remove period days
        </button>
      </div>
    </section>
  );
}

/** The Body log page (#progress/body): the day's weight, measurements, photos and blood results, with their history. */
export function BodyLog(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    tr = trackingOn(d),
    b = body(),
    wa = weeklyAvg('0000', '9999').slice(-6).reverse();
  const [waist, setWaist] = useState(''),
    [hips, setHips] = useState(''),
    wu = unitsNow().w,
    mu = unitsNow().m;
  const blank = { f: '', h: '', b: '', v: '', n: '' };
  const [bl, setBl] = useState(blank);
  return (
    <>
      <NavBar title="Body log" />
      <DayStrip />
      {periodOn() ? <PeriodCard d={d} /> : null}
      {tr.weight ? (
        <section className="tsec">
          <div className="secth">
            <h2 id="blw-h">Weight</h2>
          </div>
          <div className="surf">
            {/* In the person's units (Settings → Units, 16 Dec): kg or pounds in the box; stone and pounds in the
                weigh-in sheet, which has a box for each. */}
            {wu === 'st' ? (
              <div className="row">
                <span className="lbl">
                  <span className="what">Weight on {fmtD(d)}</span>
                </span>
                <span className="val num">{rec.w ? fmtWeight(rec.w) : 'Not logged'}</span>
                <button
                  type="button"
                  className="btn tonal sm"
                  aria-haspopup="dialog"
                  aria-label={`${rec.w ? 'Change' : 'Log'} the weight on ${fmtD(d)}`}
                  onClick={() => openSheet({ k: 'weigh', d })}
                >
                  {rec.w ? 'Change' : 'Weigh in'}
                </button>
              </div>
            ) : (
              // biome-ignore lint/a11y/noLabelWithoutControl: NumField renders the input inside this label
              <label className="f">
                Weight on {fmtD(d)} ({wu})
                <SaveOnLeave
                  hideLabel
                  type="number"
                  key={`wb${d}${wu}`}
                  value={rec.w == null ? undefined : wu === 'lb' ? weightAxis('lb').of(rec.w) : rec.w}
                  onCommit={(v) => A.logWeight(kgText(v, wu), d)}
                  label={`Weight on ${fmtD(d)} in ${wu}`}
                  step="0.1"
                />
              </label>
            )}
            <FormError at="weighlog" />
            {rec.w && wu === 'kg' ? (
              <small className="num">
                {rec.w} kg is {stlb(rec.w)}
              </small>
            ) : null}
            {wa.length ? (
              // Scrolls sideways inside the card when it is wider (200% text). Nothing in the table takes focus, so the box
              // does, named by the section's heading.
              // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus to scroll from the keyboard
              <div className="scroll" tabIndex={0} role="region" aria-labelledby="blw-h">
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
                        <td className="r">{fmtWeight(x.v)}</td>
                        <td className="r">{x.n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>Weekly averages appear after your first weigh-in.</Empty>
            )}
          </div>
        </section>
      ) : null}
      {tr.body ? (
        <section className="tsec">
          <div className="secth">
            <h2 id="blm-h">Measurements</h2>
          </div>
          <div className="surf">
            <div className="grid2">
              <Input type="number" label={`Waist (${mu})`} value={waist} onChange={setWaist} step="0.5" />
              <Input type="number" label={`Hips (${mu})`} value={hips} onChange={setHips} step="0.5" />
            </div>
            <FormError at="meas" />
            <button
              type="button"
              className="btn tonal"
              onClick={() => {
                if (A.addMeasure(cmFrom(mu, num(waist)), cmFrom(mu, num(hips)))) {
                  setWaist('');
                  setHips('');
                }
              }}
            >
              Save for {fmtS(d)}
            </button>
            {b.meas.length ? (
              // Scrolls sideways inside the card when it is wider (200% text); its × buttons bring themselves into view.
              // A region named by the section's heading, as the other scrolling tables.
              <div className="scroll" role="region" aria-labelledby="blm-h">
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
                          <td className="r">{x.waist != null ? fmtLen(x.waist) : '–'}</td>
                          <td className="r">{x.hips != null ? fmtLen(x.hips) : '–'}</td>
                          <td className="r">
                            <button
                              type="button"
                              className="iconbtn x"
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
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      {tr.body ? (
        <section className="tsec">
          <div className="secth">
            <h2>Photos</h2>
          </div>
          <div className="surf">
            <button type="button" className="btn tonal" onClick={A.logPhotos}>
              I took photos on {fmtS(d)}
            </button>
            {b.photos.length ? (
              <div className="chips">
                {b.photos.map((p) => (
                  <span key={p} className="chip">
                    {fmtS(p)}{' '}
                    <button
                      type="button"
                      className="iconbtn x"
                      onClick={() => A.deletePhoto(p)}
                      aria-label={`Remove photos for ${fmtS(p)}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      {cfg().flags.bloods ? (
        <section className="tsec">
          <div className="secth">
            <h2>Blood results</h2>
          </div>
          <div className="surf">
            <div className="grid2">
              <Input type="number" label="Ferritin" value={bl.f} onChange={(v) => setBl({ ...bl, f: v })} />
              <Input type="number" label="Haemoglobin" value={bl.h} onChange={(v) => setBl({ ...bl, h: v })} />
              <Input type="number" label="B12" value={bl.b} onChange={(v) => setBl({ ...bl, b: v })} />
              <Input type="number" label="Vitamin D" value={bl.v} onChange={(v) => setBl({ ...bl, v })} />
            </div>
            <label className="f">
              Notes
              <input
                type="text"
                maxLength={300}
                placeholder="Supplement dose, anything to remember"
                value={bl.n}
                onChange={(e) => setBl({ ...bl, n: e.target.value })}
              />
            </label>
            <FormError at="blood" />
            <button
              type="button"
              className="btn tonal"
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
          </div>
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
          <button type="button" className="iconbtn x" onClick={onDelete} aria-label={`Remove results for ${fmtS(x.d)}`}>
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

/** Trends (#you/trends), opened from You: the figures for a time range, weight, waist and hips, your weekly
 *  scores and brisk minutes. Each area's own charts are on its tab. */
export function Trends(): ReactNode {
  return <Stats />;
}

/** Exercise's progress (Phase L1, from Progress's Trends): each lift's best set over its range (a month, three, all),
 *  with its line and the change since its first session. On Trends (`trends`) when Exercise's tab is hidden, over
 *  Trends' own range. */
export function LiftsSection({ trends = false, max = 6 }: { trends?: boolean; max?: number }): ReactNode {
  const t = today(),
    range = trends ? ui.range : ui.areaRange;
  // About today, so only with today on show (the tab is always on today; the past-figures test draws other days).
  if (ui.date !== t && !trends) return null;
  const lifts = liftTrends(rangeStart(range, t), t),
    showAll = isOpen('pg-lifts');
  if (!lifts.length && !(trackingOn(t).train && hasGymPlan())) return null;
  return (
    <Sec id="lifts-h" title="Lifts" cnt={RANGE_CNT[range]}>
      {trends ? null : <AreaRange />}
      {lifts.length ? (
        <>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="lifts" role="list">
            {(showAll ? lifts : lifts.slice(0, max)).map((l) => (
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
          {lifts.length > max ? (
            <RowLink expanded={showAll} onClick={() => toggleOpen('pg-lifts', showAll)}>
              {showAll ? 'Show fewer' : `See all ${lifts.length} exercises`}
            </RowLink>
          ) : null}
        </>
      ) : (
        <Empty>{`Lifts you log${inRange(range)} show here.`}</Empty>
      )}
    </Sec>
  );
}

/**
 * Diet's trend (Phase L1, from Progress's Trends): a macro's daily average, week by week, over its range. On Diet,
 * protein is left out: "Protein this week" charts it just above (L1 r1a #8). On Trends (`trends`) when Diet's tab is
 * hidden, with protein and over Trends' own range.
 */
export function MacroSection({ trends = false }: { trends?: boolean }): ReactNode {
  const t = today(),
    range = trends ? ui.range : ui.areaRange;
  // About today, with today's target, so only with today on show (see LiftsSection).
  if (ui.date !== t && !trends) return null;
  const tr = planOn(t).settings.track,
    s = planOn(t).settings;
  // Macros never with "Tick it's done" (18 Dec).
  if (tr.food === 'meals') return null;
  const weeks = weeksIn(rangeStart(range, t), t),
    keys = (Object.keys(MAC) as MacKey[]).filter((k) => (k !== 'kcal' || tr.kcal) && (k !== 'p' || trends)),
    mk: MacKey = isMacro(ui.macro) && keys.includes(ui.macro) ? ui.macro : (keys[0] ?? 'p'),
    M = MAC[mk],
    pb = macroBars(weeks, mk),
    tgt = s[M[1]];
  return (
    <Sec id="mac-h" title={`${M[0]}, daily average by week`} cnt={RANGE_CNT[range]}>
      {trends ? null : <AreaRange />}
      {/* A box of its own, so a small phone with large text can put the choices on two rows. */}
      <div className="macbox">
        <RadioGrid
          items={keys.map((k) => ({ v: k, l: MAC[k][0] }))}
          value={mk}
          onPick={(v) => setUi({ macro: v })}
          label="Macro"
          className="seg sm"
        />
      </div>
      {pb.some((x) => x.v > 0) ? (
        <BarChart label={M[0]} items={pb} unit={M[2]} target={tgt} />
      ) : (
        <Empty>
          {mk === 'p' || mk === 'kcal'
            ? `Food you log${inRange(range)} shows here.`
            : tr.food === 'mfp'
              ? 'Shows here once your day’s totals include it.'
              : 'Shows here once what you log includes it.'}
        </Empty>
      )}
    </Sec>
  );
}
