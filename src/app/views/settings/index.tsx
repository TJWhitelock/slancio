// Settings, opened from the gear in the You tab's top bar (the owner's navigation, 11 Dec): one row per area, each
// opening the one page with all its settings (combined review, 14 Dec), then the app, your data, and Sign out. The account moved to the top of You. Each page's name in the hash (#more/habits) is in PAGES in
// lib/ui.ts. Pick a programme, meal ideas and the shopping list are drawn here too, but live in their tabs (TAB_PAGES).
import type { ReactNode } from 'react';
import { RowBtn } from '../../components/ui.tsx';
import { SettingsBar } from '../../components/NavBar.tsx';
import { KeptCard } from '../../components/KeptCard.tsx';
import {
  Bell,
  Book,
  Calendar,
  Clock,
  Contrast,
  Download,
  Dumbbell,
  LogOut,
  Repeat,
  Shield,
  Sliders,
  Sparkle,
  User,
  Utensils,
} from '../../components/icons.tsx';

import { cfg } from '../../lib/docs.ts';
import { social } from '../../lib/social.ts';
import { go, openSheet, PAGES, type Sheet, ui } from '../../lib/ui.ts';

import { WorkPage, workValue } from './work.tsx';
import { Schedule, Weekday } from './schedule.tsx';
import { MealPrefs } from './mealprefs.tsx';
import { Programme } from './programme.tsx';
import { ProgrammePage } from '../train/Programme.tsx';
import { ExerciseSettings, exerciseValue, NutritionSettings, nutritionValue } from './areas.tsx';
import { Workouts } from './workouts.tsx';
import { Meals } from './meals.tsx';
import { Look } from './look.tsx';
import { Track } from './track.tsx';
import { Data } from './data.tsx';
import { Privacy } from './privacy.tsx';
import { Notify } from './notify.tsx';
import { Guide } from './guide.tsx';
import { MealPlan } from './mealplan.tsx';
import { Shopping } from './shopping.tsx';
import { Appearance, appearanceText } from './appearance.tsx';
import { BodyLog, Trends } from '../Progress.tsx';
import { WeekReviewPage } from '../Week.tsx';
import { PlanWeekPage } from '../PlanWeek.tsx';
import { ExerciseDayPage } from '../train/Home.tsx';
import { SplitPage } from '../train/Split.tsx';
import { OwnSplitPage } from '../train/OwnSplit.tsx';
import { CardioFixedPage, CardioPlanPage } from '../train/Cardio.tsx';
import { HistoryPage } from '../train/History.tsx';
import { DietDayPage } from '../Food.tsx';
import { AdventPage } from '../Advent.tsx';
import { FriendPage, FriendsPage, NotificationsPage, PostPage } from '../Friends.tsx';
import { seasonalOn } from '../../lib/rewards.ts';
import * as A from '../../lib/actions.ts';
import { Group, Tile } from './parts.tsx';
import { StudySet } from './plans.tsx';
import { DietType } from './diet.tsx';
import { Cardio, plansValue } from './groups.tsx';
import { areaOn, fullName, SETUP_AREAS } from '../../lib/areas.ts';

