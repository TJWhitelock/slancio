import { type ReactNode, useState } from 'react';
import { addD, fmtD, fmtS, hm, num, stlb, today } from '../../shared/model/dates.ts';
import { MAC, type MacKey } from '../../shared/model/defaults.ts';
import { cap, classLabel, tracking, weekOnPlan, weeklyAvg } from '../lib/plan.ts';
import { body, cfg, readDay } from '../lib/docs.ts';
import { go, isOpen, openSheet, setUi, showProgress, toggleOpen, ui } from '../lib/ui.ts';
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
import { Empty, FormError, Input, RadioGrid, RowLink, SaveOnLeave } from '../components/ui.tsx';
import { DayStrip } from '../components/TopBar.tsx';
import { BarChart, GHOST_WEEKS, Ghost, LineChart, NumberTiles, type NumTile } from '../components/Charts.tsx';
import { Week } from './Week.tsx';
import { NavBar } from '../components/NavBar.tsx';
import { Plus } from '../components/icons.tsx';
import { InfoButton } from '../components/sheets/about.tsx';

// The week comes first (it moved here from Today), then Trends. Logging the body is a + on the body charts and in
// Today's + button, opening the Body log page (review N2, F review r1a #3).
const SHOW = [
  { v: 'week', l: 'Week' },
  { v: 'stats', l: 'Trends' },
] as const;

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

/** Made-up points for the faint example a new person sees: a weight trend easing down, nobody's real data. */
const GHOST_WEIGHT = [68.6, 68.5, 68.6, 68.3, 68.2, 68.2, 67.9, 67.8, 67.8, 67.6].map((y, x) => ({ x: x * 3, y }));

/** Before anything is logged (review L8): faint example charts, one kind line and one action, not a page of empty boxes. */
function FirstWeek(): ReactNode {
  const s = cfg().settings,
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
              <LineChart label="Example" series={[{ pts: GHOST_WEIGHT }]} unit=" kg" fmtX={() => ''} minSpan={2} />
            ) : (
              <BarChart label="Example" items={GHOST_WEEKS} unit="" />
            )}
          </Ghost>
        </div>
      </section>
    </>
  );
}

