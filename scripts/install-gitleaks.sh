#!/bin/sh
# Installs gitleaks for CI, checked against its published SHA-256. Same version as the Dev Container.
set -e
VERSION=8.30.1
SHA256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
curl -fsSL -o /tmp/gitleaks.tgz \
  "https://github.com/gitleaks/gitleaks/releases/download/v${VERSION}/gitleaks_${VERSION}_linux_x64.tar.gz"
echo "${SHA256}  /tmp/gitleaks.tgz" | sha256sum -c -
mkdir -p "$HOME/.local/bin"
tar -xzf /tmp/gitleaks.tgz -C "$HOME/.local/bin" gitleaks
echo "$HOME/.local/bin" >> "${GITHUB_PATH:-/dev/null}"
"$HOME/.local/bin/gitleaks" version