/** A row that opens page `k`, with its icon and current value. */
function PageRow(p: { k: string; icon: ReactNode; value?: string; title?: string; opener?: string }): ReactNode {
  const { k, icon, value, title } = p;
  return (
    <RowBtn
      title={title ?? PAGES[k]}
      lead={<Tile>{icon}</Tile>}
      value={value || undefined}
      chevron
      opener={p.opener ?? `page-${k}`}
      onClick={() => go('more', k)}
    />
  );
}
/** A row that opens a one-value sheet. */
function SheetRow(p: { title: string; icon: ReactNode; value: string; sheet: Sheet; opener: string }): ReactNode {
  return (
    <RowBtn
      title={p.title}
      lead={<Tile>{p.icon}</Tile>}
      value={p.value}
      chevron
      haspopup
      opener={p.opener}
      onClick={() => openSheet(p.sheet)}
    />
  );
}
/** A switch in place, with its icon. */
function SwitchRow(p: { id: string; title: string; sub?: string; icon: ReactNode; on: boolean; flip: () => void }) {
  return (
    <button
      type="button"
      className="row rowb"
      role="switch"
      aria-checked={p.on}
      aria-describedby={p.sub ? `${p.id}-d` : undefined}
      onClick={p.flip}
    >
      <span className="lead">
        <Tile>{p.icon}</Tile>
      </span>
      <span className="lbl">
        <span className="what">{p.title}</span>
        {p.sub ? <small id={`${p.id}-d`}>{p.sub}</small> : null}
      </span>
      <span className={`switch${p.on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/** The rows' values: short, and only what is true now. */
function values(): Record<string, string> {
  const c = cfg(),
    s = c.settings,
    areas = SETUP_AREAS.filter((a) => areaOn(a, c)).length;
  return {
    track: `${areas} of ${SETUP_AREAS.length} areas`,
    habits: s.track.habits ? `${c.habits.length} ${c.habits.length === 1 ? 'habit' : 'habits'}` : 'Off',
    appearance: appearanceText(),
  };
}

/**
 * The Settings hub (Phase L2, the design's Settings): a group for each area that is on (Exercise, Study, Diet,
 * Planner), then the plan as a whole, the app, and your data. Each row shows its current value and opens a page, a
 * one-value sheet, or is a switch in place. Every page there was is still reached from here.
 */
function Hub(): ReactNode {
  const v = values(),
    c = cfg();
  return (
    <>
      <SettingsBar />
      <KeptCard at="settings" />
      {/* One row per area (combined review, 14 Dec), each opening the one page with all its settings. */}
      <Group id="st-areas" title="Your plan">
        {areaOn('exercise', c) ? <PageRow k="exercise" icon={<Dumbbell />} value={exerciseValue()} /> : null}
        {areaOn('diet', c) ? <PageRow k="nutrition" icon={<Utensils />} value={nutritionValue()} /> : null}
        {areaOn('study', c) ? <PageRow k="studyset" title="Study" icon={<Book />} value={plansValue()} /> : null}
        {areaOn('planner', c) ? (
          <PageRow k="schedule" icon={<Clock />} value={workValue()} opener="page-yourweek" />
        ) : null}
        <PageRow k="habits" title="Habits and body" icon={<Repeat />} value={v.habits} />
        <PageRow k="track" icon={<Sliders />} value={v.track} />
      </Group>
      {/* Said once, here, for every plan setting (13 Dec): it was on seven pages. */}
      <small className="foot">Changes apply from today. Days gone by keep what they had.</small>
      <Group id="st-app" title="App">
        <PageRow k="notify" icon={<Bell />} />
        <PageRow k="appearance" icon={<Contrast />} value={v.appearance} />
        <RowBtn
          title="Add to Calendar"
          lead={
            <Tile>
              <Calendar />
            </Tile>
          }
          chevron
          haspopup
          opener="calendar"
          onClick={() => openSheet({ k: 'calendar' })}
        />
        {/* Phase J: Today's seasonal card and the Advent calendar. Anything already earned stays in the Logbook. */}
        <SwitchRow
          id="st-seasonal"
          title="Seasonal fun"
          sub="Advent calendar and seasonal games"
          icon={<Sparkle />}
          on={seasonalOn()}
          flip={A.toggleSeasonal}
        />
      </Group>
      <Group id="st-data" title="Your data">
        <SheetRow
          title="Your name"
          icon={<User />}
          value={fullName(cfg(), social.me?.name) || 'Not set'}
          sheet={{ k: 'setting', key: 'name' }}
          opener="set-name"
        />
        {/* Delete all my data lives in Backup, export and delete only (14 Dec: one home each). */}
        <PageRow k="data" icon={<Download />} />
        <PageRow k="privacy" icon={<Shield />} />
        {c.copy.guide.length ? <PageRow k="guide" icon={<Book />} /> : null}
      </Group>
      <Group id="st-out">
        <RowBtn
          title="Sign out"
          lead={
            <Tile>
              <LogOut />
            </Tile>
          }
          haspopup
          opener="signout"
          onClick={() => openSheet({ k: 'signOut' })}
        />
      </Group>
      <p className="foot">No adverts, no trackers</p>
    </>
  );
}

export function More(): ReactNode {
  switch (ui.morePage) {
    case 'schedule':
      return <Schedule />;
    case 'weekday':
      return <Weekday />;
    case 'mealprefs':
      return <MealPrefs />;
    case 'workouts':
      return <Workouts />;
    case 'programme':
      return <ProgrammePage />;
    case 'programmes':
      return <Programme />;
    case 'exercise':
      return <ExerciseSettings />;
    case 'nutrition':
      return <NutritionSettings />;
    case 'meals':
      return <Meals />;
    case 'habits':
      return <Look />;
    case 'track':
      return <Track />;
    case 'data':
      return <Data />;
    case 'privacy':
      return <Privacy />;
    // Only when the plan has one (its row shows only then): reached by its address without one, the hub (combined
    // review, 14 Dec: never an empty page).
    case 'guide':
      return cfg().copy.guide.length ? <Guide /> : <Hub />;
    case 'notify':
      return <Notify />;
    case 'mealplan':
      return <MealPlan />;
    case 'shopping':
      return <Shopping />;
    case 'appearance':
      return <Appearance />;
    case 'body':
      return <BodyLog />;
    case 'advent':
      return <AdventPage />;
    case 'week':
      return <WeekReviewPage />;
    case 'trends':
      return <Trends />;
    case 'planweek':
      return <PlanWeekPage />;
    case 'exday':
      return <ExerciseDayPage />;
    case 'dietday':
      return <DietDayPage />;
    case 'cardio':
      return <Cardio />;
    case 'studyset':
      return <StudySet />;
    case 'diettype':
      return <DietType />;
    case 'work':
      return <WorkPage />;
    case 'split':
      return <SplitPage />;
    case 'own':
      return <OwnSplitPage />;
    case 'cardioplan':
      return <CardioPlanPage />;
    case 'cardiofixed':
      return <CardioFixedPage />;
    case 'exhistory':
      return <HistoryPage />;
    case 'friends':
      return <FriendsPage />;
    case 'notifications':
      return <NotificationsPage />;
    case 'friend':
      return <FriendPage />;
    case 'friendpost':
      return <PostPage />;
    default:
      return <Hub />;
  }
}
