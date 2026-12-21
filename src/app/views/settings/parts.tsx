// Pieces shared by the Settings pages.
import type { ReactNode } from 'react';
import { ChoiceRows, RowBtn } from '../../components/ui.tsx';

export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;

/** A heading on the page ground and its grouped list (review V3). */
export function Group({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title?: string;
  /** How many, at the heading's end ("People following you · 8": Friends, 17 Dec). */
  count?: number;
  children: ReactNode;
}): ReactNode {
  return (
    <section className="sgroup" aria-labelledby={title ? id : undefined}>
      {title ? (
        <h2 className="over" id={id}>
          {title}
          {/* The space keeps "People following you 8" apart when read out. */}
          {count === undefined ? null : (
            <>
              {' '}
              <span className="num cnt">{count}</span>
            </>
          )}
        </h2>
      ) : null}
      <div className="list group">{children}</div>
    </section>
  );
}

export { Tile } from '../../components/ui.tsx';

/** One choice from a list too long or too wordy for a segmented control: rows with a check (review: no chips). */
export function Choices<T extends string | number>(p: {
  label: string;
  items: readonly { v: T; l: string; meta?: string }[];
  value: T;
  onPick: (v: T) => void;
}): ReactNode {
  return (
    <ChoiceRows label={p.label}>
      {p.items.map((x) => (
        <RowBtn
          key={String(x.v)}
          title={x.l}
          {...(x.meta ? { meta: x.meta } : {})}
          checked={x.v === p.value}
          onClick={() => p.onPick(x.v)}
        />
      ))}
    </ChoiceRows>
  );
}

/** A switch row that saves when flipped. */
export function Switch(p: { id: string; title: string; sub: string; on: boolean; flip: () => void }): ReactNode {
  return (
    <button
      type="button"
      className="row rowb"
      role="switch"
      aria-checked={p.on}
      aria-labelledby={`${p.id}-t`}
      aria-describedby={`${p.id}-d`}
      onClick={p.flip}
    >
      <span className="lbl">
        <span className="what" id={`${p.id}-t`}>
          {p.title}
        </span>
        <small id={`${p.id}-d`}>{p.sub}</small>
      </span>
      <span className={`switch${p.on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}