/** Opens the morning weigh-in for today, the same sheet as Today's weigh-in row. */
function WeighButton(): ReactNode {
  return (
    <button
      type="button"
      className="btn wide"
      aria-haspopup="dialog"
      onClick={() => openSheet({ k: 'weigh', d: today() })}
    >
      Add a weigh-in
    </button>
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

/**
 * Progress's hero, above its segments (one per tab, like Today's): how this week is going in days on plan, the one
 * line saying what counts, and the one button, a weigh-in.
 */
function ProgressHero(): ReactNode {
  const t = today(),
    wop = weekOnPlan(t);
  return (
    <section className="card hero tabhero" aria-labelledby="ph-o">
      <div className="herotext">
        <p id="ph-o" className="over hl">
          This week
        </p>
        {/* A new person's first days are not counted against them: nothing is logged yet. */}
        <h2 className="daytitle num">
          {wop.of && hasAnyData() ? `${wop.on} of ${wop.of} days on plan` : 'Nothing to count yet'}
        </h2>
        <p className="hsub">A day counts when most of it is done, or it’s a day off.</p>
      </div>
      {tracking().weight ? <WeighButton /> : null}
    </section>
  );
}

/** What Trends' charts mean, for its info button: one line for each chart on show. */
function aboutTrends(): string[] {
  const tr = cfg().settings.track;
  return [
    'Targets count only the days you’ve been on the plan.',
    tr.weight ? 'Weight trend: dots are weigh-ins; the line is the seven-day average, which is what counts.' : '',
    tr.body ? 'Waist and hips: the change since your first measurement, in cm.' : '',
    tr.train ? 'Lifts: the best set in this period, and the change since its first session.' : '',
    tr.food !== 'off' ? 'Food by week: the dashed line is your target. Averages count only days with food logged.' : '',
    tr.habits ? 'Brisk minutes: the dashed line is your weekly target, for a healthy heart.' : '',
  ].filter(Boolean);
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
    summ = summary(from, t, r7);
  const { all } = measureSeries();
  const f0 = all[0],
    f1 = all[all.length - 1];
  const bb = briskByWeek(weeks);
  const mk: MacKey = isMacro(ui.macro) && (ui.macro !== 'kcal' || tr.kcal) ? ui.macro : 'p',
    M = MAC[mk],
    pb = macroBars(weeks, mk),
    tgt = s[M[1]];
  const tile = (k: string, l: string, shown: string, v: number, target: number, area: string, u = ''): NumTile => ({
    k,
    l,
    v: shown,
    area,
    ...(target > 0
      ? { of: `/ ${u === ' h' ? hm(Math.round(target * 12) * 5) : `${target}${u}`}`, f: v / target, ok: v >= target }
      : {}),
  });
  const tiles: NumTile[] = [
    ...(tr.train ? [tile('lifts', 'Workouts', String(tot.lifts), tot.lifts, tg.lifts, 'train')] : []),
    ...(tr.train && s.pilates > 0
      ? [tile('classes', cap(classLabel()), String(tot.classes), tot.classes, tg.classes, 'train')]
      : []),
    ...(tr.study ? [tile('study', 'Study', hm(tot.studyMin), tot.studyMin / 60, tg.studyMin / 60, 'study', ' h')] : []),
    ...(tr.food === 'off'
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
    ...(tr.habits ? [tile('brisk', 'Brisk minutes', String(tot.brisk), tot.brisk, tg.brisk, 'move')] : []),
    { k: 'ticks', l: 'Ticked off', v: String(tot.ticks), area: 'plan' },
  ];
  const wch = r7.length > 1 ? change(r7[0]?.y, r7[r7.length - 1]?.y, ' kg') : null;
  return (
    <>
      {s.goal ? (
        <div className="callout goal">
          <span className="over">Your goal</span>
          <b>{s.goal}</b>
        </div>
      ) : null}
      <RadioGrid items={RANGES} value={ui.range} onPick={(v) => setUi({ range: v })} label="Time range" />
      <p className="summary">
        {summ ?? 'What’s changing shows here as you log.'}{' '}
        <small className="num">
          {fmtS(from)} to {fmtS(t)}
        </small>
      </p>
      <NumberTiles tiles={tiles} label="This period" />
      {/* The hero's line is the screen's one helper line; how the figures and charts are counted is behind this. */}
      <div className="infoline end">
        <InfoButton title="About these charts" lines={aboutTrends()} />
      </div>
      {/* Phase J slot: the logbook (good weeks, momentum, stamps) goes here, under the figures. */}
      {tr.weight ? (
        <Sec id="wt-h" title="Weight trend" cnt={wch} action={<LogBody />}>
          {r7.length ? (
            <LineChart
              label="Weight trend"
              series={[{ pts: wd, dots: true }, { pts: r7 }]}
              unit=" kg"
              fmtX={fx}
              minSpan={4}
            />
          ) : (
            <Empty>Weigh-ins in this period show here.</Empty>
          )}
        </Sec>
      ) : null}
      {tr.body ? (
        <Sec id="wh-h" title="Waist and hips" action={<LogBody />}>
          {sf.waist.length || sf.hips.length ? (
            <>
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
                </small>
              ) : null}
            </>
          ) : (
            <Empty>Measurements in this period show here.</Empty>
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
        </Sec>
      ) : null}
      {tr.train ? (
        <Sec id="lifts-h" title="Lifts">
          {lifts.length ? (
            <>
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
            <Empty>Lifts you log in this period show here.</Empty>
          )}
        </Sec>
      ) : null}
      <Sec
        id="dop-h"
        title="Days on plan"
        cnt={dop.of ? `${dop.on} of ${dop.of} ${dop.of === 1 ? 'day' : 'days'}` : 'Nothing to count yet'}
      >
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
      </Sec>
      {tr.food !== 'off' ? (
        <Sec id="mac-h" title={`${M[0]}, daily average by week`}>
          {/* A box of its own, so a narrow phone or large text can put the five choices on two rows. */}
          <div className="macbox">
            <RadioGrid
              items={(Object.keys(MAC) as MacKey[])
                .filter((k) => k !== 'kcal' || tr.kcal)
                .map((k) => ({ v: k, l: MAC[k][0] }))}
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
                ? 'Food you log in this period shows here.'
                : tr.food === 'mfp'
                  ? 'Shows here once your MyFitnessPal totals include it.'
                  : 'Shows here once what you log includes it.'}
            </Empty>
          )}
        </Sec>
      ) : null}
      {tr.habits ? (
        <Sec id="bb-h" title="Brisk minutes by week">
          {bb.some((x) => x.v > 0) ? (
            <BarChart label="Brisk minutes by week" items={bb} unit=" min" target={s.brisk} />
          ) : (
            <Empty>Brisk minutes in this period show here.</Empty>
          )}
        </Sec>
      ) : null}
    </>
  );
}

/** The Body log page (#progress/body): the day's weight, measurements, photos and blood results, with their history. */
export function BodyLog(): ReactNode {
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
      <NavBar title="Body log" />
      <DayStrip />
      {tracking().weight ? (
        <section className="tsec">
          <div className="secth">
            <h2>Weight</h2>
          </div>
          <div className="surf">
            {/* biome-ignore lint/a11y/noLabelWithoutControl: NumField renders the input inside this label */}
            <label className="f">
              Weight on {fmtD(d)} (kg)
              <SaveOnLeave
                hideLabel
                type="number"
                key={`wb${d}`}
                value={rec.w}
                onCommit={(v) => A.logWeight(String(v ?? ''), d)}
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
          </div>
        </section>
      ) : null}
      {tracking().body ? (
        <section className="tsec">
          <div className="secth">
            <h2>Measurements</h2>
          </div>
          <div className="surf">
            <small>Every two weeks. Waist at the navel, hips at the widest point.</small>
            <div className="grid2">
              <Input type="number" label="Waist (cm)" value={waist} onChange={setWaist} step="0.5" />
              <Input type="number" label="Hips (cm)" value={hips} onChange={setHips} step="0.5" />
            </div>
            <FormError at="meas" />
            <button
              type="button"
              className="btn tonal"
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
            ) : null}
          </div>
        </section>
      ) : null}
      {tracking().body ? (
        <section className="tsec">
          <div className="secth">
            <h2>Photos</h2>
          </div>
          <div className="surf">
            <small>Every four weeks, same light and clothes. They stay in your phone's album.</small>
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
            <small>Record what the GP gives you. Leave blanks for anything not tested.</small>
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
                placeholder="GP advice, supplement dose"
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

export function Progress(): ReactNode {
  const view = ui.progressView;
  return (
    <>
      <ProgressHero />
      <RadioGrid items={SHOW} value={view} onPick={showProgress} label="Show" />
      {view === 'week' ? <Week /> : <Stats />}
    </>
  );
}
