// Settings, opened from the gear in the You tab's top bar (the owner's navigation, 11 Dec; from You's Settings row in Phase L1): grouped rows that show their
// current value and open a page, and Sign out. The account moved to the top of You. Each page's name in the hash (#more/habits) is in PAGES in
// lib/ui.ts. Pick a programme, meal ideas and the shopping list are drawn here too, but live in their tabs (TAB_PAGES).
import type { ReactNode } from 'react';
import { RowBtn } from '../../components/ui.tsx';
import { SettingsBar } from '../../components/NavBar.tsx';
import { KeptCard } from '../../components/KeptCard.tsx';
import {
  Bell,
  Book,
  Calendar,
  Clipboard,
  Clock,
  Contrast,
  Download,
  Dumbbell,
  Flag,
  Footprints,
  Heart,
  LogOut,
  Moon,
  Repeat,
  Shield,
  Sliders,
  Lightbulb,
  Sparkle,
  Target,
  Trash,
  User,
  Utensils,
} from '../../components/icons.tsx';
import { loadIdeaPrefs } from '../../lib/mealweek.ts';
import type { Cfg } from '../../../shared/model/types.ts';

/** How many favourites are pinned (a pin can cover several days). */
const pinCount = (c: Cfg): number => loadIdeaPrefs(c).prefs.pins.length;
import { cfg } from '../../lib/docs.ts';
import { go, openSheet, PAGES, type Sheet, ui } from '../../lib/ui.ts';

import { Targets } from './targets.tsx';
import { WorkPage, workValue } from './work.tsx';
import { Schedule, Weekday } from './schedule.tsx';
import { MealPrefs } from './mealprefs.tsx';
import { Programme } from './programme.tsx';
import { Trainer } from './trainer.tsx';
import { GoalsPage, goalsValue } from './goals.tsx';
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
import { FindPeoplePage, FriendPage, FriendsPage, NotificationsPage, PostPage } from '../Friends.tsx';
import { seasonalOn } from '../../lib/rewards.ts';
import * as A from '../../lib/actions.ts';
import { Group, Tile } from './parts.tsx';
import { StudySet } from './plans.tsx';
import { DietType } from './diet.tsx';
import { Cardio, cardioValue, plannerValues, plansValue, stepsValue, Weights, weightsValue } from './groups.tsx';
import { areaOn, displayName, SETUP_AREAS } from '../../lib/areas.ts';
import { DIET_NAME, dietNow, suggestionsOn } from '../../lib/diet.ts';
import { today } from '../../../shared/model/dates.ts';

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
    mealprefs: pinCount(c) ? `${pinCount(c)} pinned` : '',
    meals: `${s.protein} g protein`,
    // The week of the plan moved to the Goals row (Phase K): it shows only for a dated goal.
    goals: goalsValue(),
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
    c = cfg(),
    s = c.settings,
    pl = plannerValues();
  return (
    <>
      <SettingsBar />
      <KeptCard at="settings" />
      {areaOn('exercise', c) ? (
        <Group id="st-ex" title="Exercise">
          <PageRow k="weights" icon={<Dumbbell />} value={weightsValue()} />
          <PageRow k="cardio" icon={<Heart />} value={cardioValue()} />
          <SheetRow
            title="Steps"
            icon={<Footprints />}
            value={stepsValue()}
            sheet={{ k: 'setting', key: 'steps' }}
            opener="set-steps"
          />
        </Group>
      ) : null}
      {areaOn('study', c) ? (
        <Group id="st-study" title="Study">
          <PageRow k="studyset" icon={<Book />} value={plansValue()} />
        </Group>
      ) : null}
      {areaOn('diet', c) ? (
        <Group id="st-diet" title="Nutrition">
          <PageRow k="diettype" title="Diet" icon={<Utensils />} value={DIET_NAME[dietNow(c)]} />
          <SwitchRow
            id="st-ideas"
            title="Meal suggestions"
            icon={<Lightbulb />}
            on={suggestionsOn(c, today())}
            flip={() => A.setMealSuggestions(!suggestionsOn(c, today()))}
          />
          {s.track.food === 'meals' ? <PageRow k="mealprefs" icon={<Sliders />} value={v.mealprefs} /> : null}
          <PageRow k="meals" icon={<Clipboard />} value={v.meals} />
        </Group>
      ) : null}
      {areaOn('planner', c) ? (
        <Group id="st-planner" title="Planner">
          {/* Phase L3: the work hours' own page (the same each week, a rota, or changing every week). */}
          <PageRow k="work" icon={<Clock />} value={workValue()} />
          <PageRow k="schedule" title="Wake and bed" icon={<Moon />} value={pl.day} opener="page-wake" />
          {s.track.train ? (
            <PageRow
              k="schedule"
              title="Gym and class times"
              icon={<Dumbbell />}
              value={pl.gym}
              opener="page-gymtimes"
            />
          ) : null}
          {/* Plan week is Today's top bar's (13 Dec: the one way in; this is for settings). */}
        </Group>
      ) : null}
      <Group id="st-plan" title="Your plan">
        <PageRow k="track" icon={<Sliders />} value={v.track} />
        <PageRow k="targets" icon={<Target />} />
        <PageRow k="goals" icon={<Flag />} value={v.goals} />
      </Group>
      {/* Said once, here, for every plan setting (13 Dec): it was on seven pages. */}
      <small className="foot">Changes apply from today. Days gone by keep what they had.</small>
      <Group id="st-app" title="App">
        <PageRow k="habits" icon={<Repeat />} value={v.habits} />
        <PageRow k="appearance" icon={<Contrast />} value={v.appearance} />
        <PageRow k="notify" icon={<Bell />} />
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
          value={displayName() || 'Not set'}
          sheet={{ k: 'setting', key: 'name' }}
          opener="set-name"
        />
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
        <RowBtn
          title="Delete all my data"
          bad
          lead={
            <Tile>
              <Trash />
            </Tile>
          }
          haspopup
          opener="deleteall"
          onClick={() => openSheet({ k: 'deleteAll' })}
        />
      </Group>
      <p className="foot">No adverts, no trackers</p>
    </>
  );
}

export function More(): ReactNode {
  switch (ui.morePage) {
    case 'targets':
      return <Targets />;
    case 'schedule':
      return <Schedule />;
    case 'weekday':
      return <Weekday />;
    case 'mealprefs':
      return <MealPrefs />;
    case 'workouts':
      return <Workouts />;
    case 'programme':
      return <Programme />;
    case 'trainer':
      return <Trainer />;
    case 'goals':
      return <GoalsPage />;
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
    case 'weights':
      return <Weights />;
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
    case 'findpeople':
      return <FindPeoplePage />;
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
