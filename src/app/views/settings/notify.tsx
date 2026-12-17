// Settings: reminder notifications on this phone: before a workout (from the plan, 16 Dec), in the morning, the
// evening (only on days with something left) and at meals chosen.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { TimeField } from '../../components/pickers.tsx';
import {
  anyOn,
  EVENING,
  type FriendSwitch,
  friendsOf,
  LEADS,
  loadReminders,
  MEAL_AT,
  type MealSlot,
  MORNING,
  NONE,
  type Reminders,
  type ReminderState,
  type SaveResult,
  saveReminders,
  testReminder,
  watchReminders,
} from '../../lib/notify.ts';
import { openSheet, toast } from '../../lib/ui.ts';
import { lsGet, lsPut, REMIND_MANY } from '../../lib/storage.ts';
import { today } from '../../../shared/model/dates.ts';
import { trackingOn } from '../../lib/dated.ts';
import { busiest, eveningStart, hhmm, insideQuiet, planSchedule, quietNight } from '../../lib/remind.ts';
import { words } from '../../lib/words.ts';
import { RadioGrid } from '../../components/ui.tsx';

import { NavBar } from '../../components/NavBar.tsx';

const WHY: Record<Exclude<ReminderState['k'], 'ready' | 'loading'>, string> = {
  unsupported: 'This browser can’t show reminders. Try Slancio in Chrome, Edge, Firefox or Safari.',
  nosw: 'Couldn’t start reminders on this phone. Reload Slancio and try again.',
  install: 'On iPhone and iPad, reminders work once Slancio is on your Home Screen.',
  'off-site': 'Reminders are not set up on this Slancio yet. The person who runs it can switch them on.',
  blocked:
    'Notifications are switched off for Slancio on this phone. Allow them in your phone’s or browser’s settings for this site, then come back to this page.',
  error: 'Couldn’t reach Slancio to check your reminders. Check your signal and try again.',
};

const ROWS: { k: 'morning' | 'evening'; t: string; d: string; at: string; when?: string }[] = [
  { k: 'morning', t: 'Morning', d: 'Your plan for today is ready', at: MORNING },
  { k: 'evening', t: 'Evening', d: 'A minute to tick off today?', at: EVENING, when: 'Only if something is left' },
];
/** Meal reminders: the notification says only which meal it is. */
const MEALS: { k: MealSlot; t: string; d: string }[] = [
  { k: 'breakfast', t: 'Breakfast', d: 'Time for breakfast.' },
  { k: 'lunch', t: 'Lunch', d: 'Time for lunch.' },
  { k: 'snack', t: 'Snack', d: 'Time for a snack.' },
  { k: 'dinner', t: 'Dinner', d: 'Time for dinner.' },
];
/** The meals with `slot` set to `at`, or taken out (null). */
const withMeal = (r: Reminders, slot: MealSlot, at: string | null): Reminders => {
  const meals = { ...r.meals };
  if (at) meals[slot] = at;
  else delete meals[slot];
  return { ...r, meals };
};
/** Friends notifications (stage 4, approved 13 Dec): off until switched on; the lock screen never names anyone. */
const FRIENDS: { k: FriendSwitch; t: string; d: string }[] = [
  { k: 'r', t: 'Follow requests', d: 'New follow request' },
  { k: 'k', t: 'Kudos on your posts', d: 'New kudos' },
  { k: 'c', t: 'Comments on your posts', d: 'New comment' },
];
/** The switches with `k` on or off, in their order. */
const withFriend = (r: Reminders, k: FriendSwitch, on: boolean): Reminders => ({
  ...r,
  friends: friendsOf(on ? r.friends + k : r.friends.replace(k, '')),
});

/** How long the check may take before the page says it couldn't (combined review, 14 Dec: never stuck on checking). */
const CHECK_MS = 10_000;
const checked = (): Promise<ReminderState> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    loadReminders(),
    new Promise<ReminderState>((ok) => {
      timer = setTimeout(() => ok({ k: 'error' }), CHECK_MS);
    }),
  ]).finally(() => clearTimeout(timer));
};

