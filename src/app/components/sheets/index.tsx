// Bottom sheets: every edit form opens here. Escape or tapping outside closes them.
import { useEffect, useRef, type ReactNode } from 'react';
import { closeSheet, type Sheet as SheetState, sheetKey, ui } from '../../lib/ui.ts';
import { FormError } from '../ui.tsx';
import { BackupSheet, DeleteAllSheet, ResetPlanSheet, RestoreSheet, SignOutSheet } from './account.tsx';
import {
  AddItemSheet,
  AddStudySheet,
  BlockSheet,
  DayOffSheet,
  ExtraSheet,
  MoveStudySheet,
  WeighSheet,
} from './day.tsx';
import { AteSheet, FoodSheet, MealSheet, MfpSheet } from './food.tsx';
import { ChangeSessionSheet, ExerciseSheet, MealOptionSheet } from './gym.tsx';
import { DemoSheet } from './demo.tsx';
import { HabitSheet } from './habit.tsx';

function SheetBody({ sh }: { sh: SheetState }): ReactNode {
  switch (sh.k) {
    case 'dayOff':
      return <DayOffSheet />;
    case 'block':
      return <BlockSheet id={sh.id} {...(sh.weekday != null ? { weekday: sh.weekday } : {})} />;
    case 'extra':
      return <ExtraSheet id={sh.id} />;
    case 'moveStudy':
      return <MoveStudySheet id={sh.id} />;
    case 'addStudy':
      return <AddStudySheet />;
    case 'logStudy':
      return <AddStudySheet log />;
    case 'demo':
      return (
        <DemoSheet
          id={sh.id}
          name={sh.name}
          {...(sh.cue ? { cue: sh.cue } : {})}
          {...(sh.back ? { back: sh.back } : {})}
        />
      );
    case 'addItem':
      return <AddItemSheet {...(sh.weekday != null ? { weekday: sh.weekday } : {})} />;
    case 'meal':
      return <MealSheet slot={sh.slot} />;
    case 'ate':
      return <AteSheet slot={sh.slot} />;
    case 'weigh':
      return <WeighSheet d={sh.d} />;
    case 'habit':
      return <HabitSheet k={sh.id} />;
    case 'mfp':
      return <MfpSheet />;
    case 'food':
      return <FoodSheet />;
    case 'changeSession':
      return <ChangeSessionSheet />;
    case 'exercise':
      return <ExerciseSheet i={sh.i} />;
    case 'mealOption':
      return <MealOptionSheet i={sh.i} />;
    case 'restore':
      return <RestoreSheet />;
    case 'backup':
      return <BackupSheet text={sh.text} />;
    case 'signOut':
      return <SignOutSheet />;
    case 'deleteAll':
      return <DeleteAllSheet />;
    case 'resetPlan':
      return <ResetPlanSheet />;
    default: {
      const unhandled: never = sh; // every kind of sheet is handled above
      return unhandled;
    }
  }
}

export function Sheet(): ReactNode {
  const sh = ui.sheet,
    box = useRef<HTMLDivElement>(null),
    back = useRef<Element | null>(null);
  const open = !!sh;
  useEffect(() => {
    if (!open) return undefined;
    back.current = document.activeElement;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSheet();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      // Back to what opened it; if saving took that away (a first-week card that fills in), the screen's first heading.
      // Waits a frame, so a screen that keeps focus nearby itself (Today's "Show done") goes first.
      const el = back.current as HTMLElement | null;
      if (el?.isConnected) el.focus?.();
      else
        requestAnimationFrame(() => {
          if (document.activeElement && document.activeElement !== document.body) return;
          const h = document.querySelector<HTMLElement>('#app h1, #app h2');
          if (!h) return;
          if (!h.hasAttribute('tabindex')) h.tabIndex = -1;
          h.focus({ preventScroll: true });
        });
    };
  }, [open]);
  // A sheet that opens from another (the demo from the exercise editor) takes the focus too.
  const key = sh ? sheetKey(sh) : '';
  useEffect(() => {
    if (key) box.current?.focus();
  }, [key]);
  useEffect(() => {
    // Every sheet starts with a heading; that heading names the dialog for screen readers.
    const h = box.current?.querySelector('h2');
    if (h) h.id = 'sheet-title';
  });
  if (!sh) return null;
  // The key changes with the sheet, so a different sheet starts with fresh form state.
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: tapping outside is a pointer shortcut; Escape (above) and the Cancel button close it from the keyboard
    <div
      id="sheet"
      className="on"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSheet();
      }}
    >
      <div
        className="in"
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        tabIndex={-1}
        key={key}
      >
        <FormError />
        <SheetBody sh={sh} />
      </div>
    </div>
  );
}
