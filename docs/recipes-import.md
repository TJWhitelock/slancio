# Recipe import

The code that loads the kitchen's recipes into the app's database. The recipes are never in this repo: the database
has a copy per environment, and the app reads only the copy that is live (`docs/data-model.md`, Recipes). Until the
first import in an environment, the app there shows no recipes. A test fails if anything that looks like real recipe
content is committed (`test/server/no-recipe-content.test.ts`).

## Where the code lives

| File | What it does |
|---|---|
| `scripts/recipe-import.ts` | The import. `--check <file>` checks a file only (no database, no settings); `<file>` checks it, imports it and makes it live; `--switch-back` makes the previous import live again |
| `scripts/octopus-recipe-import.sh` | The wrapper an Octopus Deploy runbook runs: it reads the settings and gives them to the import command alone |
| `scripts/verify-provenance.sh` | Held in Octopus, not in the package: checks the `slancio` package was attested by `release.yml` on main, then runs the wrapper from that checked copy (also used for the deploy) |
| `src/shared/recipes/exportcheck.ts` | The checks on the export file (`checkExport`) and the field lists |
| `src/shared/recipes/scale.ts`, `render.ts` | The app's scaler and renderer, which the check runs again on every recipe |
| `src/worker/recipesdb.ts` | The recipe tables, shared with the Worker so both make the same ones (also in `schema.sql`) |
| `.github/workflows/release.yml` | Builds the `slancio` release package, which carries the two scripts, `src/shared` and `src/worker/recipesdb.ts` |

## The export file

A JSON file written by the kitchen repo's tools. Its top-level fields are exactly:

| Field | What |
|---|---|
| `export_format` | `1` (`EXPORT_FORMAT`) |
| `recipe_format` | `2` (`RECIPE_FORMAT`) |
| `tool_version` | The kitchen tools' version: only `"15"` is accepted (`TOOL_VERSION`), the version the app's scaler and words match exactly |
| `cofid_file`, `cofid_sha256` | The food data file the kitchen used, and its sha256 |
| `credit` | The credit line |
| `count` | The number of recipes |
| `recipes` | 1 to 1200 entries (`MAX_RECIPES`) |

Each entry has `code`, `row` (the search row), `body` (the recipe page), `sizes`, and optionally `sizes_nofloor` (the
sizes with the protein floor at 0, which Moderate protein ranks with). The allowed fields inside `row` and `body` are
listed in `exportcheck.ts`.

## The checks

The import refuses the whole file on any problem, and then writes nothing. It refuses:

- any missing or extra field, and any length, value or number outside its allowed range;
- an export from any tool version but `15`;
- an entry without `tags` ("Also leave out") on its row and page, or with tags outside `pork`, `beef`, `alcohol`,
  `allium`, out of that order, or different between the two;
- an entry without `cuisine`, `family` and `fuel` on its row and page (`fuel` is `null` when the recipe isn't for
  before training), with a value off the kitchen's lists (`src/shared/recipes/browse.ts`), different between the two,
  a family that isn't one of its meal's, a snack band on anything but a `pre-training` snack, a `pre-training` snack
  with no band, or the meal band (`meal-3-4h`) on a snack;
- an entry without `main_protein` on its search row (only there, not on the page), or with a value that isn't one of
  the kitchen's keys (`PROTEINS` in `src/shared/recipes/browse.ts`) or `null` (none stands out);
- a code over 16 characters, one that fails the app's id rule, one used twice, or one that is a Worker route name
  (`status`, `search`);
- `<` or `>`, or a control character, in any text;
- equipment outside the app's six (the kitchen's `['none']` is stored as `[]`);
- an allergen outside the app's 14 (`src/shared/model/prefs.ts`);
- a banned food (grapefruit, cranberry juice, kelp, sea moss, liquorice, potassium salt substitutes);
- a size over 2.00 g salt;
- any size, nutrition figure, measure or limit the app's own scaler works out differently, or a size that doesn't
  render for every portion (and the same for `sizes_nofloor`, with the floor at 0);
- a file over 64 MiB (room for well over 1,200 recipes written compact), or a recipe whose statement would be over D1's 100 KB.

## Size

An import takes up to 1,200 recipes (`MAX_RECIPES`). In every test run, `test/server/recipes-load.test.ts` imports
1,000 made-up recipes and times six dinner searches (dinner is the largest list): the plain list, Moderate protein,
two nutrient filters, Lower saturated fat with words, four cuisines picked, and the second page with 50 opened codes.
Each is measured warm (the median of 31 runs after 40, so not a cold start) as CPU time, with a stand-in for reading
D1's rows. Every run holds, on any machine, that each search on the slim sizes gives the same answer as on the full
sizes and takes at most half their time, both measured in the same run. A CI runner isn't Cloudflare's hardware, so no
fixed number of milliseconds is held there; `SLANCIO_LOAD=1` prints the figures and also holds each search to 8 ms
(against the Workers free plan's 10 ms), for a run on a known machine. Going past 1,200 needs another performance
step first (for example, narrowing in the database before the Worker reads each row), measured on the live Worker
with a real import.

## Writing, and the two kept imports

The import writes every recipe under a new import id marked `loading`. If any write fails, it removes what it wrote
and the live recipes stay as they were. Once every recipe is there it marks the import `ready`, then makes it live
with one update of the one-row `recipe_live` pointer, so the app sees all of the old recipes or all of the new, never a
mix. It keeps the new import and the one that was live before it, and removes any other. `--switch-back` makes the
other kept import live with the same one update; running it again goes forward to the newer one.

An import written by the release with Cook with (#159, 25 Dec 2026; Cook with was removed on 26 Dec) also has each
recipe's shop names (`shops`) in its search row. The Worker ignores them, so such an import is served as any other and
nothing needs re-importing; the next import simply leaves them out.

## Settings it reads

The import talks to D1 through Cloudflare's HTTP API, using `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and
`SLANCIO_D1_ID`, and never prints them. The wrapper reads these Octopus variables by name (their values are never in
this repo): `Slancio.Target` (`staging` or `production`), `Slancio.D1Id`, `Cloudflare.AccountId`,
`Slancio.RecipeImportToken` (a D1-only token, never the deploy token), `Slancio.RecipeSwitchBack` (`true` runs
`--switch-back` instead of importing) and `Octopus.Action.Package[slancio-recipes].ExtractedPath` (where the export
package was unpacked). It prints the export file's sha256 and checks the file with no settings before it reads the
token.
