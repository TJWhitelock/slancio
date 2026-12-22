// "How to do it": one rep of an exercise as a moving figure (or still pictures, with reduced motion), where you should
// feel it, the points that matter most, and a plain link to videos.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { demoFor, videoUrl, type Demo } from '../../../shared/content/demos.ts';
import { blendPose, joints, REP_MS, repAt } from '../../../shared/content/figure.ts';
import { frameFor, repShapes, shapes, type Shape } from '../../../shared/content/draw.ts';
import { openSheet, type Sheet } from '../../lib/ui.ts';
import { ChevronLeft } from '../icons.tsx';
import { SheetPage } from './frame.tsx';

/** The rep plays this many times, then stops: a still screen is easier to read, and Play starts it again. */
const LOOPS = 3;

const reduced = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

export function Figure({ d, f }: { d: Demo; f: number }): ReactNode {
  const s = shapes(joints(blendPose(d.a, d.b, f), d.view), d.view, d.props);
  const draw = (x: Shape, i: number): ReactNode =>
    x.k === 'line' ? (
      <line key={i} className={x.layer} x1={x.a[0]} y1={x.a[1]} x2={x.b[0]} y2={x.b[1]} />
    ) : x.k === 'circle' ? (
      <circle key={i} className={x.layer === 'near' ? 'head' : x.layer} cx={x.c[0]} cy={x.c[1]} r={x.r} />
    ) : (
      <rect key={i} className={x.layer} x={x.x} y={x.y} width={x.w} height={x.h} rx="1.5" />
    );
  return (
    <>
      <line className="floor" x1="0" y1="90" x2="100" y2="90" />
      {s.map(draw)}
    </>
  );
}

/** Plays one rep a few times; still pictures instead when the phone asks for reduced motion, or for a demo that is
 *  always shown still (an outward turn: the figure can't draw its middle). */
export function Moving({ d, label }: { d: Demo; label: string }): ReactNode {
  const still = !!d.still || reduced();
  const box = useMemo(() => frameFor(repShapes(d)).join(' '), [d]);
  const [f, setF] = useState(0),
    [playing, setPlaying] = useState(!still),
    // How far into the loops it has got, so Play carries on from where Pause stopped it.
    played = useRef(0);
  useEffect(() => {
    if (!playing) return undefined;
    let id = 0;
    if (played.current >= LOOPS * REP_MS) played.current = 0;
    const t0 = performance.now() - played.current;
    const step = (now: number): void => {
      const t = now - t0;
      played.current = t;
      if (t >= LOOPS * REP_MS) {
        setF(0);
        setPlaying(false);
        return;
      }
      setF(repAt(t));
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing]);
  if (still)
    return (
      <div
        className="demo still"
        role="group"
        aria-label={`${label}: ${d.hold ? 'the position to hold' : 'start and end positions'}`}
      >
        {(d.hold ? (['Hold this position'] as const) : (['Start', 'End'] as const)).map((l, i) => (
          <figure key={l}>
            <svg viewBox={box} aria-hidden="true">
              <Figure d={d} f={i} />
            </svg>
            <figcaption>{l}</figcaption>
          </figure>
        ))}
      </div>
    );
  return (
    <>
      <div className="demo">
        <svg
          viewBox={box}
          role="img"
          aria-label={`${label}: ${d.hold ? 'the position to hold' : 'one rep, start to finish'}`}
        >
          <Figure d={d} f={f} />
        </svg>
      </div>
      <div className="demo-row">
        <small>{d.hold ? 'Hold this position, breathing steadily.' : 'One rep, slowly.'}</small>
        <button type="button" className="btn tonal sm" onClick={() => setPlaying(!playing)}>
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>
    </>
  );
}

export function DemoSheet({
  id,
  name,
  cue,
  back,
}: {
  id: string;
  name: string;
  cue?: string;
  back?: Sheet;
}): ReactNode {
  const d = demoFor(id);
  return (
    <SheetPage
      title={name}
      done
      size="full"
      lead={
        back ? (
          <button type="button" className="iconbtn" aria-label="Back to the exercise" onClick={() => openSheet(back)}>
            <ChevronLeft />
          </button>
        ) : undefined
      }
    >
      {d ? (
        <>
          <Moving d={d} label={name} />
          <p className="m0">
            <b>Where you feel it: </b>
            {d.feel}
          </p>
          <ol className="points">
            {d.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
        </>
      ) : (
        <p className="m0">There’s no drawing for this exercise yet.</p>
      )}
      {cue ? <small>{cue}</small> : null}
      <a className="btn tonal" href={videoUrl(name)} target="_blank" rel="noopener noreferrer">
        Watch a video
      </a>
    </SheetPage>
  );
}
