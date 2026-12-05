#!/bin/sh
# Installs the Dev Container command-line tool for CI from .github/devcontainer-cli/package-lock.json: exact
# versions, each checked against its recorded hash, with install scripts turned off. devcontainers/ci finds it
# already installed and uses it, instead of downloading whatever version is newest.
set -eu
DIR="$(cd "$(dirname "$0")/.." && pwd)/.github/devcontainer-cli"
npm ci --prefix "$DIR" --ignore-scripts --no-audit --no-fund
echo "$DIR/node_modules/.bin" >> "${GITHUB_PATH:-/dev/null}"
"$DIR/node_modules/.bin/devcontainer" --version
