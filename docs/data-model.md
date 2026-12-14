# Data model

Each person has up to 62 documents in the D1 table `docs (user, name, t, data)`. `t` is the version the server gave
the document; `data` is JSON. Types are in `src/shared/model/types.ts` and every field is cleaned by
`src/shared/model/validate.ts`, on the phone and again on the server.

| Name | Holds | Size |
|---|---|---|
| `cfg` | The plan: settings and targets, the weekly schedule, workouts, meal options, check-in cards, guide text | about 6 KB for the starter plan; 12 KB for a fully filled-in plan |
| `body` | Measurements, progress photo dates, blood results, dismissed cards | grows slowly, by one short entry per measurement, photo date or result |
| `m-YYYY-MM` | One month of days, keyed by date (`2026-11-21`) | up to about 80 KB for a heavily used month |

A document may not be larger than 256 KB (`MAX_DOC_BYTES`).

Deleting everything moves the documents to `kept (user, name, t, data, until)` for 7 days, hidden from the app, so they
can be restored; the scheduled run erases them after that. `gens (user, gen)` counts each person's deletes and
restores (`src/worker/gen.ts`). The Worker makes both tables on first use, as it does `push`, so a deploy needs no
manual step.

## Social (stage 1)

Four more tables, made by the Worker on first use (`src/worker/socialdb.ts`). The first three are keyed on the
signed-in email in lower case like the documents; `held_handles` holds no email. None of it is in the documents, so no document or format number changed and older app
versions are unaffected.

| Table | Holds |
|---|---|
| `profiles (user, handle, name, fold, findable, created, until)` | The @handle (unique), the display name (and `fold`, the name in lower case for search), `findable` (no longer used: since 13 Dec everyone can be found, and new rows say 1), and `until`: set while their deleted data is kept, hiding them from everyone |
| `follows (follower, followee, status, created)` | Who asked to follow whom (`pending`) or was approved (`approved`) |
| `blocks (blocker, blocked, ref)` | Who has blocked whom. A block ends any follow either way. It stays if the blocked person deletes (it is the blocker's), so they are still blocked if they come back; `ref` is a random id that lets the blocker lift a block on someone who has left without naming them |
| `held_handles (handle, owner, at)` | A handle someone let go (changed, or removed with their profile) and when, held for 30 days so nobody else can take it; only the last one each person let go. `owner` is an unsalted SHA-256 of the person's key (not the email itself, but not anonymous to anyone who can read the database and guess the email), so only they can take it back |

Deleting hides the profile until the kept copy runs out; Restore shows it again; deleting for good, erasing the kept
copy, the scheduled run after 7 days, or a delete with nothing to keep removes the profile, their card and switches,
every follow to or from them and every block they made (blocks others placed on them stay), and holds the handle. Any
delete removes the card at once; the switches come back with Restore. The scheduled run lets holds go after 30 days.

## Social (stage 2): what you share

Two more tables, made on first use like the others (`src/worker/socialdb.ts`; read and written in `src/worker/cards.ts`).
Again nothing is in the documents: no document or format number changed, and an older app simply never sends a card.

| Table | Holds |
|---|---|
| `shares (user, workouts, tops, target, names, protein, updated)` | The switches on "What I share", once saved (no row: nothing is shared) |
| `cards (user, week, data, updated)` | The weekly card the person's own app last sent (`src/shared/social.ts` `Card`, at most 2 KB): the week's Monday, and only the areas switched on |

A card from another week shows nothing; every read filters it again by the switches as they are now. Routes: `GET` and
`PUT /api/social/share`, `PUT /api/social/card` (its own budget, 20 a minute), `GET /api/social/cards` (the people you
follow) and the card on `GET /api/social/p/:handle` once you follow them.

## Social: profile pictures

One more table (`src/worker/socialdb.ts`; `src/worker/pics.ts`).

| Table | Holds |
|---|---|
| `pics (user, img, v)` | The person's picture: a small square JPEG (96 to 256 pixels, at most 24,000 bytes) made on their phone, with nothing in it but the picture, as base64; and `v`, a random version, so the address changes with the picture and says nothing about when it was set |

Anyone who may see the profile sees the picture (`GET /api/social/pic/:handle`); it goes with the profile.

## Social (stage 3): the feed, kudos and comments

Three more tables (`src/worker/socialdb.ts`; read and written in `src/worker/posts.ts`). Still nothing in the documents.

| Table | Holds |
|---|---|
| `posts (pid, owner, key, kind, d, data, created)` | A post made from the owner's card when their app sends it: a workout finished (`w`), the week's study target hit (`t`), or an exam sat or a plan finished (`x`). `pid` is a random public id; `key` stops the same thing being posted twice; `d` is its day. `created` orders the feed and ends the post after 8 weeks; it is never sent to anyone |
| `kudos (pid, giver, created)` | Who gave a post kudos (once each) |
| `comments (cid, pid, author, text, created)` | A comment: one paragraph, at most 280 characters, no links or @ (`src/shared/social.ts` `checkComment`); at most 200 that show on a post (a post's page shows the first 200) |
| `posts_gone (owner, key, created)` | A post its owner deleted: `key` is a SHA-256 of the owner and the post's key (so the note doesn't show the workout, plan or exam name or the day, though someone who guessed them could check), so sending the card again doesn't make it again; kept 8 weeks |

Every read goes through one gate (posts.ts `GATE`): the owner or an approved follower, no block either way, both
shown, the area switched on now, and less than 8 weeks old. Kudos and comments count only from the owner and their
approved followers, and never from someone blocked either way with the viewer. Routes: `GET /api/social/feed`
(`?before=<pid>` for the next page; `{ posts: [], anchor: false }` if that post can no longer be seen, and the app
tries the one before), `GET /api/social/post/:pid`, and `POST /api/social/kudos | comment | uncomment | unpost` (unpost: the owner deletes one post, with its kudos and
comments).
Deleting removes the person's posts with every kudos and comment on them, and their kudos and comments on anyone's
posts, and their deleted-post notes; the scheduled run ends posts and notes after 8 weeks.

## A day

| Field | Meaning |
|---|---|
| `t` | Schedule blocks ticked, by block id, with the minutes, kind and label at the time |
| `extra` | Things added for this day only (or study moved here: `from` and `src` say where from) |
| `skip` | Blocks skipped today, or moved (`to` is the day it moved to) |
| `meals`, `pick` | Meals eaten, and which planned option was chosen |
| `food`, `mfp` | Extra food, and totals copied from MyFitnessPal (these replace the estimates) |
| `gym` | The session chosen (`choice`: a workout key, `pilates` for the class, or `none` for a rest day), `done`, and each set's weight `w`, reps done `r`, or planned reps `pr` |
| `off`, `period`, `w`, `brisk`, `hab` | Day off, period, weight in kg, brisk minutes, habits ticked |

Stored field names are short and some are historical (`pilates` is the class, whatever it is called;
the `plantracker:` storage prefix and `plan-tracker` file tag). They are kept so existing data and backup files still
load. In code they are reached through named constants (`CLASS_ID`, `LS`) and descriptive functions.

## Files

- **Backup** (`app: "plan-tracker"`, `docs: {...}`): everything. Restoring it replaces everything.
- **Profile** (`kind: "setup"`): only `cfg`. Loading it replaces the plan and keeps every logged day.
