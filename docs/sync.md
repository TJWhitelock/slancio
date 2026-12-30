# Sync

The phone keeps a full copy of the person's documents, so the app works with no signal. Changes are sent to the
account in the background. Code: `src/app/lib/journal.ts`, `src/app/lib/sync.ts`, `src/app/lib/base.ts`,
`src/shared/model/merge.ts`, `src/shared/model/planmerge.ts`, and the `PUT` route in `src/worker/api.ts`.

## What the phone remembers (journal)

| | |
|---|---|
| `pending` | Documents changed here and not yet saved to the account |
| `dirty` | For a month: which days changed here. For `cfg`: `plan` (any change), `recipes` (only saved recipes and Logged before), or `*` (a reset or a brand-new plan). For `body`: the whole document (`*`) |
| `sv` | The server version each document was last seen at |
| `gen` | A counter per document, so a save that finishes after a newer edit does not mark it as sent |
| `base-cfg` | The plan as the account last had it, with its version: set on a clean load, after a merge, and after a save (from what was sent). It goes on a reset, and first when storage is full |

All but `gen` are kept in storage and survive a reload.

## Saving

1. A change calls `save(name, day)`. The journal marks it, and a save is scheduled 1.2 seconds later so a burst of
   taps becomes one request.
2. Nothing is sent until the server has said who is signed in during this visit.
3. Each document is sent as `{ data, base }`, where `base` is the server version it was based on (0 for a new
   document), with the header `X-Slancio-Account`. A save without `base` is refused.
4. The server cleans the data and compares `base` with the stored version:
   - **Same:** it saves, sets a new version from its own clock (`max(now, old + 1)`), and returns it.
   - **Different:** another device saved first. It returns `409` with its copy and changes nothing.
5. On `409` the phone merges: for a month, the days changed on this phone are kept and every other day comes from
   the server. The merged copy is sent on the next pass, based on the server's version. If it comes out exactly as
   the server's copy, nothing is sent.

## Merging the plan

The plan is merged field by field against `base-cfg`, the copy both devices started from (review item 29). Fields go
in groups that one tap writes together. A group changed on one device only takes that device's version. A group
changed on both uses its own rule:

