import { useEffect, useState, type ReactNode } from 'react';
import { pad } from '../../shared/model/dates.ts';
import { addRest, buzz, rest, runUndo, stopRest, toast, toastMsg, toastUndo, ui } from '../lib/ui.ts';

/**
 * The rest countdown. During a workout shown one exercise at a time it sits inside the exercise card (docked);
 * everywhere else it floats above the tabs.
 */
export function RestTimer({ docked, next }: { docked?: boolean; next?: string }): ReactNode {
  const [, tick] = useState(0);
  const inCard = ui.tab === 'gym' && !ui.gymShowAll;
  const on = rest.end > 0 && (docked ? inCard : !inCard);
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => {
      if (Date.now() >= rest.end) {
        stopRest();
        buzz([120, 80, 120]);
        toast('Rest over. Next set.');
      } else tick((n) => n + 1);
    }, 250);
    return () => clearInterval(t);
  }, [on]);
  if (!on) return null;
  const left = Math.max(0, Math.ceil((rest.end - Date.now()) / 1000));
  return (
    <div
      id={docked ? undefined : 'rest'}
      className={docked ? 'restdock' : 'on'}
      role="timer"
      aria-live="off"
      aria-label="Rest timer"
    >
      <div className="box">
        <b className="t num">
          {Math.floor(left / 60)}:{pad(left % 60)}
        </b>
        <span>{next ? `Next: ${next}` : 'Rest, then next set'}</span>
        <button type="button" onClick={() => addRest(30)}>
          +30 s
        </button>
        <button type="button" onClick={stopRest}>
          Skip
        </button>
        <i className="rb" style={{ width: `${Math.min(100, (left / rest.total) * 100)}%` }} />
      </div>
    </div>
  );
}

export function Toast(): ReactNode {
  return (
    <div id="toast" className={toastMsg ? 'on' : ''} role="status">
      {toastMsg ? <span>{toastMsg}</span> : null}
      {toastMsg && toastUndo ? (
        <button type="button" onClick={runUndo}>
          Undo
        </button>
      ) : null}
    </div>
  );
}
