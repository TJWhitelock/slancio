# dev-template

Starter repo for new projects. Every project made from it runs in the shared hardened image [`ghcr.io/tjwhitelock/dev-base:1`](https://github.com/TJWhitelock/dev-base) in GitHub Codespaces (or local Docker).

Code runs in a disposable container, not on your PC or laptop. Every machine you open it from gets an identical setup, and improvements to `dev-base` reach every project automatically.

## Start a new project

1. On this repo's page, click **Use this template → Create a new repository**
2. Name it and keep it **Private**
3. In the new repo: **Code → Codespaces → Create codespace on main**
4. The self-check runs automatically when the codespace is created. Look for "all required protections are on"
5. Change `"name"` in `.devcontainer/devcontainer.json` to the project's name, delete the `dependabot.yml` blocks for languages you won't use, and replace this README with one about the project

## Daily workflow

1. **Start:** open the repo → **Code → Codespaces** → create or resume a codespace
2. **Work** on a branch, not `main`
3. **Before pushing, read the diff.** A malicious package can't reach your PC from here, but it *can* edit files in this repo and wait for you to push them. Watch for unexpected changes to `package.json` scripts, `.github/workflows/` or `.devcontainer/`.
4. **Finish:** commit, push, open a pull request
5. **Delete the codespace** when the work is done (github.com/codespaces → ⋯ → Delete)

## Rules

- **No secrets in the codespace.** Deploy keys (Cloudflare, AWS, npm publish tokens) belong in GitHub Actions environment secrets, not here.
- **Don't sign in to personal accounts** (email, banking, password manager) inside a codespace.
- **Pin third-party GitHub Actions** to a full commit SHA, not a tag.
- **Keep the extension list short.** Only add extensions from verified publishers.

## When something won't install

**A package needs its install script** (e.g. `sharp`, `bcrypt`, `esbuild`): install as normal, then run the script for that one trusted package only:
```bash
npm rebuild <package-name> --ignore-scripts=false
```

**Your own `pre`/`post` scripts don't run.** `npm run build` still works, but a `prebuild` or `postbuild` script in `package.json` is skipped (same setting). Call those steps explicitly instead.

**You need a version less than 7 days old** (e.g. an urgent security fix): check the release is genuine first, then override for that one install only:
```bash
npm install <package>@<version> --min-release-age=0
```

**Python tools (pytest, ruff, black...) aren't preinstalled.** Add them per project so the cooldown applies:
```bash
uv add --dev pytest ruff
```

**Go tools:** the Go extension offers to install `gopls` the first time you open a `.go` file. Accept it.

## Checking the sandbox

Run this in the terminal any time:
```bash
verify-sandbox
```

## Getting image updates

The image is rebuilt weekly with security patches, and whenever `dev-base` changes. A new codespace always uses the latest build. For an existing codespace: **Command Palette (Ctrl+Shift+P) → Codespaces: Rebuild Container**.

## Working offline (local Docker)

The same config runs in Docker Desktop with the VS Code **Dev Containers** extension.

- Use **Dev Containers: Clone Repository in Container Volume**, not "Open Folder in Container", so your local files are never mounted
- In VS Code settings, turn off copying your Git config and sharing Git credentials with containers. Use `gh auth login` inside the container instead
- Don't keep SSH keys loaded in an ssh-agent while containers are running (VS Code forwards the agent automatically)

## Files

| File | Purpose |
|---|---|
| `.devcontainer/devcontainer.json` | Points at the `dev-base` image; add project-specific settings here |
| `.github/dependabot.yml` | Weekly dependency updates and security alerts, with a 7-day cooldown |
| `.npmrc` | npm safety settings, so they apply even if npm runs outside the container |
