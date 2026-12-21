// "Your health" (backlog C1–C4, owner, 20 Dec, Mockups 1 and 2, the Recommended versions): one optional screen in the
// first run, straight after About you, when Exercise or Nutrition is planned; the same questions in Settings › Your data
// › Health answers. Yes/No chips with nothing selected (blank is not said; a tap on the chosen one clears it), follow-
// ups under Pregnant and Had a baby, and a "What changes" preview above Next or Save, with its switches. Every word is
// in lib/healthwords.ts.
import { type ReactNode, useId, useState } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { type Ago, type Baby, cleanHealth, type Eating, type Health } from '../../../shared/model/healthanswers.ts';
import { ChoiceField } from '../../components/pickers.tsx';
import { cfg } from '../../lib/docs.ts';
import {
  answersFrom,
  type Areas,
  lateEnd,
  previewOf,
  type SwitchKey,
  type Switches,
  switchesFor,
} from '../../lib/health.ts';
import { areaOn } from '../../lib/areas.ts';
import * as F from '../../lib/flow.ts';
import * as W from '../../lib/healthwords.ts';
import { progressOf } from '../../lib/pages.ts';
import { Progress } from './Page.tsx';

/** A question's chips: one of a few answers, nothing picked until picked; the chosen one again clears it. */
function Chips<T extends string>(p: {
  q: string;
  items: readonly { v: T; l: string }[];
  value: T | undefined;
  onPick: (v: T | undefined) => void;
}): ReactNode {
  const id = useId();
  return (
    <div className="f hq">
      <span className="flab" id={id}>
        {p.q}
      </span>
      <div className="chips tap" role="group" aria-labelledby={id}>
        {p.items.map((x) => {
          const on = p.value === x.v;
          return (
            <button
              key={x.v}
              type="button"
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => p.onPick(on ? undefined : x.v)}
            >
              {x.l}
            </button>
          );
        })}
      </div>
    </div>
  );
}
const YN = [
  { v: 'y', l: W.YES },
  { v: 'n', l: W.NO },
] as const;
/** A Yes/No question over a boolean answer (undefined: not said). */
function YesNo(p: { q: string; value: boolean | undefined; onPick: (v: boolean | undefined) => void }): ReactNode {
  return (
    <Chips
      q={p.q}
      items={YN}
      value={p.value === undefined ? undefined : p.value ? 'y' : 'n'}
      onPick={(v) => p.onPick(v === undefined ? undefined : v === 'y')}
    />
  );
}
/** The due months offered: this month and the next nine. */
function dueMonths(t: string): { v: string; l: string }[] {
  const out: { v: string; l: string }[] = [];
  let y = Number(t.slice(0, 4)),
    m = Number(t.slice(5, 7));
  for (let i = 0; i < 10; i++) {
    const v = `${y}-${String(m).padStart(2, '0')}`;
    out.push({ v, l: W.monthText(v) });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}
function Section({ title, dot, children }: { title: string; dot?: boolean; children: ReactNode }): ReactNode {
  return (
    <div className="fsec">
      <h2 className={`over${dot ? ' secdot a-gym' : ''}`}>
        {dot ? <span className="sdot" aria-hidden="true" /> : null}
        {title}
      </h2>
      <div className="group fgroup">{children}</div>
    </div>
  );
}

/** The questions, for the areas planned. Female only: the pregnancy question. */
export function HealthQuestions({
  d,
  set,
  areas,
  settings = false,
}: {
  d: Health;
  set: (d: Health) => void;
  areas: Areas;
  /** Settings › Health answers: once the due month has passed, one line says so (review: Settings only). */
  settings?: boolean;
}): ReactNode {
  const female = cfg().settings.sex === 'female',
    t = today(),
    yn = (k: 'chest' | 'told' | 'cond' | 'meds' | 'limit' | 'feed') => (v: boolean | undefined) => {
      const n = { ...d };
      if (v === undefined) delete n[k];
      else n[k] = v;
      set(n);
    };
  return (
    <>
      {areas.exercise ? (
        <Section title={W.GROUP_TRAINING} dot>
          <YesNo q={W.Q_CHEST} value={d.chest} onPick={yn('chest')} />
          <YesNo q={W.Q_TOLD} value={d.told} onPick={yn('told')} />
          <YesNo q={W.Q_COND} value={d.cond} onPick={yn('cond')} />
          <YesNo q={W.Q_MEDS} value={d.meds} onPick={yn('meds')} />
          <div className="f hq">
            <span className="flab" id="hq-else">
              {W.Q_ELSE}
            </span>
            <div className="chips tap" role="group" aria-labelledby="hq-else" aria-describedby="hq-else-h">
              {(
                [
                  ['hyper', W.TICK_HYPER],
                  ['mecfs', W.TICK_MECFS],
                  ['asthma', W.TICK_ASTHMA],
                ] as const
              ).map(([k, l]) => {
                const on = d[k] === true;
                return (
                  <button
                    key={k}
                    type="button"
                    className={`chip${on ? ' on' : ''}`}
                    aria-pressed={on}
                    onClick={() => {
                      const n = { ...d };
                      if (on) delete n[k];
                      else n[k] = true;
                      set(n);
                    }}
                  >
                    {l}
                  </button>
                );
              })}
            </div>
            <small className="fhint" id="hq-else-h">
              {W.TICK_HINT}
            </small>
          </div>
        </Section>
      ) : null}
      <Section title={W.GROUP_YOU}>
        {female ? (
          <div className="hq-baby">
            <Chips<Baby>
              q={W.Q_BABY}
              items={(['pregnant', 'had', 'no'] as const).map((v) => ({ v, l: W.BABY[v] }))}
              value={d.baby}
              onPick={(v) => {
                const { baby: _b, limit: _l, due: _d, ago: _a, agoOn: _o, feed: _f, lossOk: _k, ...rest } = d;
                set(v ? { ...rest, baby: v } : rest);
              }}
            />
            {d.baby === 'pregnant' ? (
              <div className="hfollow">
                {areas.exercise ? <YesNo q={W.Q_LIMIT} value={d.limit} onPick={yn('limit')} /> : null}
                <ChoiceField
                  label={W.DUE}
                  sub={W.DUE_SUB}
                  items={dueMonths(t)}
                  value={d.due ?? ''}
                  onChange={(v) => set({ ...d, due: v })}
                />
                {settings && d.due && t >= lateEnd(d.due) ? <small className="fhint">{W.DUE_PASSED}</small> : null}
              </div>
            ) : null}
            {d.baby === 'had' ? (
              <div className="hfollow">
                <Chips<Ago>
                  q={W.Q_AGO}
                  items={(['u6', 'w6', 'o12'] as const).map((v) => ({ v, l: W.AGO[v] }))}
                  value={d.ago}
                  onPick={(v) => {
                    const { ago: _a, agoOn: _o, ...rest } = d;
                    set(v ? { ...rest, ago: v, agoOn: d.ago === v && d.agoOn ? d.agoOn : t } : rest);
                  }}
                />
                <YesNo q={W.Q_FEED} value={d.feed} onPick={yn('feed')} />
              </div>
            ) : null}
          </div>
        ) : null}
        <Chips<Eating>
          q={W.Q_EAT}
          items={(['now', 'past', 'no'] as const).map((v) => ({ v, l: W.EAT[v] }))}
          value={d.eat}
          onPick={(v) => {
            const { eat: _e, goUp: _g, ...rest } = d;
            set(v ? { ...rest, eat: v } : rest);
          }}
        />
      </Section>
    </>
  );
}

const SWITCH: Record<SwitchKey, { t: string; d?: string }> = {
  kcal: { t: W.SW_KCAL },
  weigh: { t: W.SW_WEIGH },
  body: { t: W.SW_BODY },
  goUp: { t: W.SW_GO_UP, d: W.SW_GO_UP_SUB },
  loss: { t: W.SW_LOSS, d: W.SW_LOSS_SUB },
};
/** "What changes": the lines, then any switches, then one line. Nothing when nothing changes. */
export function WhatChanges({
  d,
  sw,
  setSw,
  areas,
  extra,
}: {
  d: Health;
  sw: Switches;
  setSw: (s: Switches) => void;
  areas: Areas;
  /** A last line (Settings: changes apply from today). */
  extra?: string;
}): ReactNode {
  const s = cfg().settings,
    p = previewOf(d, s, today(), areas);
  if (!p.lines.length && !p.switches.length) return extra ? <small className="hnote">{extra}</small> : null;
  return (
    <section className="fsec hchanges" aria-labelledby="hc-h">
      <h2 className="over" id="hc-h">
        {W.CHANGES}
      </h2>
      {p.lines.length ? (
        <ul className="group fgroup hlines" aria-live="polite">
          {p.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : null}
      {p.switches.length ? (
        <ul className="rows group">
          {p.switches.map((k) => (
            <li key={k} className="row">
              <button
                type="button"
                className="rowbtn"
                role="switch"
                aria-checked={sw[k]}
                aria-labelledby={`hs-${k}`}
                {...(SWITCH[k].d ? { 'aria-describedby': `hs-${k}-d` } : {})}
                onClick={() => setSw({ ...sw, [k]: !sw[k] })}
              >
                <span className="lbl">
                  <b id={`hs-${k}`}>{SWITCH[k].t}</b>
                  {SWITCH[k].d ? <small id={`hs-${k}-d`}>{SWITCH[k].d}</small> : null}
                </span>
                <span className={`switch${sw[k] ? ' on' : ''}`} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {p.note ? <small className="hnote">{p.note}</small> : null}
      {extra ? <small className="hnote">{extra}</small> : null}
    </section>
  );
}

/** The first run's step: title, the steps bar, the questions, What changes, Next and Skip. */
export function HealthStep(): ReactNode {
  const [d, setD] = useState<Health>(() => cleanHealth(cfg().settings.health) ?? { v: 1 }),
    [sw, setSw] = useState<Switches>(() => switchesFor(cfg().settings.health)),
    areas: Areas = { exercise: areaOn('exercise'), diet: areaOn('diet') };
  return (
    <section className="about flowstep" aria-labelledby="fl-h">
      <div className="flowtop">
        <h1 id="fl-h" tabIndex={-1}>
          {W.TITLE}
        </h1>
      </div>
      <Progress p={progressOf('health', null)} />
      <p className="m0 muted">{W.INTRO}</p>
      <HealthQuestions d={d} set={setD} areas={areas} />
      <WhatChanges d={d} sw={sw} setSw={setSw} areas={areas} />
      <button type="button" className="btn" onClick={() => F.saveHealthStep(answersFrom(d, sw, today()), sw)}>
        {W.NEXT}
      </button>
      <button type="button" className="btn text sm self-center" onClick={F.skipHealth}>
        {W.SKIP}
      </button>
    </section>
  );
}
