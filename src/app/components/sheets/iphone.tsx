// Reminders on iPhone (phase 2, 16 Dec): web notifications work only once Slancio is on the Home Screen, so "Show me
// how" walks through it in three drawn steps (iOS 26's Safari, as Apple's menus are now). Each drawing is decoration:
// the step's words say everything, for a screen reader too. Asking once, in context, is not nagging.
import { type ReactNode, useState } from 'react';
import { closeSheet } from '../../lib/ui.ts';
import { SheetPage } from './frame.tsx';

const STEPS: { title: string; text: string; pic: ReactNode }[] = [
  {
    title: 'Share',
    text: 'In Safari, tap the three dots at the bottom of the screen, then Share. (On an older iPhone, tap the Share button: a square with an arrow.)',
    pic: (
      <svg viewBox="0 0 280 150" aria-hidden="true" className="ipic">
        <rect x="0" y="0" width="280" height="150" rx="14" className="ip-bg" />
        <rect x="20" y="22" width="240" height="70" rx="12" className="ip-menu" />
        <text x="36" y="46" className="ip-t">
          Copy
        </text>
        <rect x="28" y="56" width="224" height="28" rx="8" className="ip-hl" />
        <text x="36" y="75" className="ip-t">
          Share
        </text>
        <rect x="0" y="108" width="280" height="42" className="ip-bar" />
        <circle cx="200" cy="129" r="17" className="ip-ring" />
        <text x="190" y="134" className="ip-t">
          ···
        </text>
      </svg>
    ),
  },
  {
    title: 'Add to Home Screen',
    text: 'Scroll down and tap Add to Home Screen. Leave Open as Web App on, then tap Add.',
    pic: (
      <svg viewBox="0 0 280 150" aria-hidden="true" className="ipic">
        <rect x="0" y="0" width="280" height="150" rx="14" className="ip-bg" />
        <rect x="20" y="18" width="240" height="114" rx="12" className="ip-menu" />
        <text x="36" y="44" className="ip-t">
          Add to Reading List
        </text>
        <rect x="28" y="56" width="224" height="30" rx="8" className="ip-hl" />
        <text x="36" y="76" className="ip-t">
          Add to Home Screen
        </text>
        <text x="36" y="112" className="ip-t">
          Open as Web App
        </text>
        <rect x="210" y="98" width="36" height="20" rx="10" className="ip-on" />
        <circle cx="236" cy="108" r="8" className="ip-knob" />
      </svg>
    ),
  },
  {
    title: 'Open from your Home Screen',
    text: 'Open Slancio from its icon on your Home Screen, then come back to Settings and Notification settings to switch them on.',
    pic: (
      <svg viewBox="0 0 280 150" aria-hidden="true" className="ipic">
        <rect x="0" y="0" width="280" height="150" rx="14" className="ip-bg" />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={34 + i * 58} y="30" width="40" height="40" rx="10" className="ip-app" />
        ))}
        <rect x="34" y="88" width="40" height="40" rx="10" className="ip-slancio" />
        <circle cx="54" cy="108" r="30" className="ip-ring" />
        <text x="35" y="145" className="ip-s">
          Slancio
        </text>
      </svg>
    ),
  },
];

export function IphoneStepsSheet(): ReactNode {
  const [i, setI] = useState(0),
    s = STEPS[i] ?? STEPS[0];
  if (!s) return null;
  const last = i === STEPS.length - 1;
  return (
    <SheetPage title="Get notifications on iPhone" done>
      <div className="isteps">
        <p className="over" aria-live="polite">
          Step {i + 1} of {STEPS.length}: {s.title}
        </p>
        {s.pic}
        <p>{s.text}</p>
        <div className="btns">
          {i > 0 ? (
            <button type="button" className="btn tonal" onClick={() => setI(i - 1)}>
              Back
            </button>
          ) : null}
          <button type="button" className="btn" onClick={() => (last ? closeSheet() : setI(i + 1))}>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </SheetPage>
  );
}
