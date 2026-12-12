// For 7 days after deleting everything: "Your old data can be restored until <date>", with Restore and "Delete for
// good now" (each asks first, in a sheet). On You, on the Settings hub, and on the first set-up screen, which is where
// a delete lands.
import type { ReactNode } from 'react';
import { fmtD, iso } from '../../shared/model/dates.ts';
import { docNames, getDoc } from '../lib/docs.ts';
import { kept } from '../lib/sync.ts';
import { openSheet } from '../lib/ui.ts';

/** The day the kept data can be restored until, on this phone's calendar ("Fri 18 Dec"). */
export const keptDate = (until: number): string => fmtD(iso(new Date(until)));
/** Whether anything has been set up or logged on the account since (so Restore would replace it). */
export const anythingSince = (): boolean => docNames().some((n) => (getDoc(n)?.t ?? 0) > 0);

export function KeptCard({ at }: { at: string }): ReactNode {
  if (!kept) return null;
  const id = `kept-${at}`;
  return (
    <section className="group keptcard" aria-labelledby={id}>
      <p id={id} className="m0">
        Your old data can be restored until <b>{keptDate(kept.until)}</b>
      </p>
      <div className="btns">
        <button
          type="button"
          className="btn sm"
          aria-haspopup="dialog"
          aria-describedby={id}
          data-opener="kept-restore"
          onClick={() => openSheet({ k: 'restoreKept' })}
        >
          Restore
        </button>
        <button
          type="button"
          className="btn text sm bad"
          aria-haspopup="dialog"
          aria-describedby={id}
          data-opener="kept-erase"
          onClick={() => openSheet({ k: 'eraseKept' })}
        >
          Delete for good now
        </button>
      </div>
    </section>
  );
}
