# Data model

Each person has up to 62 documents in the D1 table `docs (user, name, t, data)`. `t` is the version the server gave
the document; `data` is JSON. Types are in `src/shared/model/types.ts` and every field is cleaned by
`src/shared/model/validate.ts`, on the phone and again on the server.

| Name | Holds | Size |
|---|---|---|
| `cfg` | The plan: settings and targets, the weekly schedule, workouts, habits | about 6 KB for the starter plan; 12 KB for a fully filled-in plan |
| `body` | Measurements (waist, hips, chest, upper arm, thigh) | grows slowly, by one short entry per measurement |
| `m-YYYY-MM` | One month of days, keyed by date (`2026-11-21`) | up to about 80 KB for a heavily used month |

A document may not be larger than 256 KB (`MAX_DOC_BYTES`).

Deleting everything erases the documents at once. `gens (user, gen)` counts each person's deletes
(`src/worker/gen.ts`). The Worker makes it on first use, as it does `push`, so a deploy needs no manual step.

## Social (stage 1)

Four more tables, made by the Worker on first use (`src/worker/socialdb.ts`). The first three are keyed on the
signed-in email in lower case like the documents; `held_handles` holds no email. None of it is in the documents.

| Table | Holds |
|---|---|
| `profiles (user, handle, name, fold, created)` | The @handle (unique) and the display name (and `fold`, the name in lower case for search) |
| `follows (follower, followee, status, created)` | Who asked to follow whom (`pending`) or was approved (`approved`) |
| `blocks (blocker, blocked, ref)` | Who has blocked whom. A block ends any follow either way. It stays if the blocked person deletes (it is the blocker's), so they are still blocked if they come back; `ref` is a random id that lets the blocker lift a block on someone who has left without naming them |
| `held_handles (handle, owner, at)` | A handle someone let go (changed, or removed with their profile) and when, held for 30 days so nobody else can take it; only the last one each person let go. `owner` is an unsalted SHA-256 of the person's key (not the email itself, but not anonymous to anyone who can read the database and guess the email), so only they can take it back |

Deleting removes the profile at once, with their card and switches, every follow to or from them and every block they
made (blocks others placed on them stay), and holds the handle. The scheduled run lets holds go after 30 days.

## Social (stage 2): what you share

Two more tables, made on first use like the others (`src/worker/socialdb.ts`; read and written in `src/worker/cards.ts`).
Again nothing is in the documents.

| Table | Holds |
|---|---|
| `shares (user, workouts, tops, target, names, updated)` | The switches on "What I share", once saved (no row: nothing is shared) |
| `cards (user, week, data, updated)` | The weekly card the person's own app last sent (`src/shared/social.ts` `Card`, at most 2 KB): the week's Monday, and only the areas switched on |

A card from another week shows nothing, and the 15-minute run erases cards from before this week; every read filters
it again by the switches as they are now. Routes: `GET` and
`PUT /api/social/share`, `PUT /api/social/card` (its own budget, 20 a minute) and the card on
`GET /api/social/p/:handle` once you follow them.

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

## Shopping lists

Four more tables, made on first use as a group of their own (`src/worker/listsdb.ts`; routes in `src/worker/lists.ts`, the rules
shared with the app in `src/shared/lists.ts`). Not in the documents: a list belongs to everyone on it.

| Table | Holds |
|---|---|
| `lists (id, owner, name, created, ver, floor)` | A list: a random id, who made it, its name (at most 40 characters), and `ver`, which every batch of changes moves on by one. `floor` is the ver up to which deleted items have been let go |
| `list_members (list, user, status, invited_by, created, sent)` | Everyone on a list, its owner included (`member`), invites waiting (`invited`), and invites declined (`declined`, shown to the owner until they invite again or dismiss it); at most 6 a list; 20 lists a person can make or be on, and 20 invites waiting. `sent` holds the last 8 batch ids taken from that person, so a batch sent again changes nothing |
| `list_items (list, id, text, note, ticked, by, added, ver, deleted, at)` | An item (its id made on the phone): what to get and its note or amount (120 characters each), whether it is ticked, who added it (NULL once they delete their data), when it was added (its place in the list: one list in the order added, not sections by type) and last changed (`ver`), and whether it is deleted; at most 300 not deleted a list |
| `list_gone (user, list, name, why, at)` | Why a list went for someone who was on it: taken off (`removed`) or the list deleted (`deleted`), with its name then, so their phone can say which. Kept 14 days; never for leaving or a block, and nobody who was never on the list learns it existed |

A deleted list takes its members and items with it (a trigger). Each batch of changes (at most 25) is applied in order
in one transaction, each field going to the last write; an edit or an untick brings back a deleted item, and a delete only
goes through if nobody changed the item since the person deleting saw it. Clear ticked names the ticked items the phone
could see, each with the ver it saw, on the same rule. Only people on a list can read or change it;
anyone else, or someone across a block with its owner, gets "not found". A list is shared only with someone the owner
follows or who follows them (approved). A block takes the blocked person off the blocker's own lists and drops any
invite of theirs to a list the blocker is on; the blocker comes off any other list the blocked person is on. Deleted items are
kept 14 days (the 15-minute run), so phones that were offline hear they went; a phone further behind reads the whole
list. Deleting everything removes the person's lists (for everyone on them), their places and invites on others' lists,
and their name on items they added there. Routes: see the top of `src/worker/lists.ts`.

## Recipes

The kitchen's recipes, the same for everyone (`src/worker/recipesdb.ts`; read in `src/worker/recipes.ts`). Nobody's
data: written only by the import job (`scripts/recipe-import.ts`, see `docs/recipes-import.md`), never by the app.

| Table | Holds |
|---|---|
| `recipe_imports (id, state, created, n)` | One row per import: `loading` while its recipes are written, `ready` once all `n` are there. The last two are kept |
| `recipe_live (one, import_id)` | A single row naming the live import (none until the first). One UPDATE of it makes an import live |
| `recipes (import_id, code, meal, diet, name, summary, body, sizes, sizes_nofloor, slim, slim_nofloor)` | One row per recipe per import: the search row (`summary`), the recipe page (`body`) and its sizes, as JSON the import checked; `slim` and `slim_nofloor` are the sizes cut down to what the search reads (`src/shared/recipes/slim.ts`) |

Routes: `GET /api/recipes/status`, `POST /api/recipes/search` (a JSON body, so the search is never in an address or a
log; one meal at a time, `filters.meal` being required; with `offset`, a page of 20 from it; `seen`, the codes of recipes opened on the phone, puts them after the rest of
their band) and `GET /api/recipes/:code`. Each reads the live import through the pointer in the same statement.

## After a wipe

The Worker makes its tables with `CREATE TABLE IF NOT EXISTS` and never changes a table that is already there, so a
release that changes a table needs the database wiped first. The Worker checks the #166 wipe itself
(`src/worker/schemacheck.ts`): on a Friends profile table with `until` or `findable`, it answers every signed-in
request but Delete all my data (which only erases) with 503 and logs the reason "old schema". If the check itself
can't be made (a D1 error), it serves as usual and asks again. After any wipe, once the new release is on the
database, run these five in the D1 console, on each database:

```sql
-- no kept and no oneoff; 25 tables (D1's own _cf_ tables aside) once the app has been used and recipes imported:
SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name;
-- no until and no findable:
SELECT name FROM pragma_table_info('profiles');
-- no endonly (Plan by went in #195; on a database made before it, drop it with
-- ALTER TABLE remind_stamp DROP COLUMN endonly;):
SELECT name FROM pragma_table_info('remind_stamp');
-- no protein (the protein share went in batch J; on a database made before it, drop it with
-- ALTER TABLE shares DROP COLUMN protein;):
SELECT name FROM pragma_table_info('shares');
-- 0:
SELECT COUNT(*) FROM docs WHERE name = 'cfg' AND json_valid(data) AND json_type(data, '$.settings.health') IS NOT NULL;
```

The 25 are `blocks`, `cards`, `comments`, `docs`, `follows`, `gens`, `held_handles`, `kudos`, `list_gone`,
`list_items`, `list_members`, `lists`, `pics`, `posts`, `posts_gone`, `profiles`, `push`, `recipe_imports`, `recipe_live`, `recipes`,
`remind`, `remind_stamp`, `sent`, `shares` and `social_seen`. D1 Time Travel can still bring back the data from before the wipe for as long as it keeps
history, so never restore a database to a point before its wipe.

## A day

| Field | Meaning |
|---|---|
| `t` | Schedule blocks ticked, by block id, with the minutes, kind and label at the time |
| `extra` | Things added for this day only (or study moved here: `from` and `src` say where from) |
| `skip` | Blocks skipped today, or moved (`to` is the day it moved to) |
| `meals` | Meals eaten or ticked, by slot |
| `food`, `mfp` | Extra food, and totals copied from MyFitnessPal (these replace the estimates) |
| `gym` | The session chosen (`choice`: a workout key, `pilates` for the class, or `none` for a rest day), `done`, and each set's weight `w`, reps done `r`, or planned reps `pr`; `swap`: that day's swaps, by library id |
| `off`, `period`, `w`, `brisk`, `hab` | Day off, period, weight in kg, brisk minutes, habits ticked |

Stored field names are short and some are historical (`pilates` is the class, whatever it is called;
and the `plantracker:` storage prefix). They are kept so data already on phones still loads. In code they are reached through named constants (`CLASS_ID`, `LS`) and descriptive functions.

## Files

Spreadsheets (CSV) and the week as a calendar file can be downloaded. There is no backup or profile file to load
(owner, 21 Dec): the account is online and synced.
