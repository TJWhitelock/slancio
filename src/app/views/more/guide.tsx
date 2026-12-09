// More: The plan in one page.
import type { ReactNode } from 'react';
import { cfg } from '../../lib/docs.ts';

import { NavBar } from '../../components/NavBar.tsx';

export function Guide(): ReactNode {
  return (
    <>
      <NavBar title="The plan in one page" />
      <section className="card">
        <ul className="rows">
          {cfg().copy.guide.map((x, i) => (
            <li key={i} className="row plain">
              <span className="lbl">
                <span>
                  {x.t ? <b>{x.t}. </b> : null}
                  {x.b}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <small>This plan is general guidance, not medical advice.</small>
      </section>
    </>
  );
}
