// "What should Slancio plan?" again (set-up audit C1, 1 Jan): Back on the first set-up page opens it, with the areas as
// the plan has them. Next switches areas on and off and set-up carries on at the first one still to set up; Back goes
// back to the page it came from, nothing changed. The same list as About you's second page.
import { type ReactNode, useState } from 'react';
import * as F from '../../lib/flow.ts';
import { PLAN_AREAS } from '../onboarding/about.tsx';

export function AreasAgain(): ReactNode {
  const [areas, setAreas] = useState<F.AreaPicks>(F.areasPicked),
    [err, setErr] = useState<string | null>(null);
  return (
    <section className="about flowstep" data-page="areas" aria-labelledby="fl-h">
      <div className="flowtop">
        <button type="button" className="iconbtn" aria-label="Back" onClick={F.closeAreas}>
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 id="fl-h" tabIndex={-1}>
          What should Slancio plan?
        </h1>
      </div>
      <p className="m0 muted">Pick any. You can add or remove one later in Settings.</p>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="areapick" role="list" aria-labelledby="fl-h">
        {PLAN_AREAS.map((x) => (
          <li key={x.k}>
            <button
              type="button"
              role="checkbox"
              aria-checked={areas[x.k]}
              aria-describedby={err ? 'fr-areas-e' : undefined}
              className={`${x.cls}${areas[x.k] ? ' on' : ''}`}
              onClick={() => {
                setErr(null);
                setAreas((o) => ({ ...o, [x.k]: !o[x.k] }));
              }}
            >
              <span className="lbl">
                <b>{x.name}</b>
                <small>{x.line}</small>
              </span>
              <span className="box" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {err ? (
        <small className="err" id="fr-areas-e" role="alert">
          {err}
        </small>
      ) : null}
      <button type="button" className="btn" onClick={() => setErr(F.saveAreas(areas))}>
        Next
      </button>
    </section>
  );
}
