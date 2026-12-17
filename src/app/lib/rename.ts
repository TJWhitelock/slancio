// One name everywhere (owner, 15 Dec): Settings → Your name changes the name Friends see too, with Undo. The plan's
// name is saved first and always; the Friends name follows when the plan name changed and there is a Friends profile.
import { socialName } from '../../shared/social.ts';
import { setName } from './changes/plan.ts';
import { cfg } from './docs.ts';
import { loadSocial, saveProfile, social } from './social.ts';
import { toast } from './ui.ts';

type Me = { handle: string; name: string } | null;
type Deps = {
  saveProfile: typeof saveProfile;
  /** The Friends profile as it is now (read again at Undo time). */
  me: () => Me;
  /** Whether Friends has answered in this visit, and a way to ask it. */
  loaded: () => boolean;
  load: () => Promise<void>;
  /** A later message (a Friends name that couldn't be put back). */
  say: (m: string) => void;
  /** How long to wait for Friends before giving up. */
  ms: number;
};
const real: Deps = {
  saveProfile,
  me: () => social.me,
  loaded: () => social.loaded,
  load: loadSocial,
  say: (m) => toast(m),
  ms: 10_000,
};

export type Renamed = {
  /** 'saved', 'none' (nothing to do on Friends), or why the Friends name wasn't changed (a whole message). */
  friends: 'saved' | 'none' | string;
  /** Puts both names back (Friends in the background, saying so if it can't); a message when it couldn't. */
  undo: () => string | undefined;
};

const NOT = 'Friends name not changed';
const within = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((ok) => setTimeout(ok, ms, null))]);

export async function renameAll(first: string, last: string, d: Deps = real): Promise<Renamed> {
  const s = cfg().settings,
    was = { first: s.name ?? '', last: s.lastName ?? '' };
  setName(first, last);
  const now = { first: s.name ?? '', last: s.lastName ?? '' },
    // As the server will store it (no invisible characters, 40 at most); null when it can't be a display name.
    full = socialName([now.first, now.last].filter(Boolean).join(' '));
  let friends: Renamed['friends'] = 'none',
    before: Me = null;
  // Only when the name was changed: an unchanged Save never overwrites a Friends name chosen there (review 3).
  if (full && (was.first !== now.first || was.last !== now.last)) {
    if (!d.loaded()) await within(d.load(), d.ms);
    before = d.me();
    if (!before) friends = d.loaded() ? 'none' : `${NOT}: no connection`;
    else if (before.name !== full) {
      const r = await within(d.saveProfile(before.handle, full), d.ms);
      friends = r === true ? 'saved' : r ? `${NOT}: ${r}` : r === null ? `${NOT}: no connection` : NOT;
    }
  }
  const undo = (): string | undefined => {
    const c = cfg().settings;
    if ((c.name ?? '') !== now.first || (c.lastName ?? '') !== now.last)
      return "It has changed since, so it wasn't put back";
    setName(was.first, was.last);
    // Friends only if its name is still the one just given, under its handle as it is now (review 1).
    const cur = d.me();
    if (friends === 'saved' && before && cur && cur.name === full)
      void within(d.saveProfile(cur.handle, before.name), d.ms).then((r) => {
        if (r !== true) d.say(`Friends name not put back${r ? `: ${r}` : ''}`);
      });
    return undefined;
  };
  return { friends, undo };
}
