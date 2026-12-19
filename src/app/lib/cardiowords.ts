// Your own cardio week in words (running batch 1, owner 18 Dec): a session's name and second line, and the week in
// one line per activity.
import { type Activity, type CardioPlan, type CardioSession, sessionName } from '../../shared/model/cardio.ts';
import { dayFull, hm } from '../../shared/model/dates.ts';
import { fmtDist } from './units.ts';

/** Your own week's names (running batch 1): "Run 10 km", "Ride 1 h 30 min", "Swim 1500 m", "Spin class". */
export function ownTitle(s: Pick<CardioSession, 'act' | 'type' | 'cls' | 'km' | 'mins' | 'rw'>): string {
  if (s.act === 'class') return sessionName(s);
  if (s.rw) return 'Run/walk';
  const noun = { run: 'Run', cycle: 'Ride', swim: 'Swim', row: 'Row' }[s.act],
    amount = s.km
      ? s.act === 'swim' || s.act === 'row'
        ? `${Math.round(s.km * 1000)} m`
        : fmtDist(s.km)
      : s.mins
        ? hm(s.mins)
        : '';
  return amount ? `${noun} ${amount}` : noun;
}
/** A session in your own week, its second line: "Saturday · keep the same", "Any day · build", with how it's done. */
export function ownMeta(s: Pick<CardioSession, 'day' | 'any' | 'keep' | 'type' | 'act' | 'rw'>): string {
  if (s.rw) return [s.any ? 'Any day' : dayFull(s.day), 'your stage'].join(' · ');
  return [
    s.any ? 'Any day' : dayFull(s.day),
    s.act !== 'class' && s.type === 'tempo' ? 'hard effort' : s.act !== 'class' && s.type === 'long' ? 'long' : '',
    s.keep ? 'keep the same' : 'build',
  ]
    .filter(Boolean)
    .join(' · ');
}
/**
 * Your own week in one line (running batch 1, item 5): each activity once, its sessions added up only within that
 * activity and only when they're measured alike ("Run 10 km · Ride 1 h 30 min · 2 of 3 done"). Kilometres are never
 * added across activities.
 */
export function activityLine(p: CardioPlan, done?: { n: number; of: number }): string {
  const by = new Map<Activity, CardioSession[]>();
  for (const s of p.fixed) by.set(s.act, [...(by.get(s.act) ?? []), s]);
  const parts = [...by.entries()].map(([act, list]) => {
    if (act === 'class') return list.length === 1 ? ownTitle(list[0] as CardioSession) : `${list.length} classes`;
    const km = list.every((x) => x.km) ? list.reduce((t, x) => t + (x.km ?? 0), 0) : null,
      mins = km == null && list.every((x) => x.mins && !x.km) ? list.reduce((t, x) => t + (x.mins ?? 0), 0) : null,
      one = ownTitle({ act, type: 'easy', ...(km != null ? { km } : mins != null ? { mins } : {}) });
    return km != null || mins != null || list.length === 1 ? one : `${one} ×${list.length}`;
  });
  return [...parts, done?.of ? `${done.n} of ${done.of} done` : ''].filter(Boolean).join(' · ');
}

/**
 * Running batch 2 #19 and batch 3 #23: the lines on an easy or long session's screen. The effort (talk test), "Start
 * slower for the first 5 minutes", and "Keep walking for a few minutes" after a long run. None for hard sessions (they
 * carry their own steps), classes, or run/walk (its words say it all).
 */
export function easyLines(s: Pick<CardioSession, 'act' | 'type' | 'rw'>): string[] {
  if (s.act === 'class' || s.rw || !['easy', 'long', 'recovery'].includes(s.type ?? 'easy')) return [];
  return [
    'You can chat in full sentences.',
    'Start slower for the first 5 minutes.',
    ...(s.type === 'long' && (s.act === 'run' || s.act === 'cycle')
      ? [s.act === 'run' ? 'Keep walking for a few minutes after.' : 'Spin easily for a few minutes after.']
      : []),
  ];
}
