// Bottom sheets: every edit form, menu and picker opens here (the frame is in frame.tsx). Escape, tapping outside,
// dragging it down or the phone's Back closes them.
import { IphoneStepsSheet } from './iphone.tsx';
import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { closeSheet, type Sheet as SheetState, sheetKey, ui } from '../../lib/ui.ts';
import { trapTab, useDragToClose } from './frame.tsx';
import { DeleteAllSheet, ResetPlanSheet, SignOutSheet } from './account.tsx';
import {
  AddItemSheet,
  AddSheet,
  BlockMenuSheet,
  BodySheet,
  DeleteBlockSheet,
  BlockSheet,
  DayOffSheet,
  DaySheet,
  ExtraSheet,
  WeighSheet,
} from './day.tsx';
import { AteSheet, FoodSheet, MealSheet, MfpSheet } from './food.tsx';
import {
  ChangeSessionSheet,
  ExerciseSheet,
  FinishSheet,
  SetHoldSheet,
  TrainMenuSheet,
  WorkoutMenuSheet,
} from './gym.tsx';
import { AboutSheet } from './about.tsx';
import { MeasureSheet } from './measure.tsx';
import { DemoSheet } from './demo.tsx';
import { PoseSheet, RoutineSheet, RoutinesSheet } from './routines.tsx';
import { StretchesSheet, StretchSheet } from './stretch.tsx';
import { HabitMenuSheet, TechniqueSheet, TechniquesSheet } from './meditate.tsx';
import { HabitSheet } from './habit.tsx';
import { PhysioEditSheet, PhysioHoldSheet, PhysioSheet } from './physio.tsx';
import { PickSheet } from '../pickers.tsx';
import { CalcSheet, CalendarSheet, PlanSheet, SettingSheet, SubjectSheet } from './settings.tsx';
import { LogTimeSheet, OldExamSheet, StudyExamSheet, StudyMenuSheet, PaperSheet, StudyPlanSheet } from './study.tsx';
import { AddWorkoutDaySheet, CopyDaysSheet, MoveSheet } from './plan.tsx';
import { SplitSheet } from './trainer.tsx';
import { HomeKitSheet, VersionSheet } from './homekit.tsx';
import { PlanAtSheet, WorkDaySheet } from './planner.tsx';
import { CardioActsSheet, CardioCountSheet, CardioFixedSheet, CardioLogSheet } from './cardio.tsx';
import { GoalSheet, RecentSheet } from './goal.tsx';
import { LogRecipeSheet } from './logrecipe.tsx';
import {
  ListDropSheet,
  ListItemSheet,
  ListMenuSheet,
  ListRemoveSheet,
  ListShareSheet,
  NewListSheet,
} from './lists.tsx';
import { RecipeFiltersSheet } from './recipefilters.tsx';
import { RecipeKindSheet } from './recipekind.tsx';
import { OwnAddSheet, RaceAddSheet, OwnDaySheet, OwnExSheet } from './own.tsx';
import {
  CommentMenuSheet,
  PostMenuSheet,
  FriendMenuSheet,
  KudosSheet,
  ShareSheet,
  SocialHandleSheet,
  SocialPicSheet,
  SocialSettingsSheet,
} from './social.tsx';

