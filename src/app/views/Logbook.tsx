// The Logbook (Phase J), the You tab's second view since the owner's navigation (11 Dec; it was a page of You): good
// weeks (a total that never drops, and "in a row" only from 2, gone quietly when a run ends), the Advent calendar in
// its season, the last fortnight's momentum, the study shelf, and every stamp, the Advent calendar's included, newest
// first. Nothing here can show a broken streak.
import { type ReactNode, useEffect, useState } from 'react';
import { RowBtn } from '../components/ui.tsx';
import { getVersion } from '../lib/events.ts';
import { type GoodWeeks, goodWeeks, momentum, type Shelf, shelf, type StampKind, stamps } from '../lib/logbook.ts';
import { appSource } from '../lib/logsource.ts';
import { adventStamps, bankWeeks, savedWeeks, seasonalOn } from '../lib/rewards.ts';
import { adventDoors, seasonOn } from '../lib/seasons.ts';
import { openedDoors } from '../lib/rewards.ts';
import { doorToday } from './Advent.tsx';
import { go } from '../lib/ui.ts';
import { fmtS, hm, today } from '../../shared/model/dates.ts';

/** The good weeks now. Worked out once per change to the app (it walks every week since the plan began). */
let cached: { key: string; gw: GoodWeeks } | null = null;
export function goodWeeksNow(): GoodWeeks {
  const t = today(),
    key = `${getVersion()}|${t}`;
  if (cached?.key !== key) cached = { key, gw: goodWeeks(appSource(t), savedWeeks() ?? []) };
  return cached.gw;
}
/** Banks the good weeks shown, so the total never drops (rewards.ts saves only when the list grows). */
export function useBank(gw: GoodWeeks): void {
  const list = gw.weeks.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list's text stands for the list
  useEffect(() => bankWeeks(gw.weeks), [list]);
}

export const weeksText = (n: number): string => `${n} good ${n === 1 ? 'week' : 'weeks'}`;
const STAMP_EMOJI: Record<StampKind, string> = {
  workout: '🏋️',
  best: '⭐',
  study: '📚',
  protein: '🥗',
  week: '✅',
  milestone: '🏅',
};
/** Stamps shown before "Show all". */
const FIRST_STAMPS = 20;

/** A 14-day line, drawn small: no axes or numbers, as momentum is a feeling, not a score. */
function MomentumLine({ pts }: { pts: number[] }): ReactNode {
  const W = 280,
    H = 48,
    xy = pts.map(
      (v, i) => `${((i / Math.max(1, pts.length - 1)) * (W - 8) + 4).toFixed(1)},${(H - 4 - v * (H - 8)).toFixed(1)}`,
    );
  return (
    <svg className="momentum" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" preserveAspectRatio="none">
      <polyline points={xy.join(' ')} />
    </svg>
  );
}
/** Rising, steady or easing, from the line's last week against the week before. */
function trend(pts: number[]): string {
  const a = pts[6] ?? 0,
    b = pts[pts.length - 1] ?? 0;
  return b - a > 0.03 ? 'Rising' : a - b > 0.03 ? 'Easing' : 'Steady';
}

function ShelfPart({ sh }: { sh: Shelf }): ReactNode {
  const whole = sh.books.reduce((n, b) => n + (b.fill >= 1 ? 1 : 0), 0);
  return (
    <section className="tsec" aria-labelledby="lb-shelf">
      <div className="secth">
        <h2 id="lb-shelf">Study shelf</h2>
        <span className="cnt num">{hm(sh.minutes)}</span>
      </div>
      <div className="surf">
        <div className="shelf" aria-hidden="true">
          {sh.books.map((b, i) => (
            <span
              key={`${b.sub}-${i}`}
              className={`book${b.fill < 1 ? ' part' : ''}`}
              style={{ height: `${30 + 70 * b.fill}%` }}
            />
          ))}
        </div>
        <p className="m0">
          {whole
            ? `${whole} ${whole === 1 ? 'book' : 'books'} of study (10 hours each)`
            : 'Your first book fills at 10 hours'}
        </p>
        {sh.exam && sh.exam.daysLeft !== null ? (
          <small>
            {sh.exam.name || 'Exam'} in {sh.exam.daysLeft} {sh.exam.daysLeft === 1 ? 'day' : 'days'}
          </small>
        ) : null}
      </div>
    </section>
  );
}

