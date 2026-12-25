// Settings, opened from the gear in the You tab's top bar (the owner's navigation, 11 Dec): one row per area, each
// opening the one page with all its settings (combined review, 14 Dec), then the app, your data, and Sign out. The account moved to the top of You. Each page's name in the hash (#more/habits) is in PAGES in
// lib/ui.ts. The pages that live in a tab (TAB_PAGES: Your programme, Recipes and the rest) are drawn here too.
import { bornText } from '../../lib/born.ts';
import { SEX_NAMES } from '../../components/sheets/settings.tsx';
import { type ReactNode, useEffect } from 'react';
import { RowBtn } from '../../components/ui.tsx';
import { SettingsBar } from '../../components/NavBar.tsx';
import {
  Bell,
  Book,
  Calendar,
  Clock,
  Contrast,
  Download,
  Dumbbell,
  LogOut,
  People,
  Repeat,
  Shield,
  Sliders,
  User,
  Utensils,
} from '../../components/icons.tsx';

import { cfg } from '../../lib/docs.ts';
import { loadSocialSoon, social } from '../../lib/social.ts';
import { go, openSheet, PAGES, ui } from '../../lib/ui.ts';

import { WorkPage, workValue } from './work.tsx';
import { Schedule, Weekday } from './schedule.tsx';
import { ProgrammePage } from '../train/Programme.tsx';
import { ExerciseSettings, exerciseValue, NutritionSettings, nutritionValue } from './areas.tsx';
import { Workouts } from './workouts.tsx';
import { Look } from './look.tsx';
import { Track, WeighIns } from './track.tsx';
import { Data } from './data.tsx';
import { Privacy } from './privacy.tsx';
import { Notify } from './notify.tsx';
import { Guide } from './guide.tsx';
import { RecipePage } from '../Recipe.tsx';
import { RecipeListPage, RecipeSearchPage, RecipesPage } from '../Recipes.tsx';
import { Appearance, appearanceText } from './appearance.tsx';
import { Units, unitsText } from './units.tsx';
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
import { Group, Tile } from './parts.tsx';
import { StudySet } from './plans.tsx';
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
      className="hub"
      opener={p.opener ?? `page-${k}`}
      onClick={() => go('more', k)}
    />
  );
}
/** A value to read, not to change: no button, no chevron. */
function InfoRow(p: { title: string; icon: ReactNode; value: string; id?: string }): ReactNode {
  return (
    <div className="row rowb info" id={p.id}>
      <span className="lead">
        <Tile>{p.icon}</Tile>
      </span>
      <span className="lbl">
        <span className="what">{p.title}</span>
      </span>
      <span className="val num">{p.value}</span>
    </div>
  );
}
/** Your name, Sex or Born: a value to read once set; until then a row that opens its one-value sheet. */
function OnceRow(p: { title: string; k: 'name' | 'sex' | 'born'; value: string }): ReactNode {
  // Its id: where the focus goes once its sheet's Save makes it a value to read.
  if (p.value) return <InfoRow title={p.title} icon={<User />} value={p.value} id={`st-${p.k}-row`} />;
  return (
    <RowBtn
      title={p.title}
      lead={
        <Tile>
          <User />
        </Tile>
      }
      value="Not set"
      chevron
      haspopup
      opener={`st-${p.k}`}
      onClick={() => openSheet({ k: 'setting', key: p.k })}
    />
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
  // The Friends row needs Friends' state, which may not have loaded yet when Settings is opened first (review).
  useEffect(() => loadSocialSoon(), []);
  return (
    <>
      <SettingsBar />
      {/* One row per area (combined review, 14 Dec), each opening the one page with all its settings. */}
      <Group id="st-areas" title="Your plan">
        {areaOn('exercise', c) ? <PageRow k="exercise" icon={<Dumbbell />} value={exerciseValue()} /> : null}
        {areaOn('diet', c) ? <PageRow k="nutrition" icon={<Utensils />} value={nutritionValue()} /> : null}
        {areaOn('study', c) ? <PageRow k="studyset" title="Study" icon={<Book />} value={plansValue()} /> : null}
        {areaOn('planner', c) ? (
          <PageRow k="schedule" icon={<Clock />} value={workValue()} opener="page-yourweek" />
        ) : null}
        <PageRow k="habits" title="Habits" icon={<Repeat />} value={v.habits} />
        <PageRow k="track" icon={<Sliders />} value={v.track} />
      </Group>
      {/* Said once, here, for every plan setting (13 Dec): it was on seven pages. */}
      <small className="foot">Changes apply from today. Days gone by keep what they had.</small>
      <Group id="st-app" title="App">
        <PageRow k="notify" icon={<Bell />} />
        {/* Friends settings (owner, 17 Dec: off the Following and Followers page), once there is a handle. */}
        {social.loaded && social.me && !social.paused ? (
          <RowBtn
            title="Friends"
            lead={
              <Tile>
                <People />
              </Tile>
            }
            value={`@${social.me.handle}`}
            chevron
            haspopup
            opener="st-friends"
            onClick={() => openSheet({ k: 'socialSettings' })}
          />
        ) : null}
        <PageRow k="appearance" icon={<Contrast />} value={v.appearance} />
        <PageRow k="units" icon={<Sliders />} value={unitsText()} />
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
      </Group>
      <Group id="st-data" title="Your data">
        {/* Set once in About you and shown here only (owner, 16 Dec): they can't be changed. A plan made before About
            asked them sets each once here (readiness R2), then it is a value to read. */}
        <OnceRow title="Your name" k="name" value={fullName(cfg(), social.me?.name)} />
        <OnceRow title="Sex" k="sex" value={c.settings.sex ? SEX_NAMES[c.settings.sex] : ''} />
        <OnceRow title="Born" k="born" value={c.settings.born ? bornText(c.settings.born) : ''} />
        {/* Delete all my data lives in Export and delete only (14 Dec: one home each). */}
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
    case 'workouts':
      return <Workouts />;
    case 'programme':
      return <ProgrammePage />;
    case 'exercise':
      return <ExerciseSettings />;
    case 'nutrition':
      return <NutritionSettings />;
    case 'habits':
      return <Look />;
    case 'track':
      return <Track />;
    case 'weighins':
      return <WeighIns />;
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
    case 'recipes':
      return <RecipesPage />;
    case 'recipelist':
      return <RecipeListPage />;
    case 'recipesearch':
      return <RecipeSearchPage />;
    case 'recipe':
      return <RecipePage />;
    case 'appearance':
      return <Appearance />;
    case 'units':
      return <Units />;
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