function SheetBody({ sh }: { sh: SheetState }): ReactNode {
  switch (sh.k) {
    case 'add':
      return <AddSheet />;
    case 'dayOff':
      return <DayOffSheet />;
    case 'day':
      return <DaySheet />;
    case 'block':
      return <BlockSheet id={sh.id} {...(sh.weekday != null ? { weekday: sh.weekday } : {})} />;
    case 'blockMenu':
      return <BlockMenuSheet id={sh.id} />;
    case 'setting':
      return <SettingSheet k={sh.key} />;
    case 'plan':
      return <PlanSheet />;
    case 'exam':
      // Phase L5: the old exam sheet's address opens the study plans' exam sheet, on the exam that matters today.
      return <OldExamSheet />;
    case 'studyPlan':
      return <StudyPlanSheet id={sh.id} />;
    case 'studyExam':
      return (
        <StudyExamSheet
          plan={sh.plan}
          id={sh.id}
          {...(sh.date ? { date: true } : {})}
          {...(sh.hours ? { hours: true } : {})}
        />
      );
    case 'studyMenu':
      return <StudyMenuSheet />;
    case 'paper':
      return <PaperSheet day={sh.day} id={sh.id} />;
    case 'subject':
      return <SubjectSheet />;
    case 'calendar':
      return <CalendarSheet />;
    case 'calc':
      return <CalcSheet />;
    case 'copyDays':
      return <CopyDaysSheet weekday={sh.weekday} />;
    case 'addWorkoutDay':
      return <AddWorkoutDaySheet />;
    case 'move':
      return <MoveSheet id={sh.id} d={sh.d} />;
    case 'recipeFilters':
      return <RecipeFiltersSheet />;
    case 'recipeKind':
      return <RecipeKindSheet />;
    case 'logRecipe':
      return <LogRecipeSheet code={sh.code} meal={sh.meal} pct={sh.pct} />;
    case 'extra':
      return <ExtraSheet id={sh.id} />;
    case 'logStudy':
      return <LogTimeSheet />;
    case 'demo':
      return (
        <DemoSheet
          id={sh.id}
          name={sh.name}
          {...(sh.cue ? { cue: sh.cue } : {})}
          {...(sh.back ? { back: sh.back } : {})}
        />
      );
    case 'routines':
      return <RoutinesSheet habit={sh.habit} />;
    case 'routine':
      return <RoutineSheet key={`${sh.id}-${sh.habit}`} id={sh.id} habit={sh.habit} />;
    case 'stretch':
      return <StretchSheet key={sh.id} id={sh.id} {...(sh.size ? { size: sh.size } : {})} />;
    case 'stretches':
      return <StretchesSheet />;
    case 'pose':
      return <PoseSheet key={sh.id} id={sh.id} {...(sh.back ? { back: sh.back } : {})} />;
    case 'habitMenu':
      return <HabitMenuSheet habit={sh.habit} />;
    case 'techniques':
      return <TechniquesSheet habit={sh.habit} {...(sh.mins ? { mins: sh.mins } : {})} />;
    case 'technique':
      return (
        <TechniqueSheet
          key={`${sh.id}-${sh.habit}`}
          id={sh.id}
          habit={sh.habit}
          {...(sh.mins ? { mins: sh.mins } : {})}
        />
      );
    case 'addItem':
      return (
        <AddItemSheet {...(sh.weekday != null ? { weekday: sh.weekday } : {})} {...(sh.study ? { study: true } : {})} />
      );
    case 'meal':
      return <MealSheet slot={sh.slot} />;
    case 'ate':
      return <AteSheet slot={sh.slot} />;
    case 'weigh':
      return <WeighSheet d={sh.d} />;
    case 'meas':
      return <MeasureSheet d={sh.d} />;
    case 'habit':
      return <HabitSheet k={sh.id} {...(sh.fill ? { fill: sh.fill } : {})} />;
    case 'physio':
      return <PhysioSheet id={sh.id} />;
    case 'physioEdit':
      return <PhysioEditSheet id={sh.id} />;
    case 'physioHold':
      return <PhysioHoldSheet key={sh.id} id={sh.id} />;
    case 'setHold':
      return <SetHoldSheet key={`${sh.id}-${sh.i}`} id={sh.id} i={sh.i} />;
    case 'mfp':
      return <MfpSheet />;
    case 'food':
      return <FoodSheet />;
    case 'trainMenu':
      return <TrainMenuSheet />;
    case 'homeKit':
      return <HomeKitSheet />;
    case 'version':
      return <VersionSheet id={sh.id} />;
    case 'changeSession':
      return <ChangeSessionSheet />;
    case 'finish':
      return <FinishSheet />;
    case 'workoutMenu':
      return <WorkoutMenuSheet id={sh.id} />;
    case 'exercise':
      return <ExerciseSheet i={sh.i} />;
    case 'signOut':
      return <SignOutSheet />;
    case 'deleteAll':
      return <DeleteAllSheet />;
    case 'resetPlan':
      return <ResetPlanSheet />;
    case 'body':
      return <BodySheet />;
    case 'deleteBlock':
      return <DeleteBlockSheet id={sh.id} />;
    case 'pick':
      return <PickSheet id={sh.id} />;
    case 'workDay':
      return <WorkDaySheet d={sh.d} />;
    case 'planAt':
      return <PlanAtSheet d={sh.d} k={sh.key} />;
    case 'about':
      return <AboutSheet title={sh.title} lines={sh.lines} />;
    case 'split':
      return <SplitSheet id={sh.id} a={sh.a} />;
    case 'cardioLog':
      return <CardioLogSheet d={sh.d} id={sh.id} />;
    case 'cardioFixed':
      return <CardioFixedSheet id={sh.id} />;
    case 'cardioActs':
      return <CardioActsSheet />;
    case 'cardioCount':
      return <CardioCountSheet />;
    case 'goal':
      return <GoalSheet />;
    case 'recent':
      return <RecentSheet />;
    case 'ownAdd':
      return <OwnAddSheet day={sh.day} />;
    case 'ownDay':
      return <OwnDaySheet day={sh.day} />;
    case 'raceAdd':
      return <RaceAddSheet sh={sh} />;
    case 'ownEx':
      return <OwnExSheet day={sh.day} i={sh.i} />;
    case 'socialHandle':
      return <SocialHandleSheet />;
    case 'iphoneSteps':
      return <IphoneStepsSheet />;
    case 'socialSettings':
      return <SocialSettingsSheet />;
    case 'socialPic':
      return <SocialPicSheet />;
    case 'socialShare':
      return <ShareSheet />;
    case 'friendMenu':
      return <FriendMenuSheet handle={sh.handle} name={sh.name} list={sh.list} since={sh.since} />;
    case 'kudos':
      return <KudosSheet pid={sh.pid} />;
    case 'commentMenu':
      return (
        <CommentMenuSheet
          pid={sh.pid}
          cid={sh.cid}
          handle={sh.handle}
          name={sh.name}
          mine={sh.mine}
          ownPost={sh.ownPost}
        />
      );
    case 'postMenu':
      return <PostMenuSheet pid={sh.pid} />;
    case 'newList':
      return <NewListSheet {...(sh.id ? { id: sh.id } : {})} />;
    case 'listItem':
      return <ListItemSheet key={sh.id} list={sh.list} id={sh.id} />;
    case 'listShare':
      return <ListShareSheet list={sh.list} />;
    case 'listMenu':
      return <ListMenuSheet list={sh.list} />;
    case 'listDrop':
      return <ListDropSheet list={sh.list} />;
    case 'listRemove':
      return <ListRemoveSheet list={sh.list} handle={sh.handle} name={sh.name} />;
    default: {
      const unhandled: never = sh; // every kind of sheet is handled above
      return unhandled;
    }
  }
}

