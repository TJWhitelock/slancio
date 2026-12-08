// A made-up profile for the tests. It is the starter plan with names nobody would type, so the tests can tell
// whose plan is on screen. It holds no real person's data.
import { defaultCfg } from '../src/shared/model/defaults.ts';

export const MARK = {
  workout: 'Fixturelift Alpha',
  className: 'Fixtureclass Barre',
  block: 'Fixtureblock Reading',
} as const;

export function fixtureProfile(): string {
  const cfg = defaultCfg();
  const lowerA = cfg.workouts.lowerA;
  if (!lowerA) throw new Error('starter plan has no lowerA');
  lowerA.name = MARK.workout;
  cfg.settings.className = MARK.className;
  // Like the plans made before body measurements became a choice: they keep them on.
  cfg.settings.track.body = true;
  for (const [d, blocks] of Object.entries(cfg.schedule))
    blocks.splice(1, 0, { id: `fx${d}`, s: '12:00', e: '12:30', label: MARK.block, kind: 'routine' });
  return JSON.stringify({
    app: 'plan-tracker',
    kind: 'setup',
    v: 1,
    exported: '2026-11-21',
    docs: { cfg: { t: 1, data: cfg } },
  });
}