/** The Advent row's line, as You's Rewards had it: today's door when it is still shut, then any left to open. */
function adventMeta(now: Date): string {
  const opened = openedDoors(now) ?? [],
    ready = seasonOn(now) === 'advent' && !opened.includes(doorToday(now)) ? doorToday(now) : 0,
    left = (adventDoors(now, opened) ?? []).filter((d) => d.state === 'open').length;
  return ready ? `Door ${ready} is ready to open` : left ? `${left} still to open` : 'Every door opened';
}

/** The Logbook, as You's second view (a tab panel: the You tab's top bar is its heading). */
export function LogbookView(): ReactNode {
  const gw = goodWeeksNow();
  useBank(gw);
  const [all, setAll] = useState(false);
  const t = today(),
    src = appSource(t),
    mo = momentum(src).line.map((p) => p.v),
    sh = shelf(src);
  // Every stamp, the Advent calendar's too, newest first.
  const list = [
    ...stamps(src, gw.weeks).map((s) => ({ id: s.id, d: s.d, label: s.label, emoji: STAMP_EMOJI[s.kind] })),
    ...adventStamps().map((s) => ({ ...s, label: `${s.label} stamp` })),
  ].sort((a, b) => b.d.localeCompare(a.d));
  const shown = all ? list : list.slice(0, FIRST_STAMPS);
  const advent = seasonalOn() && adventDoors(new Date(), []) !== null;
  return (
    <>
      <section className="card hero lbhero" aria-labelledby="lb-weeks">
        <p className="over hl">Good weeks</p>
        <h2 id="lb-weeks" className="daytitle num">
          {gw.total ? weeksText(gw.total) : 'Your first good week is on its way'}
        </h2>
        {gw.inRow ? <p className="hsub num">{gw.inRow} in a row</p> : null}
        <p className="hsub">A good week is 4 days on plan (or every planned day). Days off never count against you.</p>
      </section>
      {advent ? (
        <div className="group">
          <RowBtn
            title="Advent calendar"
            lead={
              <span className="emo" aria-hidden="true">
                🎄
              </span>
            }
            meta={adventMeta(new Date())}
            chevron
            opener="page-advent"
            onClick={() => go('more', 'advent')}
          />
        </div>
      ) : null}
      <section className="tsec" aria-labelledby="lb-mo">
        <div className="secth">
          <h2 id="lb-mo">Last 14 days</h2>
          <span className="cnt">{trend(mo)}</span>
        </div>
        <div className="surf">
          <MomentumLine pts={mo} />
          <small>Days on plan lift the line. A missed day only dips it a little.</small>
        </div>
      </section>
      {sh ? <ShelfPart sh={sh} /> : null}
      <section className="tsec" aria-labelledby="lb-st">
        <div className="secth">
          <h2 id="lb-st">Stamps</h2>
          {list.length ? <span className="cnt num">{list.length}</span> : null}
        </div>
        {list.length ? (
          <ul className="rows group stamps">
            {shown.map((s) => (
              <li className="row" key={s.id}>
                <span className="lead emo" aria-hidden="true">
                  {s.emoji}
                </span>
                <span className="lbl">
                  <span className="what">{s.label}</span>
                </span>
                <span className="val num">{fmtS(s.d)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="surf">
            <small>Stamps arrive as you go: a workout, a new best, a study session, a good week.</small>
          </div>
        )}
        {list.length > FIRST_STAMPS && !all ? (
          <button type="button" className="btn tonal" onClick={() => setAll(true)}>
            Show all {list.length}
          </button>
        ) : null}
      </section>
    </>
  );
}