/** Tonight's quiet hours, said only when something keeps them (phase 3.4): Friends notifications and the evening
 *  check-in. From the Planner (an hour before bed until waking) or 22:00 to 07:00. */
function quietLine(r: Reminders): string {
  const what = [r.friends ? 'Friends notifications' : '', r.evening ? 'evening check-in' : ''].filter(Boolean);
  if (!what.length) return '';
  const q = quietNight(today()),
    when = `${hhmm(q.from)} to ${hhmm(q.until)}`;
  return q.planner
    ? `Quiet tonight from ${when}, an hour before bed until you wake: no ${what.join(' or ')}.`
    : `Quiet from ${when}: no ${what.join(' or ')}.`;
}
/** Under a chosen time inside tonight's quiet hours: whether it still comes (phase 3.4). Only while something keeps
 *  quiet hours (Friends or the evening check-in), as the line at the top. */
function QuietNote(p: { at: string; keeps: boolean; r: Reminders }): ReactNode {
  const q = quietNight(today());
  if (!quietLine(p.r) || !insideQuiet(p.at, q)) return null;
  const when = `${hhmm(q.from)} to ${hhmm(q.until)}`;
  return (
    <p className="muted ntfquiet">
      {p.keeps
        ? `Inside tonight’s quiet hours (${when}), so it won’t come.`
        : `Inside tonight’s quiet hours (${when}). It still comes.`}
    </p>
  );
}

/**
 * Phase 2 (16 Dec): "Pause all" first, as easy to reach as switching on (one tap, this phone only, Friends included),
 * then how many could come on a busy day and when Friends notifications keep quiet. Facts, no advice.
 */
function PauseAndCount(p: {
  r: Reminders;
  busy: boolean;
  onPause: (paused: boolean) => void;
  onDiscreet: (discreet: boolean) => void;
}): ReactNode {
  const [kept, setKept] = useState(() => Number(lsGet(REMIND_MANY) ?? '0') || 0);
  const n = busiest(p.r, planSchedule()),
    // Above 5, the note says the count (phase 3.6), so the line doesn't say it twice.
    many = !p.r.paused && n > MANY && n > kept,
    facts = p.r.paused
      ? 'Paused: no reminders or Friends notifications come to this phone.'
      : [n > 0 && !many ? `Up to ${words(n)} reminder${n === 1 ? '' : 's'} on a busy day.` : '', quietLine(p.r)]
          .filter(Boolean)
          .join(' ');
  return (
    <>
      <ul className="rows" aria-label="Pause">
        <li className="row ntf">
          <button
            type="button"
            className="rowbtn"
            role="switch"
            aria-checked={p.r.paused}
            aria-labelledby="ntf-pause"
            aria-describedby="ntf-pause-d"
            aria-busy={p.busy}
            onClick={() => p.onPause(!p.r.paused)}
          >
            <span className="lbl">
              <b id="ntf-pause">Pause all on this phone</b>
              <small id="ntf-pause-d">
                {p.r.paused ? 'Nothing is sent until you turn this off' : 'Your settings below stay as they are'}
              </small>
            </span>
            <span className={`switch${p.r.paused ? ' on' : ''}`} aria-hidden="true" />
          </button>
        </li>
        <li className="row ntf">
          {/* Phase 4.2: the lock screen isn't private. */}
          <button
            type="button"
            className="rowbtn"
            role="switch"
            aria-checked={p.r.discreet}
            aria-labelledby="ntf-discreet"
            aria-describedby="ntf-discreet-d"
            aria-busy={p.busy}
            onClick={() => p.onDiscreet(!p.r.discreet)}
          >
            <span className="lbl">
              <b id="ntf-discreet">Discreet on the lock screen</b>
              <small id="ntf-discreet-d">“Slancio · Reminder at 18:00”</small>
            </span>
            <span className={`switch${p.r.discreet ? ' on' : ''}`} aria-hidden="true" />
          </button>
        </li>
      </ul>
      {facts ? <p className="muted ntffacts">{facts}</p> : null}
      {many ? (
        <ManyNote
          n={n}
          onKeep={() => {
            lsPut(REMIND_MANY, String(n));
            setKept(n);
          }}
        />
      ) : null}
    </>
  );
}

