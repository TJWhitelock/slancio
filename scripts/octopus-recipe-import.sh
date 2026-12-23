#!/usr/bin/env bash
# Octopus Deploy's runbook "Import recipes" runs this to load the kitchen's recipes into one environment's database
# (docs/recipes-import.md). It travels inside the release package, so the steps are reviewed in pull requests like any
# other code, and Octopus only holds the settings. Octopus starts it through scripts/verify-provenance.sh, held in
# Octopus itself, which first checks that the package was built and attested by release.yml on main.
#
# Octopus variables it reads, by name; the values live only in Octopus, each scoped to one environment:
#   Slancio.Target              "staging" or "production"
#   Slancio.D1Id                that environment's database id (sensitive; the deploy reads it too)
#   Cloudflare.AccountId        your Cloudflare account id
#   Slancio.RecipeImportToken   that environment's D1-only token (sensitive): D1 Edit and nothing else. Never the
#                               deploy token.
#   Slancio.RecipeSwitchBack    "true" to make the previous import live again instead of importing (a prompted
#                               variable, "false" unless changed when the runbook is run)
#   Octopus.Action.Package[slancio-recipes].ExtractedPath
#                               where Octopus unpacked the kitchen's export package (Octopus sets this itself)
# get_octopusvariable is provided by Octopus. Values marked sensitive are hidden in Octopus's logs.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

target="$(get_octopusvariable "Slancio.Target")"
case "$target" in
  staging | production) ;;
  *) echo "Slancio.Target must be staging or production, not '$target'." >&2; exit 1 ;;
esac
switch_back="$(get_octopusvariable "Slancio.RecipeSwitchBack")"

if [ "$switch_back" = "true" ]; then
  echo "Making the previous recipe import live again in $target."
  args=(--switch-back)
else
  package="$(get_octopusvariable "Octopus.Action.Package[slancio-recipes].ExtractedPath")"
  file="$package/export.json"
  if [ ! -f "$file" ]; then
    echo "The slancio-recipes package has no export.json." >&2
    exit 1
  fi
  echo "Importing recipes into $target. Export file checksum (compare with the kitchen repo's run that made it):"
  sha256sum "$file"
  # Checked first with no settings at all: a bad file stops here, before the token is read.
  node --no-warnings scripts/recipe-import.ts --check "$file"
  args=("$file")
fi

d1_id="$(get_octopusvariable "Slancio.D1Id")"
account="$(get_octopusvariable "Cloudflare.AccountId")"
token="$(get_octopusvariable "Slancio.RecipeImportToken")"
# The token and ids go to the import command alone, not to the rest of this script.
CLOUDFLARE_API_TOKEN="$token" CLOUDFLARE_ACCOUNT_ID="$account" SLANCIO_D1_ID="$d1_id" \
  node --no-warnings scripts/recipe-import.ts "${args[@]}"
