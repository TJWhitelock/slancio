// Settings › Notifications (renamed from Reminders, owner, 17 Dec; "Notification settings" until batch D): one main switch, then one section per tab
// (Today, Feed, Exercise, Nutrition, Study) styled as Settings, each on one line saying what it is, with its time. "Anything
// left to tick" comes only on days with something left; study follows the plan, at the start of up to 3 blocks a day.
// Nothing is pre-filled (Tom, 28 Dec): switching one on opens its time wheels, or its choices, with nothing chosen, and it
// turns on only once one is; what the plan knows (bedtime, waking) is offered there as a labelled choice.
import { cfg } from '../../lib/docs.ts';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { BlankTimeWheels, ChoiceField, TimeField, usePageSheet } from '../../components/pickers.tsx';
import { RadioGrid } from '../../components/ui.tsx';
import { validTime } from '../../lib/pickers.ts';
import { answerAsk, askDue, noteReminders, withoutReminder } from '../../lib/remindask.ts';
import {
  arrives,
  busiestDay,
  type FriendSwitch,
  friendsOf,
  type Lead,
  LEADS,
  loadReminders,
  MEAL_KIND,
  mealRows,
  type MealSlot,
  type Reminders,
  type ReminderState,
  type SaveResult,
  saveReminders,
  savedReminders,
  sendsAny,
  sentNow,
  watchReminders,
} from '../../lib/notify.ts';
import { closeSheet, openSheet, say, toast } from '../../lib/ui.ts';
import { loadSocial, social } from '../../lib/social.ts';
import { addD, today } from '../../../shared/model/dates.ts';
import { trackingOn } from '../../lib/dated.ts';
import { endOfDayOnly, timesMode } from '../../lib/areas.ts';
import { eveningOffer, hhmm, inQuiet, morningOffer, quietNight } from '../../lib/remind.ts';
import { NavBar } from '../../components/NavBar.tsx';
import { Group } from './parts.tsx';

const WHY: Record<Exclude<ReminderState['k'], 'ready' | 'loading'>, string> = {
  unsupported: 'This browser can’t show notifications. Try Slancio in Chrome, Edge, Firefox or Safari.',
  nosw: 'Couldn’t start notifications on this phone. Reload Slancio and try again.',
  install: 'On iPhone and iPad, notifications work once Slancio is on your Home Screen.',
  'off-site': 'Notifications are not set up on this Slancio yet. The person who runs it can switch them on.',
  blocked:
    'Notifications are switched off for Slancio on this phone. Allow them in your phone’s or browser’s settings for this site, then come back to this page.',
  error: 'Couldn’t reach Slancio to check your notifications. Check your signal and try again.',
};

/** Friends notifications (stage 4, approved 13 Dec): off until switched on; the lock screen never names anyone. `n`:
 *  the kind that arrives. */
const FRIENDS: { k: FriendSwitch; t: string; n: string }[] = [
  { k: 'r', t: 'Follow requests', n: 'fr' },
  { k: 'k', t: 'Kudos on your posts', n: 'fp' },
  { k: 'c', t: 'Comments on your posts', n: 'fp' },
];
/** The meals with `slot` set to `at`, or taken out (null). */
const withMeal = (r: Reminders, slot: MealSlot, at: string | null): Reminders => {
  const meals = { ...r.meals };
  if (at) meals[slot] = at;
  else delete meals[slot];
  return { ...r, meals };
};
/** A habit's reminder at `at`, or off (null). */
const withHabit = (r: Reminders, k: string, at: string | null): Reminders => {
  const habits = { ...r.habits };
  if (at) habits[k] = at;
  else delete habits[k];
  return { ...r, habits };
};
/** The switches with `k` on or off, in their order. */
const withFriend = (r: Reminders, k: FriendSwitch, on: boolean): Reminders => ({
  ...r,
  friends: friendsOf(on ? r.friends + k : r.friends.replace(k, '')),
});
const LEAD_ITEMS = LEADS.map((v) => ({ v: String(v) as `${Lead}`, l: `${v} min` }));
/** Study follows the plan's blocks, so its choice is when, not a clock time (owner, 17 Dec). */
const STUDY_ITEMS = [
  { v: '0' as const, l: 'At the start' },
  { v: '10' as const, l: 'Also 10 min before' },
];

/** What a reminder switched on asks for (Tom, 28 Dec: nothing pre-filled): a time, with what the plan knows offered as a
 *  labelled choice, or one of a few choices (a workout's lead, study's timing). `put` saves the one chosen. */
