// "What you have at home" as a sheet (home-kit plan, 20 Dec, section 11; mockup 6): the eight rows with what is kept
// ticked, the heaviest dumbbell with Dumbbells, and, for a ready-made plan at home, what changes before Save. Save keeps
// it (Settings, "Home workout today") and builds a home plan again; Undo as elsewhere.
import { type ReactNode, useId, useState } from 'react';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { kitChanges, kitNow } from '../../lib/exercise.ts';
import { dbFrom } from '../../lib/kit.ts';
import { fail } from '../../lib/ui.ts';
import { type HomeKit, OLD_HOME_KIT } from '../../../shared/model/library.ts';
import { KitList } from '../KitList.tsx';
import { SheetPage } from './frame.tsx';
import { Gone } from './parts.tsx';
import { RowBtn } from '../ui.tsx';
import { readDay } from '../../lib/docs.ts';
import { exFor } from '../../lib/plan.ts';
import { versionsOf } from '../../lib/train.ts';
import { gatesNow } from '../../lib/health.ts';
import { ui } from '../../lib/ui.ts';
import { ladderOf } from '../../../shared/model/library.ts';

/** The kit to start from: what Settings keeps, else the home plan's own (a plan from before: Dumbbells, Bench). */
export function startKit(): HomeKit[] | null {
  const s = cfg().settings;
  if (s.homeKit) return [...s.homeKit];
  return s.progPlace === 'home' ? [...(kitNow() ?? OLD_HOME_KIT)] : null;
}

export function HomeKitSheet(): ReactNode {
  const id = useId(),
    [kit, setKit] = useState<HomeKit[] | null>(startKit),
    [db, setDb] = useState(cfg().settings.homeDbMax ? String(cfg().settings.homeDbMax) : ''),
    changes = kit ? kitChanges(kit) : null;
  return (
    <SheetPage title="What you have at home">
      <span className="sr" id={id}>
        What you have at home
      </span>
      <KitList kit={kit} onChange={setKit} labelledBy={id} db={{ value: db, onChange: setDb }} />
      {changes ? (
        <p className="callout good m0" role="status">
          {changes}
        </p>
      ) : null}
      <button
        type="button"
        className="btn wide"
        onClick={() => {
          if (!kit) {
            fail('Choose what you have at home');
            return;
          }
          A.saveHomeKit(kit, dbFrom(db));
        }}
      >
        Save
      </button>
    </SheetPage>
  );
}

/** What each ladder is called at the top of Change version ("Push-up, easiest first."). */
const LADDER_NAME: Readonly<Record<string, string>> = {
  push: 'Push-up',
  cgpush: 'Close-grip push-up',
  pike: 'Pike push-up',
  squat: 'Squat',
  single: 'One leg',
  bridge: 'Glute bridge',
  hinge: 'Hinge',
  curl: 'Sliding leg curl',
  bar: 'Pull-up bar',
  calf: 'Calf raise',
  bentcalf: 'Bent-knee calf raise',
};
/** Change version (home-kit plan section 6, mockup 7): the ladder the kit allows, easiest first, the one in use marked
 *  "Now"; another one taps in from now on, with Undo. */
export function VersionSheet({ id }: { id: string }): ReactNode {
  const g = readDay(ui.date).gym,
    e = g ? exFor(g.choice, ui.date).find((x) => x.id === id) : undefined,
    kit = (g?.home ? g.homeKit : kitNow()) ?? [],
    vs = versionsOf(id, kit, gatesNow().lift8);
  if (!e || vs.length < 2) return <Gone />;
  return (
    <SheetPage title="Change version" done>
      <p className="m0 muted">{LADDER_NAME[ladderOf(id) ?? ''] ?? e.n}, easiest first.</p>
      <div className="list group" role="group" aria-label="Versions">
        {vs.map((v, i) => (
          <RowBtn
            key={v.id}
            lead={<span className="vnum num">{i + 1}</span>}
            title={v.n}
            {...(v.sub ? { meta: v.sub } : {})}
            value={v.id === id ? <span className="lvchip now">Now</span> : undefined}
            label={`${i + 1}. ${v.n}${v.sub ? `, ${v.sub}` : ''}${v.id === id ? ', now' : ''}`}
            onClick={() => {
              if (v.id !== id) A.changeVersion(e, v.id);
            }}
          />
        ))}
      </div>
    </SheetPage>
  );
}
