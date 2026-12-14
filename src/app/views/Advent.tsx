// The Advent calendar (Phase J), kept thin until Phase L's "You" page: Today's small seasonal card, and the calendar
// page (doors, then a short game, then what is behind the door). Doors open by date only, never by how the plan is
// going; a missed door stays openable to the end of December, and an opened one can be played again. Nothing nags:
// the card shows only while today's door is still shut (and from 26 to 31 December only while doors are left to open),
// and "Seasonal fun" in Settings switches all of it off.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Game, GAME_NAMES, howTo } from '../components/Games.tsx';
import { NavBar } from '../components/NavBar.tsx';
import { RowBtn } from '../components/ui.tsx';
import * as A from '../lib/actions.ts';
import { festiveUnlocked, openAdventDoor, openedDoors, seasonalOn } from '../lib/rewards.ts';
import { adventDoors, adventYear, type Door, doorContent, londonDate, type Reward, seasonOn } from '../lib/seasons.ts';
import { back, dropDoor, go, showDoor, ui } from '../lib/ui.ts';
import { today } from '../../shared/model/dates.ts';
import { appearanceOf } from '../../shared/model/defaults.ts';
import { cfg } from '../lib/docs.ts';

/** Today's door (1 to 25) in December, by the London date. */
export const doorToday = (now: Date): number => Number(londonDate(now).slice(8, 10));

/** On Today, while it is Advent: one row that opens the calendar, and only while today's door is still shut. From 26
 *  to 31 December, a quiet row while doors are left to open (the owner's decision, J-int r1b #6); none from 1 January. */
/** The Advent row's words now, or null when there's nothing to open (also Today's notice line, 14 Dec). */
export function adventLine(now: Date): string | null {
  if (!seasonalOn() || ui.date !== today()) return null;
  const doors = openedDoors(now);
  if (!doors) return null;
  if (seasonOn(now) === 'advent') {
    const n = doorToday(now);
    return doors.includes(n) ? null : `Advent · door ${n} is ready`;
  }
  const left = (adventDoors(now, doors) ?? []).filter((d) => d.state === 'open').length;
  return left ? `${left} Advent ${left === 1 ? 'door' : 'doors'} still to open` : null;
}
export function AdventCard(): ReactNode {
  const title = adventLine(new Date());
  if (!title) return null;
  return (
    <div className="group seasonal">
      <RowBtn
        title={title}
        lead={
          <span className="emo" aria-hidden="true">
            🎄
          </span>
        }
        chevron
        opener="page-advent"
        onClick={() => go('more', 'advent')}
      />
    </div>
  );
}

const DOOR_WORDS = { locked: 'opens on', open: 'ready', opened: 'opened' } as const;
/** What an opened door has behind it, for its name on a screen reader ("Door 1, opened: Bird stamp"). */
function behind(r: Reward): string {
  switch (r.kind) {
    case 'stamp':
      return `${r.label} stamp`;
    case 'meal':
      return 'a festive meal idea';
    case 'fact':
      return 'a festive fun fact';
    case 'challenge':
      return 'a mini-challenge';
    case 'accent':
      return 'the festive accent colour';
    case 'treat':
      return 'Christmas Day’s treat';
  }
}

/** The calendar: 25 doors, then a door's game, then its reward. A door's game and reward have their own address and
 *  history entry (#today/advent/9, ui.door), so the phone's Back and the back chevron both go to the doors. */
