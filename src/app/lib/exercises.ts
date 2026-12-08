// Every exercise the person has a name for: those in their workouts now, and those a programme replaced (kept so
// their history in Progress still has a name and the right unit).
import { cfg } from './docs.ts';

export function knownExercises(): Map<string, { n: string; u?: 'sec' }> {
  const c = cfg(),
    out = new Map<string, { n: string; u?: 'sec' }>();
  for (const [id, x] of Object.entries(c.retired)) out.set(id, x);
  for (const w of Object.values(c.workouts))
    for (const e of w.items) out.set(e.id, e.u === 'sec' ? { n: e.n, u: 'sec' } : { n: e.n });
  return out;
}