type Ask =
  | { k: 'time'; title: string; offer: { l: string; at: string } | null; put: (at: string) => void }
  | { k: 'choice'; title: string; items: readonly { v: string; l: string }[]; put: (v: string) => void };
/** The sheet a reminder's switch opens. */
const ASK_ID = 'ntf-ask';
/** The wheels with nothing chosen, a line while nothing is, and the plan's time as a choice of its own. */
function TimeAsk(p: {
  label: string;
  value: string;
  offer: { l: string; at: string } | null;
  onChange: (v: string) => void;
}): ReactNode {
  return (
    <>
      <BlankTimeWheels label={p.label} value={p.value} onChange={p.onChange} />
      {validTime(p.value) ? null : <p className="m0 muted ntfask">Nothing chosen. It turns on once a time is set.</p>}
      {p.offer ? (
        <div className="ntfoffer">
          <RadioGrid
            items={[{ v: p.offer.at, l: p.offer.l, sub: p.offer.at }]}
            value={p.value === p.offer.at ? p.offer.at : null}
            onPick={p.onChange}
            label={`${p.label}: from your plan`}
            cols={1}
            className="optlist"
          />
        </div>
      ) : null}
    </>
  );
}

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

/**
 * One reminder (owner, 17 Dec): its name, its time when it is on, and its switch, on one line. The switch's tap area
 * covers the whole row; the time sits above it, so a tap on the time opens the wheels. `name` is read out where the
 * short words on screen need their section ("Lunch" → "Lunch reminder"). `words` (Tom, 28 Dec): the second line, the
 * words that arrive.
 */
function Row(p: {
  id: string;
  label: string;
  name?: string;
  words?: string;
  on: boolean;
  busy: boolean;
  sub?: boolean;
  master?: boolean;
  flip: () => void;
  children?: ReactNode;
}): ReactNode {
  return (
    <div className={`row ntfrow${p.sub ? ' sub' : ''}${p.master ? ' master' : ''}`}>
      <span className="lbl">
        <span className="what" id={p.id}>
          {p.label}
        </span>
        {p.words ? <small id={`${p.id}-w`}>{p.words}</small> : null}
      </span>
      {p.children}
      <button
        type="button"
        className="ntfsw"
        role="switch"
        aria-checked={p.on}
        {...(p.name ? { 'aria-label': p.name } : { 'aria-labelledby': p.id })}
        {...(p.words ? { 'aria-describedby': `${p.id}-w` } : {})}
        aria-busy={p.busy}
        onClick={p.flip}
      >
        <span className={`switch${p.on ? ' on' : ''}`} aria-hidden="true" />
      </button>
    </div>
  );
}

/** One note beside a time set in quiet hours (ranked list 4, 17 Dec): a time you chose still comes; the evening
 *  check-in, the app's own, waits, so it says when to pick it before. */
function QuietNote(p: { still: true } | { before: string; some: boolean }): ReactNode {
  return (
    <div className="row plain ntfnote">
      <small>
        {'still' in p
          ? 'In quiet hours. It still comes.'
          : p.some
            ? `In quiet hours on some nights, so it won’t come then. Pick a time before ${p.before} to have it every night.`
            : `In quiet hours, so it won’t come. Pick a time before ${p.before}.`}
      </small>
    </div>
  );
}
/** The earliest start of a run of nights' quiet hours, as "HH:MM": a night starting after midnight counts as later. */
function earliestStart(nights: readonly { from: string }[], first = nights[0]?.from.slice(0, 10) ?? ''): string {
  let best = '';
  let bestAt = Number.POSITIVE_INFINITY;
  nights.forEach((q, i) => {
    const day = addD(first, i),
      m = Number(q.from.slice(11, 13)) * 60 + Number(q.from.slice(14, 16)) + (q.from.slice(0, 10) > day ? 1440 : 0);
    if (m < bestAt) {
      bestAt = m;
      best = hhmm(q.from);
    }
  });
  return best;
}