export function AdventPage(): ReactNode {
  const now = new Date(),
    [stage, setStage] = useState<{ n: number; s: 'reward' } | null>(null),
    head = useRef<HTMLHeadingElement>(null);
  const shown = ui.door,
    showing = shown === null ? '' : `${shown}${stage?.n === shown ? stage.s : 'game'}`;
  // The reward puts the focus on its heading, so a screen reader starts there (the game's heading gets it on the way
  // in: ui.ts focusAfter).
  useEffect(() => {
    if (showing.endsWith('reward')) head.current?.focus({ preventScroll: true });
  }, [showing]);
  // A door that can't be played (still to come, the calendar shut, or Seasonal fun off) shows the doors, or what is
  // said instead: its address goes too, so the first Back leaves the calendar (J-int r2 nit 1).
  const playable =
    shown !== null &&
    seasonalOn() &&
    openedDoors(now) !== null &&
    (adventDoors(now, [])?.[shown - 1]?.state ?? 'locked') !== 'locked';
  useEffect(() => {
    if (shown !== null && !playable) dropDoor();
  });
  if (!seasonalOn())
    return (
      <>
        <NavBar title="Advent calendar" />
        <div className="callout">
          <p>Seasonal fun is switched off.</p>
          <button type="button" className="btn tonal sm" onClick={A.toggleSeasonal}>
            Switch it on
          </button>
        </div>
      </>
    );
  const doors = openedDoors(now),
    grid = adventDoors(now, doors ?? []);
  if (!grid || !doors)
    return (
      <>
        <NavBar title="Advent calendar" />
        <p className="hsub">
          {grid ? 'This calendar was saved by a newer version of Slancio.' : 'The calendar opens on 1 December.'}
        </p>
      </>
    );
  const year = adventYear(now),
    todayN = doorToday(now),
    // Only a door whose date has come (an address naming a later one shows the doors).
    at =
      shown !== null && grid[shown - 1] && grid[shown - 1]?.state !== 'locked'
        ? { n: shown, stage: stage?.n === shown ? stage.s : ('game' as const), was: grid[shown - 1]?.state }
        : null;
  if (at) {
    const door = doorContent(at.n, year);
    // The door opens after its game, whatever happened in it (or straight away, skipping the game).
    const reveal = (): void => {
      openAdventDoor(now, at.n);
      setStage({ n: at.n, s: 'reward' });
    };
    return (
      <>
        <NavBar title="Advent calendar" />
        <section className="tsec tight advent" aria-labelledby="adv-h">
          <div className="secth">
            <h2 id="adv-h" ref={head} tabIndex={-1}>
              {at.stage === 'game' ? `Door ${at.n} · ${GAME_NAMES[door.game]}` : `Door ${at.n}`}
            </h2>
          </div>
          {at.stage === 'game' ? (
            <>
              <p className="m0 hsub">{howTo(door.game, door.skin)}</p>
              <Game
                kind={door.game}
                skin={door.skin}
                seed={year * 100 + at.n}
                after={
                  <button type="button" className="btn" onClick={reveal}>
                    {at.was === 'opened' ? `See door ${at.n}` : `Open door ${at.n}`}
                  </button>
                }
                skip={
                  <button type="button" className="textbtn skip" onClick={reveal}>
                    Skip the game
                  </button>
                }
              />
            </>
          ) : (
            <>
              <RewardCard door={door} />
              {/* The same way back as the chevron and the phone's Back: to the doors. */}
              <button type="button" className="btn tonal" onClick={back}>
                Back to the calendar
              </button>
            </>
          )}
        </section>
      </>
    );
  }
  return (
    <>
      <NavBar title="Advent calendar" />
      <p className="hsub advent-intro">
        A door a day to Christmas. Missed one? It stays open until the end of December.
      </p>
      <div className="doors" role="group" aria-label="Doors">
        {grid.map((d) => (
          <button
            type="button"
            key={d.n}
            className={`door ${d.state}${d.n === todayN ? ' today' : ''}`}
            disabled={d.state === 'locked'}
            aria-label={`Door ${d.n}, ${DOOR_WORDS[d.state]}${
              d.state === 'locked'
                ? ` ${d.n} December`
                : d.state === 'opened'
                  ? `: ${behind(doorContent(d.n, year).reward)}`
                  : ''
            }`}
            // Back from the door's game or reward puts the focus here again (ui.ts focusAfter).
            data-opener={`door-${d.n}`}
            onClick={() => {
              setStage(null);
              showDoor(d.n);
            }}
          >
            <span aria-hidden="true">{d.state === 'opened' ? doorEmoji(doorContent(d.n, year).reward) : d.n}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** What an opened door shows in the grid. */
function doorEmoji(r: Reward): string {
  switch (r.kind) {
    case 'stamp':
    case 'treat':
      return r.emoji;
    case 'meal':
      return '🥧';
    case 'fact':
      return '💡';
    case 'challenge':
      return '✨';
    default:
      return '🎨';
  }
}

/** What is behind a door. Never a lesson: a stamp, a vegetarian meal idea, a bit of festive trivia, an optional
 *  mini-challenge, the festive accent, or Christmas Day's treat. */
function RewardCard({ door }: { door: Door }): ReactNode {
  const r = door.reward;
  const body = ((): { over: string; title: string; line?: string; small?: string; action?: ReactNode } => {
    switch (r.kind) {
      case 'stamp':
        return { over: 'A stamp', title: `${r.label} stamp`, small: 'It’s in your Logbook.' };
      case 'meal':
        return { over: 'A festive meal idea', title: r.title, small: 'Vegetarian.' };
      case 'fact':
        return { over: 'Festive fun fact', title: r.text };
      case 'challenge':
        return { over: 'A mini-challenge, if you fancy it', title: r.text };
      case 'accent': {
        const on = appearanceOf(cfg().settings.look, cfg().settings.matchPhone).accent === 'festive';
        return {
          over: 'Unlocked',
          title: r.label,
          line: 'Gold, for the season. It’s in Settings › Appearance.',
          action:
            festiveUnlocked() && !on ? (
              <button type="button" className="btn sm" onClick={A.pickFestive}>
                Use it now
              </button>
            ) : null,
        };
      }
      case 'treat':
        return { over: r.label, title: r.text, small: 'Your Christmas Day stamp is in your Logbook.' };
    }
  })();
  const emoji = r.kind === 'stamp' || r.kind === 'treat' ? r.emoji : doorEmoji(r);
  return (
    <div className="card reward" role="status">
      <span className="rwemo" aria-hidden="true">
        {emoji}
      </span>
      <p className="over">{body.over}</p>
      <p className="rwtitle">{body.title}</p>
      {body.line ? <p className="m0">{body.line}</p> : null}
      {body.small ? <small>{body.small}</small> : null}
      {body.action}
    </div>
  );
}
