# The development environment: the shared hardened dev-base image (github.com/TJWhitelock/dev-base), plus what
# only Slancio needs: gitleaks for the pre-commit secret check, and the test browser.
# dev-base provides Node, the supply-chain defaults (no install scripts, release cooldown), the non-root user and
# the verify-sandbox self-check. It is rebuilt weekly and tested before it is published.
# The same image runs in Codespaces, locally and in CI, so a check that passes in one passes in all three.
# Pinned to one exact, tested build (the digest after @), so every build uses the same image until a reviewed
# pull request moves it: Dependabot proposes each week's new build (.github/dependabot.yml), and
# scripts/pin-devcontainer.sh does the same by hand.
FROM ghcr.io/tjwhitelock/dev-base:1@sha256:c052801f20556188488d1d28949962f854d3a5bd942fe4455c11a30b2cad5b16

# Everything that needs root happens here, while the image is built. The running container has no root access:
# it runs as the "vscode" user with no-new-privileges (devcontainer.json and dev-base).
USER root

# gitleaks, checked against its published SHA-256 before it is installed. Same version as CI (a test checks). The
# download is retried up to three times, 15 seconds apart: a 504 from GitHub's download servers once failed a CI run
# (17 Dec). The checksum still decides what is installed.
ARG GITLEAKS_VERSION=8.30.1
ARG GITLEAKS_SHA256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
RUN curl -fsSL --retry 3 --retry-delay 15 --retry-all-errors -o /tmp/gitleaks.tgz \
      "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" \
 && echo "${GITLEAKS_SHA256}  /tmp/gitleaks.tgz" | sha256sum -c - \
 && tar -xzf /tmp/gitleaks.tgz -C /usr/local/bin gitleaks \
 && rm /tmp/gitleaks.tgz \
 && gitleaks version

# The test browser and the system libraries it needs, installed from a lockfile (exact versions and hashes) into a
# shared folder. Its version must match the project's Playwright version (a test checks), or the tests can't find it.
# The download is tried up to three times, 15 seconds apart: a blip on the download servers once failed a whole CI
# run (16 Dec). The same browser either way.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY playwright/package.json playwright/package-lock.json /tmp/playwright/
RUN cd /tmp/playwright \
 && npm ci --ignore-scripts --no-audit --no-fund \
 && for try in 1 2 3; do \
      ./node_modules/.bin/playwright install --with-deps chromium && break; \
      [ "$try" = 3 ] && exit 1; sleep 15; \
    done \
 && chmod -R a+rX /ms-playwright \
 && cd / && rm -rf /tmp/playwright /root/.npm

USER vscode