/** Above this many on a busy day, the page says so once (phase 3.6): no cap, nothing turned off for them. */
export const MANY = 5;
/** Phase 3.6: a note above 5 a day, with Keep all (not said again until the count goes higher) or Choose (to the
 *  switches). No study sets a safe number, so nothing is capped: a reminder the person set is never dropped. */
function ManyNote(p: { n: number; onKeep: () => void }): ReactNode {
  return (
    <section className="ntfmany" aria-labelledby="ntf-many">
      <p id="ntf-many">
        That makes up to {words(p.n)} reminders on a busy day. The more there are, the easier they are to tune out. Keep
        them all, or choose?
      </p>
      <div className="acts">
        <button type="button" className="btn tonal" onClick={p.onKeep}>
          Keep all
        </button>
        <button
          type="button"
          className="btn tonal"
          onClick={() => {
            const h = document.getElementById('ntf-plan');
            h?.scrollIntoView({ block: 'start' });
            h?.focus();
          }}
        >
          Choose
        </button>
      </div>
    </section>
  );
}

export function Notify(): ReactNode {
  const [st, setSt] = useState<ReminderState>({ k: 'loading' }),
    [busy, setBusy] = useState(false),
    // Only the latest check or save may set the page (polish review M2): an older check finishing late (or its time
    // limit) never overwrites a newer state.
    seq = useRef(0);
  const check = (live: () => boolean = () => true): void => {
    const n = ++seq.current;
    void checked().then((s) => {
      if (live() && n === seq.current) setSt(s);
    });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: check only reads refs and setSt; it runs once, on opening
  useEffect(() => {
    let live = true;
    const load = (): void => check(() => live);
    load();
    // Opened straight after a reload, the app may send the reminders again a moment later: read them afresh then.
    const stop = watchReminders(load);
    return () => {
      live = false;
      stop();
    };
  }, []);
  // Saves go one at a time, newest wins: the screen shows a change at once, and picking the hour and then the minutes
  // quickly can't send an older time after a newer one.
  const last = useRef<Extract<ReminderState, { k: 'ready' }> | null>(null),
    want = useRef<Reminders | null>(null),
    running = useRef(false);
  const save = async (next: Reminders) => {
    // Whether this phone was paused before this change, to say what Pause all just did.
    const wasPaused = st.k === 'ready' && st.paused;
    seq.current++;
    if (st.k === 'ready' && !running.current) last.current = st;
    want.current = next;
    setSt({ k: 'ready', ...next });
    if (running.current) return;
    running.current = true;
    setBusy(true);
    let r: SaveResult = { k: 'not-saved' },
      sent: Reminders | null = null;
    while (want.current && want.current !== sent) {
      sent = want.current;
      r = await saveReminders(sent);
      if (r.k !== 'ready') break;
      last.current = r; // what the server now holds, to go back to if a later save fails
    }
    running.current = false;
    setBusy(false);
    want.current = null;
    if (r.k === 'dismissed' || r.k === 'not-saved') {
      // Nothing changed: put the switches back as they were.
      if (last.current) setSt(last.current);
      toast(
        r.k === 'dismissed'
          ? 'Notifications weren’t allowed, so reminders are still off. Switch one on to be asked again.'
          : 'Couldn’t save your reminders. Check your signal and try again.',
      );
      return;
    }
    setSt(r);
    if (r.k === 'ready') {
      last.current = r;
      toast(
        !anyOn(r)
          ? 'Reminders are off on this phone.'
          : r.paused !== wasPaused
            ? r.paused
              ? 'Paused on this phone.'
              : 'Reminders are back on.'
            : r.paused
              ? 'Saved. Still paused on this phone.'
              : 'Reminders saved.',
      );
    }
  };
  // While checking, the reminders show at once, greyed and inert, so the page shows what it holds (combined review).
  const checking = st.k === 'loading',
    ready = st.k === 'ready' ? st : checking ? { k: 'ready' as const, ...NONE } : null;
  return (
    <>
      <NavBar title="Reminders" />
      <section className="card" aria-busy={checking}>
        {/* Said outside the greyed rows, so a screen reader hears it (polish review M1). */}
        {checking ? (
          <p className="muted" role="status">
            Checking this phone…
          </p>
        ) : null}
        {ready ? (
          <div className={checking ? 'checking' : undefined} inert={checking}>
            {anyOn(ready) ? (
              <PauseAndCount
                r={ready}
                busy={busy}
                onPause={(p) => void save({ ...ready, paused: p })}
                onDiscreet={(d) => void save({ ...ready, discreet: d })}
              />
            ) : null}
            <h2 className="over" id="ntf-plan" tabIndex={-1}>
              Your plan
            </h2>
            <ul className="rows" aria-labelledby="ntf-plan">
              <li className="row ntf">
                <button
                  type="button"
                  className="rowbtn"
                  role="switch"
                  aria-checked={!!ready.work}
                  aria-labelledby="ntf-work"
                  aria-describedby="ntf-work-d"
                  aria-busy={busy}
                  onClick={() => void save({ ...ready, work: ready.work ? null : 15 })}
                >
                  <span className="lbl">
                    <b id="ntf-work">Before a workout</b>
                    <small id="ntf-work-d">“Workout at 18:00”</small>
                  </span>
                  <span className={`switch${ready.work ? ' on' : ''}`} aria-hidden="true" />
                </button>
                {ready.work ? (
                  <RadioGrid
                    label="How long before"
                    className="seg tap"
                    items={LEADS.map((v) => ({ v, l: `${v} min` }))}
                    value={ready.work}
                    onPick={(v) => void save({ ...ready, work: v })}
                  />
                ) : null}
              </li>
              {trackingOn(today()).study || ready.study !== null ? (
                // Phase 3.2: at a study block's start; 10 minutes before as well, only if asked.
                <li className="row ntf">
                  <button
                    type="button"
                    className="rowbtn"
                    role="switch"
                    aria-checked={ready.study !== null}
                    aria-labelledby="ntf-study"
                    aria-describedby="ntf-study-d"
                    aria-busy={busy}
                    onClick={() => void save({ ...ready, study: ready.study === null ? 0 : null })}
                  >
                    <span className="lbl">
                      <b id="ntf-study">Before study</b>
                      <small id="ntf-study-d">“Study at 19:00” · At the start of up to 3 blocks a day</small>
                    </span>
                    <span className={`switch${ready.study !== null ? ' on' : ''}`} aria-hidden="true" />
                  </button>
                  {ready.study !== null ? (
                    <button
                      type="button"
                      className="rowbtn ntfsub"
                      role="switch"
                      aria-checked={ready.study === 10}
                      aria-labelledby="ntf-study10"
                      aria-busy={busy}
                      onClick={() => void save({ ...ready, study: ready.study === 10 ? 0 : 10 })}
                    >
                      <span className="lbl">
                        <b id="ntf-study10">Also 10 minutes before</b>
                      </span>
                      <span className={`switch${ready.study === 10 ? ' on' : ''}`} aria-hidden="true" />
                    </button>
                  ) : null}
                </li>
              ) : null}
            </ul>
            <h2 className="over" id="ntf-day">
              Your day
            </h2>
            <ul className="rows" aria-labelledby="ntf-day">
              {ROWS.map((r) => {
                const at = ready[r.k];
                return (
                  <li className="row ntf" key={r.k}>
                    <button
                      type="button"
                      className="rowbtn"
                      role="switch"
                      aria-checked={!!at}
                      aria-labelledby={`ntf-${r.k}`}
                      aria-describedby={`ntf-${r.k}-d`}
                      aria-busy={busy}
                      onClick={() =>
                        void save({
                          ...ready,
                          [r.k]: at ? null : r.k === 'evening' ? eveningStart(today(), r.at) : r.at,
                        })
                      }
                    >
                      <span className="lbl">
                        <b id={`ntf-${r.k}`}>{r.t} reminder</b>
                        <small id={`ntf-${r.k}-d`}>
                          “{r.d}”{r.when ? ` ${r.when}.` : ''}
                        </small>
                      </span>
                      <span className={`switch${at ? ' on' : ''}`} aria-hidden="true" />
                    </button>
                    {at ? (
                      <TimeField
                        lazy
                        label={`${r.t} reminder time`}
                        value={at}
                        onChange={(v) => void save({ ...ready, [r.k]: v })}
                      />
                    ) : null}
                    {at ? <QuietNote at={at} keeps={r.k === 'evening'} r={ready} /> : null}
                    {r.k === 'morning' && at && (trackingOn(today()).weight || ready.weigh) ? (
                      // Phase 3.3: one ping, not two. Off unless asked: nothing about weight on the lock screen.
                      <button
                        type="button"
                        className="rowbtn ntfsub"
                        role="switch"
                        aria-checked={ready.weigh}
                        aria-labelledby="ntf-weigh"
                        aria-describedby="ntf-weigh-d"
                        aria-busy={busy}
                        onClick={() => void save({ ...ready, weigh: !ready.weigh })}
                      >
                        <span className="lbl">
                          <b id="ntf-weigh">Say when it’s weigh-in day</b>
                          <small id="ntf-weigh-d">“Good morning. Weigh-in today.”</small>
                        </span>
                        <span className={`switch${ready.weigh ? ' on' : ''}`} aria-hidden="true" />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <h2 className="over" id="ntf-meals">
              Meal reminders
            </h2>
            <ul className="rows" aria-labelledby="ntf-meals">
              {MEALS.map((r) => {
                const at = ready.meals[r.k];
                return (
                  <li className="row ntf" key={r.k}>
                    <button
                      type="button"
                      className="rowbtn"
                      role="switch"
                      aria-checked={!!at}
                      aria-labelledby={`ntf-${r.k}`}
                      aria-describedby={`ntf-${r.k}-d`}
                      aria-busy={busy}
                      onClick={() => void save(withMeal(ready, r.k, at ? null : MEAL_AT[r.k]))}
                    >
                      <span className="lbl">
                        <b id={`ntf-${r.k}`}>{r.t} reminder</b>
                        <small id={`ntf-${r.k}-d`}>“{r.d}”</small>
                      </span>
                      <span className={`switch${at ? ' on' : ''}`} aria-hidden="true" />
                    </button>
                    {at ? (
                      <TimeField
                        lazy
                        label={`${r.t} reminder time`}
                        value={at}
                        onChange={(v) => void save(withMeal(ready, r.k, v))}
                      />
                    ) : null}
                    {at ? <QuietNote at={at} keeps={false} r={ready} /> : null}
                  </li>
                );
              })}
            </ul>
            <h2 className="over" id="ntf-friends">
              Friends
            </h2>
            <ul className="rows" aria-labelledby="ntf-friends">
              {FRIENDS.map((r) => {
                const on = ready.friends.includes(r.k);
                return (
                  <li className="row ntf" key={r.k}>
                    <button
                      type="button"
                      className="rowbtn"
                      role="switch"
                      aria-checked={on}
                      aria-labelledby={`ntf-f${r.k}`}
                      aria-describedby={`ntf-f${r.k}-d`}
                      aria-busy={busy}
                      onClick={() => void save(withFriend(ready, r.k, !on))}
                    >
                      <span className="lbl">
                        <b id={`ntf-f${r.k}`}>{r.t}</b>
                        <small id={`ntf-f${r.k}-d`}>“{r.d}”</small>
                      </span>
                      <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
            {anyOn(ready) ? <p className="muted ntffoot">Reminders can arrive late, or not at all.</p> : null}
            {anyOn(ready) ? (
              <button
                type="button"
                className="btn tonal"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const ok = await testReminder();
                  setBusy(false);
                  toast(ok ? 'Test sent. It should arrive in a moment.' : 'Couldn’t send a test. Try again.');
                }}
              >
                Send a test
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <p role="status">{WHY[st.k as keyof typeof WHY]}</p>
            {st.k === 'install' ? (
              <button
                type="button"
                className="btn"
                aria-haspopup="dialog"
                onClick={() => openSheet({ k: 'iphoneSteps' })}
              >
                Show me how
              </button>
            ) : null}
            {st.k === 'error' ? (
              <button
                type="button"
                className="btn tonal"
                onClick={() => {
                  setSt({ k: 'loading' });
                  check();
                }}
              >
                Try again
              </button>
            ) : null}
          </>
        )}
      </section>
    </>
  );
}
