// Settings, which opens over the tabs from the initial button (review mockup 3): the account, then grouped rows that
// show their current value and open a page, and Sign out. Each page's name in the hash (#more/habits) is in PAGES in
// lib/ui.ts. Pick a programme, meal ideas and the shopping list are drawn here too, but live in their tabs (TAB_PAGES).
import type { ReactNode } from 'react';
import { RowBtn } from '../../components/ui.tsx';
import { SettingsBar } from '../../components/NavBar.tsx';
import { SyncLine } from '../../components/SyncBar.tsx';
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
  Target,
  Utensils,
} from '../../components/icons.tsx';
import { cfg } from '../../lib/docs.ts';
import { planShape, weekNo } from '../../lib/plan.ts';
import { account } from '../../lib/sync.ts';
import { fieldDate } from '../../lib/pickers.ts';
import { go, openSheet, PAGES, ui } from '../../lib/ui.ts';
import { today } from '../../../shared/model/dates.ts';

import { Targets } from './targets.tsx';
import { Schedule } from './schedule.tsx';
import { Programme } from './programme.tsx';
import { Workouts } from './workouts.tsx';
import { Meals } from './meals.tsx';
import { Look } from './look.tsx';
import { Track } from './track.tsx';
import { Data } from './data.tsx';
import { Privacy } from './privacy.tsx';
import { Guide } from './guide.tsx';
import { Notify } from './notify.tsx';
import { MealPlan } from './mealplan.tsx';
import { Shopping } from './shopping.tsx';
import { Appearance, appearanceText } from './appearance.tsx';
import { BodyLog } from '../Progress.tsx';
import { Group, Tile, WEEK } from './parts.tsx';

/** A row that opens page `k`, with its icon and current value. */
function PageRow({ k, icon, value }: { k: string; icon: ReactNode; value?: string }): ReactNode {
  return (
    <RowBtn
      title={PAGES[k]}
      lead={<Tile>{icon}</Tile>}
      value={value || undefined}
      chevron
      opener={`page-${k}`}
      onClick={() => go('more', k)}
    />
  );
}

/** The rows' values: short, and only what is true now. */
function values(): Record<string, string> {
  const c = cfg(),
    s = c.settings,
    t = s.track,
    on = [t.train, t.study, t.habits, t.weight, t.body, t.food !== 'off'].filter(Boolean).length,
    days = WEEK.filter((d) => (c.schedule[d] ?? []).length).length,
    w = weekNo(today()),
    n = planShape().weeks;
  return {
    track: `${on} of 6`,
    schedule: days === 7 ? 'Every day' : days ? `${days} days` : 'Empty',
    workouts: t.train ? `${s.lifts} a week` : 'Off',
    meals: t.food === 'off' ? 'Off' : `${s.protein} g protein`,
    targets: w < 1 ? `Starts ${fieldDate(s.start)}` : `Week ${Math.min(w, n)} of ${n}`,
    habits: t.habits ? `${c.habits.length} ${c.habits.length === 1 ? 'habit' : 'habits'}` : 'Off',
    appearance: appearanceText(),
  };
}

/** The Settings hub. */
function Hub(): ReactNode {
  const v = values(),
    c = cfg();
  return (
    <>
      <SettingsBar />
      {account ? (
        <section className="group acct" aria-label="Your account">
          <span className="av" aria-hidden="true">
            {/^[a-z0-9]/i.test(account) ? account.slice(0, 1).toUpperCase() : ''}
          </span>
          <span className="lbl">
            <b className="clip">{account}</b>
            <SyncLine />
          </span>
        </section>
      ) : null}
      <Group id="st-plan" title="Your plan">
        <PageRow k="track" icon={<Sliders />} value={v.track} />
        <PageRow k="schedule" icon={<Clock />} value={v.schedule} />
        <PageRow k="workouts" icon={<Dumbbell />} value={v.workouts} />
        <PageRow k="meals" icon={<Utensils />} value={v.meals} />
        {/* Phase I: a "Meal preferences" row (avoid list, quick weekdays, pinned favourites) goes here. */}
        <PageRow k="targets" icon={<Target />} value={v.targets} />
        {/* Phase K: a "Goals" row (each area ongoing or dated) goes here. */}
        <PageRow k="habits" icon={<Repeat />} value={v.habits} />
      </Group>
      <Group id="st-app" title="App">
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
        {/* Phase J: the "Seasonal fun" switch goes here. */}
      </Group>
      <Group id="st-data" title="Your data">
        <PageRow k="data" icon={<Download />} />
        <PageRow k="privacy" icon={<Shield />} />
        {c.copy.guide.length ? <PageRow k="guide" icon={<Book />} /> : null}
      </Group>
      <Group id="st-out">
        <RowBtn
          title="Sign out"
          bad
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
    case 'targets':
      return <Targets />;
    case 'schedule':
      return <Schedule />;
    case 'workouts':
      return <Workouts />;
    case 'programme':
      return <Programme />;
    case 'meals':
      return <Meals />;
    case 'habits':
      return <Look />;
    case 'track':
      return <Track />;
    case 'data':
      return <Data />;
    case 'guide':
      return <Guide />;
    case 'privacy':
      return <Privacy />;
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
    default:
      return <Hub />;
  }
}
