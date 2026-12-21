# Importing recipes

The kitchen's recipes live in the private kitchen repo. They reach the app only through this import, never through
this public repo: the app's database has a copy per environment, and the app reads only the copy that is live
(`docs/data-model.md`, Recipes).

## How the pieces fit

1. **The kitchen repo's CI** checks the recipes, writes `export.json` and publishes it to Octopus Deploy as the package
   `slancio-recipes`. (That step is in the kitchen repo's own pull request.)
2. **This repo's release package** (`slancio`, built by `.github/workflows/release.yml`) carries the import:
   `scripts/recipe-import.ts`, its runbook wrapper `scripts/octopus-recipe-import.sh`, and the shared code they run
   (`src/shared`, `src/worker/recipesdb.ts`).
3. **The Octopus runbook "Import recipes"** runs the wrapper in one environment, with that environment's own D1-only
   token.

The import refuses the whole file on any problem (wrong or missing fields, an export from any kitchen tool version
but the one the app's scaler matches (13, `TOOL_VERSION` in `src/shared/recipes/exportcheck.ts`), a code over 16
characters, `<` or `>`, an unknown allergen, a banned food, a size over 2.00 g salt, or any size the app's own scaler
works out differently). When the kitchen's tool version goes up, the app's scaler is brought up to it first.
Then nothing is written. Otherwise it writes every recipe under a new import, makes it live with one switch, and keeps
the previous import so you can go back to it. If anything goes wrong on the way, the live recipes stay as they were.
Until the first import in an environment, the app there shows no recipes at all.

## Octopus variables

All in the Slancio project, each scoped to its environment. Only the names are written here: the values live only in
Octopus.

| Name | What | Sensitive |
|---|---|---|
| `Slancio.Target` | `staging` or `production` (already there for deploys) | No |
| `Slancio.D1Id` | That environment's database id (already there for deploys) | Yes |
| `Cloudflare.AccountId` | Your Cloudflare account id (already there for deploys) | No |
| `Slancio.RecipeImportToken` | That environment's D1-only token (below). Never the deploy token | Yes |
| `Slancio.RecipeSwitchBack` | `false`; prompted, so you can set it to `true` when you run the runbook | No |

The wrapper also reads `Octopus.Action.Package[slancio-recipes].ExtractedPath`, which Octopus sets itself.

## One-time set-up (the owner)

### 1. A D1-only Cloudflare token for each environment

Do this twice, once for staging and once for production, so each environment has its own token:

1. In the Cloudflare dashboard, open **My Profile → API Tokens → Create Token**, and choose **Create Custom Token**.
2. Name it after its environment, for example "Slancio recipe import (staging)".
3. Under **Permissions**, add exactly one: **Account → D1 → Edit**. Nothing else: no Workers, no other services.
4. Under **Account Resources**, include only your own account.
5. Optionally, under **Client IP Address Filtering**, allow only your Octopus workers' addresses, and set an end date
   under **TTL** so it has to be renewed.
6. Create it, copy the token once, and put it straight into Octopus (step 2). Don't save it anywhere else.

Cloudflare can't limit a D1 token to a single database: it can edit every D1 database in the account. That is why it
is kept apart from the deploy token, held only in Octopus as a sensitive value, and given only to the import command.

### 2. The variables

In Octopus, open the Slancio project's **Variables** and add:

- `Slancio.RecipeImportToken`: change its type to **Sensitive**, then add the staging token scoped to Staging and the
  production token scoped to Production.
- `Slancio.RecipeSwitchBack`: the value `false`. Open its **Prompt** settings, tick "Prompt for value", and label it
  "Go back to the previous import instead?".

`Slancio.Target`, `Slancio.D1Id` and `Cloudflare.AccountId` are already there from the deploy set-up.

### 3. The runbook

In the Slancio project, open **Runbooks → Add Runbook**, name it "Import recipes", then in its **Process**:

1. Add a **Run a Script** step named "Import recipes".
2. Script source: **Script file inside a package**. Package feed: the built-in feed. Package ID: `slancio`. Script
   file name: `scripts/octopus-recipe-import.sh`.
3. Under **Referenced Packages**, add the package `slancio-recipes` from the built-in feed, with the name
   `slancio-recipes` and **Extract package during deployment** ticked.
4. Run it on the same worker pool as the deploy (it needs Node 24, as the deploy does), for the Staging and Production
   environments.

## Running an import

1. Run "Import recipes" in **Staging**. Pick the `slancio` package version that is deployed to staging, and the
   `slancio-recipes` version you want. Leave "Go back to the previous import instead?" as `false`.
2. Read the log: it prints the export file's checksum (compare it with the kitchen repo's run that made it), then
   "Checked: N recipes", then "Imported N recipes as ..., now live". A refusal lists every problem and says the live
   recipes are unchanged.
3. Open the staging app and look at a few recipes.
4. Run it in **Production** with the same `slancio-recipes` version.

Run one import at a time in an environment.

### Going back

Run "Import recipes" in that environment with "Go back to the previous import instead?" set to `true`. It makes the
previous import live again at once. Both stay kept: running it again goes forward to the newer one. The next import
keeps itself and whichever was live, and removes the other.

### Checking an export on your own machine

To check a private export before it goes anywhere, keep it outside this repo and run:

```sh
node --no-warnings scripts/recipe-import.ts --check /path/outside/the/repo/export.json
```

This needs no settings and touches no database. Never copy an export, or any real recipe, into this repo: a test
fails if anything that looks like real recipe content is committed (`test/server/no-recipe-content.test.ts`).

## Renewing or replacing a token

Create the new token (step 1), replace the value of `Slancio.RecipeImportToken` for that environment in Octopus, run
an import or a switch back to check it works, then delete the old token in Cloudflare.