/**
 * However a sheet closes (Cancel, Save, Escape, Back, a drag), it is gone from the app at once, and a still copy of it
 * slides away (fades, with reduced motion) and is then removed. The copy is hidden from screen readers and takes no
 * taps.
 */
function slideAway(node: HTMLElement | null): void {
  if (!node || typeof document === 'undefined') return;
  const ghost = node.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('id');
  for (const el of ghost.querySelectorAll('[id]')) el.removeAttribute('id');
  ghost.classList.add('out');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  document.body.append(ghost);
  const done = (): void => ghost.remove();
  ghost.querySelector('.in')?.addEventListener('animationend', done, { once: true });
  // In case no animation runs at all.
  setTimeout(done, 400);
}

export function Sheet(): ReactNode {
  const sh = ui.sheet,
    box = useRef<HTMLDivElement>(null),
    scrim = useRef<HTMLDivElement>(null),
    back = useRef<Element | null>(null);
  const open = !!sh;
  const drag = useDragToClose(box, scrim);
  useEffect(() => {
    if (!open) return undefined;
    const node = scrim.current;
    back.current = document.activeElement;
    box.current?.focus();
    // The page behind stays still while the sheet is open (the sheet's own body still scrolls).
    document.documentElement.classList.add('locked');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSheet();
      else trapTab(e, box.current);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('locked');
      slideAway(node);
      // Back to what opened it; if saving took that away (a first-week card that fills in), the screen's first heading.
      // Waits a frame, so a screen that keeps the focus nearby itself goes first.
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
  if (!sh) return null;
  // The key changes with the sheet, so a different sheet starts with fresh form state (in the same panel, so it does
  // not slide up again).
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: tapping outside is a pointer shortcut; Escape (above) and the Cancel button close it from the keyboard
    <div
      id="sheet"
      className="sheet on"
      ref={scrim}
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
        {...drag}
      >
        <div className="grab" aria-hidden="true" />
        <Fragment key={key}>
          <SheetBody sh={sh} />
        </Fragment>
      </div>
    </div>
  );
}
