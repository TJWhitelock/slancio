// Study tips (batch I, 28 Dec): one scrolling page, opened by choice from the row at the end of the Study tab. Two
// headings, each tip a heading of its own and a short line (lib/studytips.ts). Nothing on it asks, stores or switches
// anything; "Plan with extra time" opens the exam sheet where that is set, on the exam that matters today, with Hours
// needed focused (its extra-time choices show once the hours are in).
import type { ReactNode } from 'react';
import { NavBar } from '../components/NavBar.tsx';
import { examNow } from '../components/sheets/study.tsx';
import { STUDY_TIPS } from '../lib/studytips.ts';
import { openSheet } from '../lib/ui.ts';

export function StudyTipsPage(): ReactNode {
  return (
    <>
      <NavBar title="Study tips" />
      {STUDY_TIPS.map((s, i) => (
        <section key={s.heading} className="sgroup tips" aria-labelledby={`tips-${i}`}>
          <h2 className="sect" id={`tips-${i}`}>
            {s.heading}
          </h2>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="rows group" role="list">
            {s.tips.map((x) => (
              <li key={x.t} className="row tipitem">
                <div className="lbl">
                  <h3>{x.t}</h3>
                  <p>{x.b}</p>
                  {x.link ? (
                    <button
                      type="button"
                      className="textbtn tiplink"
                      aria-haspopup="dialog"
                      data-opener="tips-extra"
                      // The exam sheet on the exam that matters today, or a new one, with Hours needed focused.
                      onClick={() => openSheet({ k: 'studyExam', ...examNow(), hours: true })}
                    >
                      {x.link}
                      {/* A no-break space: the arrow never goes to a line of its own. */}
                      <span aria-hidden="true">{'\u00a0›'}</span>
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
