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