| Group | Changed on both |
|---|---|
| Allergies and foods left out, subjects, busy weeks, saved routes | Merged as sets: anything added on either device is kept, anything removed on one is removed. A route (or subject) changed on both keeps this phone's, named |
| Habits, study plans (with their topics, hours needed and monthly targets) | Merged by id: each item from the device that changed it, the same item changed on both from this phone (named). An edit beats a delete, and the person is told. Over the limit (50 habits, 6 study plans), this phone's come first, then the other device's, and any that don't fit are named |
| Goals | Area by area (training, study, following training's dates), ignoring the day a goal was set or its card shown: an area changed on one device takes that device's; changed on both, this phone's (named), with the other device's past goals kept |
| The trainer's notes, the physio's exercises, saved recipes | Their own merges, as before |
| Targets (with the Recipes switches); programme (split, workouts, their order, days, home kit); cardio plan; weigh-ins (with their row); What you track (with the set-up and macros by meal); diet (with whether it was chosen); Appearance; name; and every other setting on its own | This phone's version is kept, and the person is told which |

Parts that go together follow each other:

- **The week.** Gym blocks are combined one by one, by id, wherever they are in the week, so a block is only ever on
  one day. A gym block changed on one device takes that device's day and time. When the programme's phone changed the
  training days, its days win, and what this phone loses is said by what it did: a workout moved to another day ("A
  workout you moved to another day here wasn't kept: your other device changed the training days.") or a gym time
  changed ("A gym time you moved here wasn't kept: your other device changed the training days."); a workout deleted
  here says nothing, as with any edit beating a delete. The other way round, the other device's change is named with
  "Your times in Your day from your other device weren't kept." Without a change of training days, a workout moved to
  another day (Move workout › Every week) beats a time changed where it was ("A gym time you moved here wasn't kept:
  your other device moved that workout to another day."); anything else changed on both keeps this phone's (named).
  When this phone's programme is kept over the other device's, its gym blocks are used. Every other block is combined
  weekday by weekday, by id. Each sentence has its plural ("Gym times you moved here weren't kept: …").
- **Study blocks.** When the same study plan was changed on both devices, the study blocks set-up placed for that plan
  come from this phone; blocks for the other plans are combined as usual.
- **Programme and cardio plan.** A cardio plan changed on both devices keeps this phone's programme too (a goal plan
  started on the other device switches the split and keeps the old one in its cardio plan). A programme kept from
  this phone over the other device's keeps its cardio plan, and drops a weight accepted only on the other device, so
  its card can come back.

The person sees "Combined with changes from your other device.", then, in the words the screens use, what was changed
on both and kept from this phone ("Your targets were changed on both; this phone's were kept."), and what the other
device changed but wasn't kept because it goes with a part kept from this phone ("Your programme and times in Your day
from your other device weren't kept."). The programme, targets, diet, study plans and habits are named first. A habit
or study plan removed here but kept, and one that didn't fit, are said too. Each pass shows one toast, so another
document's message never replaces these words. The dated history stays the server's, with the merged plan recorded as
a change from today, so no day gone by is judged again. A history past its budget is compacted straight after.

A reset or a brand-new plan (`*`) still replaces the server's whole plan: only saved recipes, which a reset keeps, are
combined. Once the reset is saved, a change made while it was being sent is a part of the plan again. A plan with no
`base-cfg` (no room in storage) is kept from this phone, with the goals, trainer's notes, physio's exercises and saved
recipes merged as before. Either way the person is told. The body log is kept whole from this phone too.

## Loading

On start-up, when the phone comes back online, and when the app comes back to the front, the phone loads every document. If the signed-in email is
different from the one the phone's copy belongs to, the copy is removed before anything is shown. Documents not
changed here are replaced with the server's copy; changed ones are merged. A document that was on the server before
and has gone was deleted on another device, so it is removed here too.

At start-up the app shows "Loading your account…" until the server answers, because the copy on the phone may belong
to whoever used it last. It shows the phone's copy only when the phone is offline, or the server hasn't started
answering within 10 seconds (or finished within 30 more). A copy with no recorded owner is removed at start-up. Set-up is offered only once the server confirms the account has no plan; otherwise
the app says it can't reach the account yet.

## When things go wrong

| Situation | What the person sees | What happens |
|---|---|---|
| No signal | "Offline" | Changes wait; retries back off from 5 seconds to 5 minutes |
| Server answers with a problem | "Not saving" | The error is logged on the phone; same retries |
| Sign-in expired | A sign-in banner | Nothing is sent until they sign in again |
| Save is for a different account | Nothing | The phone checks who is signed in, and drops the old copy if it changed |
| Another device keeps saving first | A toast each time it is combined | From the third clash in a row, the next try waits 5 seconds, doubling up to 5 minutes |
| A plan too large to save | "That change was too large to save to your account." | Its history is compacted harder (to a third of its budget) and it is tried once more before it is given up |
| No server confirmation for 14 days | "Can't reach your account yet" until the server answers | The phone's copy is removed, unless it holds unsaved changes |

## Deleting

Deleting everything erases the documents on the server at once (owner, 21 Dec: it can't be undone), with the person's
reminders and Friends profile, and the phone stays signed in: its copy goes and it reloads into set-up. Code:
`src/worker/gen.ts`.

Each delete gives the account a new name: the same email with the case of some letters changed. The phone
keeps the name it was given and sends it with every save. A save with an older name (a phone that hasn't loaded since)
is refused as "wrong account", so the phone loads again, sees a different name, drops its copy (unsaved changes
included) and reloads. So no phone can bring deleted data back.
The writes themselves check the count too, so a save can't land just after a delete. A load reads the count before the
documents, so a delete landing while it reads leaves the phone with the name from before (its saves are
refused and it loads again), never the old documents under the new name.

Known limit of the name. Only the case of the letters a–z can change (the last 24 of them in the address), so the
names come round again: for an address with n such letters, the name after 2^n − 1 more deletes is the
same as before (n = 8 gives 255; an address whose only letters are its two-letter ending gives 3). A phone that last
loaded exactly that many deletes ago would be taken as up to date. An address with fewer than two letters
a–z gets no protection: its name never changes. Every address on the open internet has at least the two letters of its
ending, and an address with characters outside Latin-1 can't be sent in the account header by any app version. This is
kept as it is on purpose. The app keeps whatever name the server sends and
compares it exactly, so another mark (a suffix, say) would also tell them apart; but it shows the name ("Signed in as
…"), sends it back in the header that the server, the reminder routes included, checks against the email, and cuts it at
254 characters. A mark other than case would show in the app, need that check to strip it, and could be cut off
on a long address. Case changes none of that.

## Your weekly card (Social, stage 2)

Once "What I share" has been saved, the phone builds a small card of the week from its own copy (`src/app/lib/sharecard.ts`,
with the dated readers, so a change to the plan never changes a day gone by) and sends it to `PUT /api/social/card` with
the account name, like a save. It is sent only when it has changed: after each load, a moment after a change made here,
when the app comes back to the front, when the week turns, and when the switches change. A phone whose copy is from
before a delete is refused, as for a save. Nothing about the card is kept on the phone.