export function Notify(): ReactNode {
  const [st, setSt] = useState<ReminderState>({ k: 'loading' }),
    [busy, setBusy] = useState(false),
    // The main switch turned on with nothing chosen yet: the sections show, and nothing is saved until one is chosen.
    [open, setOpen] = useState(false),
    // Only the latest check or save may set the page (polish review M2): an older check finishing late (or its time
    // limit) never overwrites a newer state.
    seq = useRef(0),
    // A reminder being switched on: what its sheet asks for, and what is picked so far ("--:--" style until a time).
    [ask, setAsk] = useState<Ask | null>(null),
    [picked, setPicked] = useState(''),
    opening = useRef(false),
    now = useRef<Reminders | null>(null),
    // The 4- or 10-week check is asked once a visit (review nit, 28 Dec): answered, the next one waits for the next
    // visit, so a run of them never comes one after another under the same buttons.
    [answered, setAnswered] = useState(false);
  const check = (live: () => boolean = () => true): void => {
    const n = ++seq.current;
    void checked().then((s) => {
      if (!live() || n !== seq.current) return;
      // What is on now, for the 4- and 10-week check (an older phone's reminders start their weeks from today).
      if (s.k === 'ready') noteReminders(s, today(), false);
      setSt(s);
    });
  };
  // Whether there is a Friends profile (the Feed switches wait for one: Tom, 28 Dec).
  useEffect(() => {
    if (!social.loaded) void loadSocial();
  }, []);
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
    // Whether this phone was off before this change, to say what the main switch just did.
    const wasOff = st.k === 'ready' && st.paused;
    // Switched on, the sections stay while the last reminder is switched off too (nothing chosen is still "on").
    if (!next.paused) setOpen(true);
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
          ? 'Notifications weren’t allowed, so they’re still off. Switch one on to be asked again.'
          : 'Couldn’t save your notifications. Check your signal and try again.',
      );
      return;
    }
    setSt(r);
    if (r.k === 'ready') {
      noteReminders(r, today(), true);
      last.current = r;
      // The switches show it: read out.
      say(
        r.paused !== wasOff
          ? r.paused
            ? 'Notifications are off on this phone.'
            : 'Notifications are on.'
          : !sendsAny(sentNow(r))
            ? 'Nothing chosen yet.'
            : 'Notifications saved.',
      );
    }
  };
  // The main switch (17 Dec). With something chosen, off keeps the choices and sends nothing (the server's "paused");
  // with nothing chosen yet, on asks the phone for permission at once (from the tap) and shows the sections.
  // Only a snack no longer eaten on counts as nothing chosen: nothing is sent (Q20).
  const flipMain = async (r: Reminders, isOn: boolean): Promise<void> => {
    if (sendsAny(sentNow(r))) return save({ ...r, paused: isOn });
    if (isOn) return setOpen(false);
    if (Notification.permission !== 'granted') {
      const p = await Notification.requestPermission();
      if (p === 'denied') return setSt({ k: 'blocked' });
      if (p !== 'granted') {
        toast('Notifications weren’t allowed, so they’re still off.');
        return;
      }
    }
    // Switched on: the next switch chosen is sent, not kept paused.
    if (r.paused) setSt({ k: 'ready', ...r, paused: false });
    setOpen(true);
  };
  // The sheet opens once its body is registered (a layout effect of this draw), never before.
  useEffect(() => {
    if (ask && opening.current) {
      opening.current = false;
      openSheet({ k: 'pick', id: ASK_ID });
    }
  }, [ask]);
  const askFor = (a: Ask): void => {
    opening.current = true;
    setPicked('');
    setAsk(a);
  };
  usePageSheet(
    ASK_ID,
    !ask
      ? null
      : ask.k === 'time'
        ? {
            title: ask.title,
            body: <TimeAsk label={ask.title} value={picked} offer={ask.offer} onChange={setPicked} />,
            set: () => {
              if (!validTime(picked)) return;
              ask.put(picked);
              closeSheet();
            },
            setOff: !validTime(picked),
          }
        : {
            title: ask.title,
            body: (
              // Arrow keys move the choice and save nothing; a tap, Enter or Space (each a click) picks it, saves and
              // closes (review S3, as ChoiceField does).
              // biome-ignore lint/a11y/useKeyWithClickEvents: Enter and Space on an option fire this click too
              <div
                className="pick choice"
                role="group"
                onClick={(e) => {
                  const b = (e.target as Element).closest('[role="radio"]'),
                    all = [...e.currentTarget.querySelectorAll('[role="radio"]')],
                    it = b ? ask.items[all.indexOf(b)] : undefined;
                  if (!it) return;
                  ask.put(it.v);
                  closeSheet();
                }}
              >
                <RadioGrid
                  items={ask.items}
                  value={ask.items.some((x) => x.v === picked) ? picked : null}
                  onPick={setPicked}
                  label={ask.title}
                  cols={1}
                  className="optlist"
                />
              </div>
            ),
          },
  );
  // While checking, the page shows what this phone last saved, inert, not greyed: no flash of "all off" before the real
  // state (owner, 17 Dec; greyed "all off" from the combined review).
  const checking = st.k === 'loading',
    ready = st.k === 'ready' ? st : checking ? { k: 'ready' as const, ...savedReminders() } : null,
    mainOn = ready ? (sendsAny(sentNow(ready)) ? !ready.paused : open) : false,
    t = today(),
    // Tonight's quiet hours (remind.ts quietNight), for the line under Quiet hours and the notes beside times.
    quiet = quietNight(t),
    // The coming 7 nights, as the server judges each day's evening check-in by that night (push.ts eveningQuiet).
    nights = Array.from({ length: 7 }, (_, i) => quietNight(addD(t, i))),
    quietOn = (v: string): number => nights.filter((q) => inQuiet(v, q)).length,
    earliest = earliestStart(nights),
    track = trackingOn(t),
    // Just the days (Plan by, 26 Dec): no workout or study has a planned time, so nothing is sent before one; the
    // choices are kept for Days and times.
    byTimes = timesMode(),
    // Just the days as the person chose it (owner, 26 Dec): only "Anything left to tick" is sent, so only it is
    // offered; one worked out from an older plan keeps every reminder (re-review 5).
    allOn = !endOfDayOnly(),
    // The most reminders a day of the coming two weeks brings (from the schedule the server is sent).
    most = ready && mainOn ? busiestDay(ready) : 0,
    // A reminder on for 4 or 10 weeks, asked about once each time (only once the page knows where it stands).
    still = st.k === 'ready' && mainOn && !answered ? askDue(sentNow(st), t) : null;
  // Answered: the card goes, and the focus moves to the main switch rather than being lost with it.
  const done = (): void => {
    setAnswered(true);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('[role="switch"][aria-labelledby="ntf-on"]')?.focus(),
    );
  };
  // What a sheet's choice is saved onto: the page as it is when the choice is made, not when the sheet opened.
  now.current = ready;
  const onto =
    (f: (r: Reminders, v: string) => Reminders) =>
    (v: string): void => {
      const r = now.current;
      if (r) void save(f(r, v));
    };
  return (
    <>
      <NavBar title="Notifications" />
      {/* Said outside the inert rows, so a screen reader hears it (polish review M1); nothing shows on screen. */}
      {checking ? (
        <p className="sr" role="status">
          Checking this phone…
        </p>
      ) : null}
      {ready ? (
        <div className="ntfpage" aria-busy={checking} inert={checking}>
          {/* The habits research (Tom, 28 Dec): at 4 weeks and again at 10, one reminder at a time. */}
          {still ? (
            <section className="card ntfcheck" aria-labelledby="ntf-check">
              <p id="ntf-check" className="m0">
                <b>{still.name}</b>: on for {still.weeks} weeks. Still want it?
              </p>
              <div className="ntfcheckbtns">
                <button
                  type="button"
                  className="btn tonal sm"
                  onClick={() => {
                    answerAsk(still.id, still.weeks);
                    done();
                    say(`${still.name}: kept.`);
                  }}
                >
                  Keep
                </button>
                <button
                  type="button"
                  className="btn tonal sm"
                  disabled={busy}
                  onClick={() => {
                    done();
                    void save(withoutReminder(ready, still.id));
                  }}
                >
                  Turn off
                </button>
                <button
                  type="button"
                  className="btn tonal sm"
                  onClick={() => {
                    answerAsk(still.id, still.weeks, true);
                    done();
                    say(`${still.name}: won’t ask again.`);
                  }}
                >
                  Don’t ask again
                </button>
              </div>
            </section>
          ) : null}
          <Group id="ntf-main">
            <Row
              id="ntf-on"
              label="Notifications on this phone"
              master
              on={mainOn}
              busy={busy}
              flip={() => void flipMain(ready, mainOn)}
            />
            {/* The habits research (Tom, 28 Dec): above 5 a day, say how many a busy day brings. */}
            {mainOn && most > 5 ? (
              <div className="row plain ntfnote ntfmost">
                <small>Up to {most} on a busy day.</small>
              </div>
            ) : null}
          </Group>
          {mainOn ? (
            <>
              {/* Ranked list 4 (17 Dec): one quiet period for what the app sends, from an hour before bed (the
                  wind-down) to waking. Not a switch: the app's own prompts never come at night. */}
              <Group id="ntf-quiet" title="Quiet hours">
                <div className="row plain ntfquiet">
                  <span className="lbl">
                    <span className="what num">
                      Tonight {hhmm(quiet.from)} – {hhmm(quiet.until)}
                    </span>
                    <small>
                      {quiet.planner ? 'An hour before bed until you wake, from Your day. ' : ''}
                      Feed notifications and “Anything left to tick” don’t come then.
                      {allOn ? ' Times you set yourself still come.' : ''}
                    </small>
                  </span>
                </div>
              </Group>
              <Group id="ntf-today" title="Today">
                {allOn ? null : (
                  <div className="row plain ntfnote ntflead">
                    <small>With Just the days, Slancio only reminds you at the end of the day.</small>
                  </div>
                )}
                {allOn ? (
                  <Row
                    id="ntf-morning"
                    label="Today’s plan"
                    words={arrives('m')}
                    on={!!ready.morning}
                    busy={busy}
                    flip={() => {
                      if (ready.morning) return void save({ ...ready, morning: null });
                      const at = morningOffer(t);
                      askFor({
                        k: 'time',
                        title: 'Today’s plan',
                        offer: at ? { l: 'When you wake', at } : null,
                        put: onto((r, v) => ({ ...r, morning: v })),
                      });
                    }}
                  >
                    {ready.morning ? (
                      <TimeField
                        lazy
                        chip
                        label="Today’s plan time"
                        value={ready.morning}
                        onChange={(v) => void save({ ...ready, morning: v })}
                      />
                    ) : null}
                  </Row>
                ) : null}
                {allOn && ready.morning && (track.weight || ready.weigh) ? (
                  // Phase 3.3: one ping, not two. Off unless asked: nothing about weight on the lock screen.
                  <Row
                    id="ntf-weigh"
                    label="Say when it’s weigh-in day"
                    words={arrives('mg')}
                    sub
                    on={ready.weigh}
                    busy={busy}
                    flip={() => void save({ ...ready, weigh: !ready.weigh })}
                  />
                ) : null}
                {allOn && ready.morning && quietOn(ready.morning) ? <QuietNote still /> : null}
                <Row
                  id="ntf-evening"
                  label="Anything left to tick"
                  words={arrives('e')}
                  on={!!ready.evening}
                  busy={busy}
                  flip={() => {
                    if (ready.evening) return void save({ ...ready, evening: null });
                    const at = eveningOffer(t);
                    askFor({
                      k: 'time',
                      title: 'Anything left to tick',
                      offer: at ? { l: '90 min before bed', at } : null,
                      put: onto((r, v) => ({ ...r, evening: v })),
                    });
                  }}
                >
                  {ready.evening ? (
                    <TimeField
                      lazy
                      chip
                      label="Anything left to tick time"
                      value={ready.evening}
                      onChange={(v) => void save({ ...ready, evening: v })}
                    />
                  ) : null}
                </Row>
                {ready.evening && quietOn(ready.evening) ? (
                  <QuietNote before={earliest} some={quietOn(ready.evening) < nights.length} />
                ) : null}
              </Group>
              {/* Only with a Friends profile (Tom, 28 Dec): nothing can come before one. A switch still on keeps the group,
                  so it can be switched off. */}
              {social.me || ready.friends ? (
                <Group id="ntf-feed" title="Feed">
                  {FRIENDS.map((f) => {
                    const on = ready.friends.includes(f.k);
                    return (
                      <Row
                        key={f.k}
                        id={`ntf-f${f.k}`}
                        label={f.t}
                        words={arrives(f.n)}
                        on={on}
                        busy={busy}
                        flip={() => void save(withFriend(ready, f.k, !on))}
                      />
                    );
                  })}
                  <div className="row plain ntfnote">
                    <small>At most one notification an hour for kudos and comments.</small>
                  </div>
                </Group>
              ) : null}
              {/* Only with Exercise on (final review N14), as Study and Habits follow their areas. */}
              {byTimes && track.train ? (
                <Group id="ntf-exercise" title="Exercise">
                  <Row
                    id="ntf-work"
                    label="Before each workout"
                    words={arrives('w')}
                    on={!!ready.work}
                    busy={busy}
                    flip={() =>
                      ready.work
                        ? void save({ ...ready, work: null })
                        : askFor({
                            k: 'choice',
                            title: 'How long before',
                            items: LEAD_ITEMS,
                            put: onto((r, v) => ({ ...r, work: Number(v) as Lead })),
                          })
                    }
                  >
                    {ready.work ? (
                      <ChoiceField
                        chip
                        label="How long before"
                        value={String(ready.work) as `${Lead}`}
                        items={LEAD_ITEMS}
                        onChange={(v) => void save({ ...ready, work: Number(v) as Lead })}
                      />
                    ) : null}
                  </Row>
                </Group>
              ) : null}
              {/* No meal rows unless food is logged (batch E; final review S4): no meal reminders with Just show my targets or
                  with Nutrition off. */}
              {allOn && mealRows().length ? (
                <Group id="ntf-nutrition" title="Nutrition">
                  {mealRows().map((m) => {
                    const at = ready.meals[m.k];
                    return [
                      <Row
                        key={m.k}
                        id={`ntf-${m.k}`}
                        label={m.t}
                        name={`${m.t} reminder`}
                        words={arrives(MEAL_KIND[m.k], m.t)}
                        on={!!at}
                        busy={busy}
                        flip={() =>
                          at
                            ? void save(withMeal(ready, m.k, null))
                            : askFor({
                                k: 'time',
                                title: m.t,
                                offer: null,
                                put: onto((r, v) => withMeal(r, m.k, v)),
                              })
                        }
                      >
                        {at ? (
                          <TimeField
                            lazy
                            chip
                            label={`${m.t} reminder time`}
                            value={at}
                            onChange={(v) => void save(withMeal(ready, m.k, v))}
                          />
                        ) : null}
                      </Row>,
                      at && quietOn(at) ? <QuietNote key={`${m.k}-q`} still /> : null,
                    ];
                  })}
                </Group>
              ) : null}
              {/* Habits (owner, 18 Dec): each its own time, off until switched on. It comes at that time on the habit's
                  days, ticked or not (Tom, 28 Dec), and says only "Habits". */}
              {allOn && track.habits && cfg().habits.length ? (
                <Group id="ntf-habits" title="Habits">
                  {cfg().habits.map((h) => {
                    const at = ready.habits[h.k];
                    return [
                      <Row
                        key={h.k}
                        id={`ntf-h-${h.k}`}
                        label={h.label}
                        name={`${h.label}: remind me`}
                        words={arrives('h')}
                        on={!!at}
                        busy={busy}
                        flip={() =>
                          at
                            ? void save(withHabit(ready, h.k, null))
                            : askFor({
                                k: 'time',
                                title: h.label,
                                offer: null,
                                put: onto((r, v) => withHabit(r, h.k, v)),
                              })
                        }
                      >
                        {at ? (
                          <TimeField
                            lazy
                            chip
                            label={`${h.label}, reminder time`}
                            value={at}
                            onChange={(v) => void save(withHabit(ready, h.k, v))}
                          />
                        ) : null}
                      </Row>,
                      at && quietOn(at) ? <QuietNote key={`${h.k}-q`} still /> : null,
                    ];
                  })}
                  <div className="row plain ntfnote">
                    <small>At this time each day, ticked or not.</small>
                  </div>
                </Group>
              ) : null}
              {byTimes && (track.study || ready.study !== null) ? (
                // Phase 3.2: at a study block's start; 10 minutes before as well, only if asked. One row with a chip
                // (owner, 17 Dec): it follows the plan, so there is no clock time to pick.
                <Group id="ntf-study" title="Study">
                  <Row
                    id="ntf-studyon"
                    label="Each study block"
                    words={arrives('y')}
                    on={ready.study !== null}
                    busy={busy}
                    flip={() =>
                      ready.study !== null
                        ? void save({ ...ready, study: null })
                        : askFor({
                            k: 'choice',
                            title: 'When, for each study block',
                            items: STUDY_ITEMS,
                            put: onto((r, v) => ({ ...r, study: v === '10' ? 10 : 0 })),
                          })
                    }
                  >
                    {ready.study !== null ? (
                      <ChoiceField
                        chip
                        label="When, for each study block"
                        value={ready.study === 10 ? '10' : '0'}
                        items={STUDY_ITEMS}
                        onChange={(v) => void save({ ...ready, study: v === '10' ? 10 : 0 })}
                      />
                    ) : null}
                  </Row>
                </Group>
              ) : null}
            </>
          ) : null}
        </div>
      ) : (
        <section className="card">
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
        </section>
      )}
    </>
  );
}
