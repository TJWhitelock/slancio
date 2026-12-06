# Sync

The phone keeps a full copy of the person's documents, so the app works with no signal. Changes are sent to the
account in the background. Code: `src/app/lib/journal.ts`, `src/app/lib/sync.ts`, `src/shared/model/merge.ts`,
and the `PUT` route in `src/worker/api.ts`.

## What the phone remembers (journal)

| | |
|---|---|
| `pending` | Documents changed here and not yet saved to the account |
| `dirty` | For a month: which days changed here. For `cfg` and `body`: the whole document (`*`) |
| `sv` | The server version each document was last seen at |
| `gen` | A counter per document, so a save that finishes after a newer edit does not mark it as sent |

All but `gen` are kept in storage and survive a reload.

## Saving

1. A change calls `save(name, day)`. The journal marks it, and a save is scheduled 1.2 seconds later so a burst of
   taps becomes one request.
2. Nothing is sent until the server has said who is signed in during this visit.
3. Each document is sent as `{ t, data, base }`, where `base` is the server version it was based on, with the
   header `X-Slancio-Account`.
4. The server cleans the data and compares `base` with the stored version:
   - **Same:** it saves, sets a new version from its own clock (`max(now, old + 1)`), and returns it.
   - **Different:** another device saved first. It returns `409` with its copy and changes nothing.
5. On `409` the phone merges: for a month, the days changed on this phone are kept and every other day comes from
   the server. For `cfg` and `body`, this phone's copy is kept and the person is told. The merged copy is sent on
   the next pass, based on the server's version.

## Loading

On start-up, when the phone comes back online, and when the app comes back to the front, the phone loads every document. If the signed-in email is
different from the one the phone's copy belongs to, the copy is removed before anything is shown. Documents not
changed here are replaced with the server's copy; changed ones are merged. A document that was on the server before
and has gone was deleted on another device, so it is removed here too.

At start-up the app shows "Loading your account…" until the server answers, because the copy on the phone may belong
to whoever used it last. It shows the phone's copy only when the phone is offline, or the server hasn't started
answering within 10 seconds (or finished within 30 more). A copy with no recorded owner is removed at start-up, and a
restored backup keeps its owner. Set-up is offered only once the server confirms the account has no plan; otherwise
the app says it can't reach the account yet.

## When things go wrong

| Situation | What the person sees | What happens |
|---|---|---|
| No signal | "Offline" | Changes wait; retries back off from 5 seconds to 5 minutes |
| Server answers with a problem | "Not saving" | The error is logged on the phone; same retries |
| Sign-in expired | A sign-in banner | Nothing is sent until they sign in again |
| Save is for a different account | Nothing | The phone checks who is signed in, and drops the old copy if it changed |
| No server confirmation for 14 days | "Can't reach your account yet" until the server answers | The phone's copy is removed, unless it holds unsaved changes |

The server keeps older app versions working: a save without `base` uses the old newest-stamp-wins rule, with the
stamp capped at 5 minutes ahead of the server clock.
