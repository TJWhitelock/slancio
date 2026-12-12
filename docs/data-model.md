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
