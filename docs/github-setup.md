# Publishing, deploying and working on Slancio

This is the setup a security-minded company would use, built from free tools. The repository is **public**, so it
must never contain a secret. Five layers make sure it doesn't:

1. **Nothing secret is in the files.** Database ids, Access settings, allowed emails and Cloudflare credentials live
   only in Cloudflare (Worker secrets) and Octopus Deploy (sensitive variables). `wrangler.jsonc` has placeholders.
2. **`.gitignore`** refuses `.env` files, keys, the generated deploy config and profile or backup files.
3. **A pre-commit hook** (`.githooks/pre-commit`) runs gitleaks on every commit, with extra rules for this project's
   ids and Access settings (`.gitleaks.toml`). A commit with a secret is never made.
4. **GitHub push protection** refuses a push that contains a known kind of secret.
5. **CI** scans the whole history on every push (`.github/workflows/ci.yml`).

If a secret ever does reach GitHub, follow "A secret was committed" in [runbook.md](runbook.md): revoke it first.

How a change reaches people:

```
branch → commit (secret scan, lint) → push → pull request → CI, CodeQL, review → merge to main
      → Release (GitHub): build once, test, sign provenance, upload to Octopus
      → Octopus: staging (automatic) → production (you promote)
```

---

## Part 1: Where your code runs (once)

Big engineering teams protect their own computers by not running project code on them at all. The code, its npm
packages and their install scripts run in a separate, throwaway environment; the computer only runs the editor.
GitHub moved most of its own GitHub.com development into Codespaces. This project does the same, in layers:

| Layer | What it does |
|---|---|
| **Codespaces**, or a **locked-down WSL distribution** | Keeps project code off Windows. Each codespace is its own virtual machine in GitHub's cloud. |
| **The Dev Container** (`.devcontainer/`) | Built on the shared hardened [dev-base](https://github.com/TJWhitelock/dev-base) image, plus gitleaks and the test browser. Only the project folder is shared with it. |
| **Container hardening** (`devcontainer.json` and dev-base) | Runs as an ordinary user, can't gain privileges, can't reach Docker, no package install scripts, a 14-day rule for new package versions. `verify-sandbox` checks it, and CI runs that check on every change. |
| **The same container in CI and the release** | Every check, and the build that gets deployed, runs in that identical image on GitHub's machines. |
| **No deploy credentials where you work** | Cloudflare tokens exist only in Octopus Deploy, scoped per environment. GitHub holds none. |

Use **Option A** unless you have a reason to work offline. Option B is the strongest local setup.

### Option A: GitHub Codespaces (recommended)

Nothing from the project runs on your computer. VS Code (or the browser) is only a window onto the codespace.

1. **Codespaces settings** (GitHub → your picture → **Settings → Codespaces**):
   - **Default idle timeout:** 30 minutes, so a forgotten codespace stops (personal accounts get a free monthly
     allowance).
   - **GPG verification:** on, for the `slancio` repository, once step 12 has created it. GitHub then signs the
     commits you make in a codespace, so you can skip the signing key in Part 2.
   - **Never add a Cloudflare secret** under Codespaces secrets. Deploys happen only in GitHub Actions.

The codespace itself is created in step 14.

### Option B: A locked-down WSL distribution (to work on your own computer)

A separate Linux distribution only for development, cut off from Windows: it can't see your Windows drives or start
Windows programs. Your everyday WSL distribution stays as it is.

2. **Install it** (PowerShell): `wsl --install Ubuntu-24.04 --name slancio-dev`, and create its user when asked.
3. **Cut it off from Windows.** In the new distribution:
   ```
   sudo tee /etc/wsl.conf >/dev/null <<'CONF'
   [boot]
   systemd = true

   [automount]
   enabled = false
   mountFsTab = false

   [interop]
   enabled = false
   appendWindowsPath = false
   CONF
   ```
   Then restart it from PowerShell: `wsl --terminate slancio-dev`, and open it again. Check it worked: `ls /mnt`
   shows no `c`, and `cmd.exe` gives "command not found". (`automount` stops your Windows drives appearing;
   `interop` stops Linux starting Windows programs or seeing their paths; `systemd` is needed for Docker.)
4. **Docker Engine inside it**, following Docker's own instructions for Ubuntu
   (docs.docker.com/engine/install/ubuntu), then `sudo usermod -aG docker $USER` and reopen the distribution.
   Being in the `docker` group is the same as being root *in this distribution*, which is why it is a separate one.
   If you also have Docker Desktop, leave **Settings → Resources → WSL integration** off for `slancio-dev`.
5. **Connect VS Code to it.** On Windows, install VS Code with the **WSL** and **Dev Containers** extensions. Then
   **Command Palette → WSL: Connect to WSL using Distro… → slancio-dev**. (`code .` won't work from inside, because
   it starts a Windows program.) I couldn't find Microsoft documentation saying whether this connection needs
   interop: if VS Code can't connect, set `[interop] enabled = true` again and restart the distribution. Your drives
   stay hidden either way.
6. **Bring the project in.** Windows can still reach into the distribution (it just can't reach out): in File
   Explorer, copy `slancio-app.zip` to `\\wsl.localhost\slancio-dev\home\YOUR-LINUX-NAME\`. Then, in VS Code's
   terminal:
   ```
   sudo apt-get install -y unzip
   mkdir -p ~/code && unzip ~/slancio-app.zip -d ~/code/slancio && rm ~/slancio-app.zip
   ```
   and **File → Open Folder → ~/code/slancio**.
7. **Pin the image, then open the container.** `sh scripts/pin-devcontainer.sh` (this needs Docker, so it runs here,
   outside the container). Then **Command Palette → Dev Containers: Reopen in Container**. The first build takes
   several minutes: it installs Node, gitleaks, the test browser and the locked npm packages, and turns on the
   pre-commit hook.
8. **Check it**, in the container's terminal:
   ```
   gitleaks dir . --config .gitleaks.toml --no-banner     # must end with "no leaks found"
   sudo true                                             # must be refused: nothing in here can become root
   ```

### What this stops, and what it doesn't

It stops an npm package, a test or a build script from reading or changing your Windows files, starting Windows
programs, becoming root, controlling Docker, or finding a Cloudflare credential. It does **not** stop these, so
know them:

- **The project folder.** Code inside can read and change it; that is where the work happens. Read every diff before
  you commit, and CI checks everything again on GitHub's machines.
- **Forwarded credentials.** While you are connected, VS Code forwards your Git credentials into the container (and,
  in Option B, your SSH agent, which holds the signing key). Code inside can *use* them, though not copy the key.
  Locally that is your whole GitHub sign-in; in a codespace it is a token limited to this repository. The `main`
  ruleset (step 17) means nothing reaches `main` without a pull request and passing checks either way.
- **The network.** Code inside can reach the internet, and in Option B your home network.
- **The Linux kernel.** All WSL distributions share one kernel and one virtual machine, so a kernel-level escape would
  cross from one distribution to another. Each codespace has a virtual machine of its own, which is the main reason
  Option A is the stronger of the two.

## Part 2: A private email and signed commits (once)

Public commits show the author's email. Use GitHub's private address, and sign every commit so GitHub can show it
really came from you.

9. **Email privacy.** On GitHub: **Settings → Emails**. Tick **Keep my email addresses private** and **Block command
   line pushes that expose my email**. Copy the `…@users.noreply.github.com` address shown there. Also, under
   **Settings → SSH and GPG keys**, tick **Flag unsigned commits as unverified** (vigilant mode).
10. **Option B only: a signing key** (in `slancio-dev`, outside the container, so it survives rebuilds):
    ```
    ssh-keygen -t ed25519 -C "git signing" -f ~/.ssh/git_signing
    git config --global user.name "Your Name"
    git config --global user.email "ID+USERNAME@users.noreply.github.com"
    git config --global gpg.format ssh
    git config --global user.signingkey ~/.ssh/git_signing.pub
    git config --global commit.gpgsign true
    git config --global tag.gpgsign true
    ```
    VS Code copies your Git settings into the Dev Container and forwards your SSH agent, so start the agent and add
    the key first: `eval "$(ssh-agent -s)" && ssh-add ~/.ssh/git_signing`.
11. **Option B only: tell GitHub about the key.** **Settings → SSH and GPG keys → New SSH key**, key type **Signing
    Key**, and paste the contents of `~/.ssh/git_signing.pub` (the `.pub` file only; the other file never leaves
    your machine). In Option A, set the same name and noreply email with `git config --global` inside the codespace.

## Part 3: The GitHub repository (once)

12. **Create it.** GitHub → **New repository** → name `slancio`, **Public**, and *no* README, licence or .gitignore
    (the project has its own).
13. **Replace the placeholder** in `.github/CODEOWNERS` with your GitHub username (do this in step 14, once the
    files are in place).
14. **First commit and push.** The history starts clean here: nothing from before publishing is in it.
    - **Option A:** on the new repository, **Code → Codespaces → Create codespace on main**. It opens with the
      repository's starting image (dev-base, if you created it from your dev-template; otherwise GitHub's standard
      one). Drag `slancio-app.zip` from Windows into the file list,
      then in the terminal:
      ```
      unzip slancio-app.zip && rm slancio-app.zip
      sh scripts/pin-devcontainer.sh
      ```
      (If the pin script says Docker isn't available, skip it: the image is still the right version, just not
      pinned to its exact build yet.) Then **Command Palette → Codespaces: Rebuild Container**, so the codespace
      switches to the project's own hardened container. Run the two checks from step 8, then:
      ```
      git add -A
      git commit -m "Slancio: first public release"
      git push -u origin main
      ```
    - **Option B:** in the container's terminal:
      ```
      git init -b main
      git add -A
      git commit -m "Slancio: first public release"
      git remote add origin https://github.com/TJWhitelock/slancio.git
      git push -u origin main
      ```
    The pre-commit hook scans and lints this commit before it is made.
15. **Security settings** (**Settings → Advanced Security**, called **Code security** on some accounts). Turn on:
    - Private vulnerability reporting
    - Dependency graph, Dependabot alerts, Dependabot security updates
    - Secret scanning, and **Push protection**
    - Leave CodeQL "default setup" **off**: `.github/workflows/codeql.yml` runs it with stricter queries.
16. **Actions settings** (**Settings → Actions → General**):
    - **Workflow permissions:** *Read repository contents and packages permissions*. Untick *Allow GitHub Actions to
      create and approve pull requests*.
    - **Fork pull request workflows:** require approval for all external contributors.
    - **Actions permissions:** allow only actions created by GitHub, plus `ossf/scorecard-action@*`,
      `devcontainers/ci@*` and `OctopusDeploy/*`. If the page offers **Require actions to be pinned to a full-length commit SHA**, turn it
      on (every workflow here already is, and a test checks).
17. **Protect `main`** (**Settings → Rules → Rulesets → New branch ruleset**), name `main`, enforcement **Active**,
    target **Include default branch**, and no bypass list (the rules apply to you too; that is the point). Tick:
    - Restrict deletions, Block force pushes, Require linear history, **Require signed commits**
    - **Require a pull request before merging**, with 0 required approvals (you can't approve your own) and
      *Require conversation resolution*. Allowed merge method: **Squash**.
    - **Require status checks to pass**, *Require branches to be up to date*, and add: `Secret scan (whole history)`,
      `Lint, types, tests, supply chain`, `Browser test` and `analyze`. (They appear in the search box once they have
      run once, after step 14.)
    - **Block force pushes** on tags too: a second ruleset, type **tag**, target **All tags**, with Restrict deletions,
      Restrict updates and Block force pushes.
18. **General settings:** under **Pull Requests**, allow only **squash merging** and tick **Automatically delete head
    branches**. Turn off **Wikis** and **Projects** if you won't use them.

## Part 4: Cloudflare (once)

Two copies of everything: **staging** (only you can sign in; every change lands here first) and **production**.

19. **Sign the Cloudflare tool in, temporarily** (in the container): `npx wrangler login`.
    (I couldn't test this sign-in from a codespace; if the browser can't return to it, do Part 4 from Option B.)
20. **Create both databases in the EU** and note each `database_id` (they go into Octopus, never into a file):
    ```
    npx wrangler d1 create slancio --jurisdiction eu
    npx wrangler d1 create slancio-staging --jurisdiction eu
    ```
21. **Create the table in both.** The ids are passed as environment variables, so they are not saved anywhere:
    ```
    SLANCIO_D1_ID=PROD-ID node scripts/deploy-config.ts production
    npx wrangler d1 execute slancio --remote --file=schema.sql -c wrangler.deploy.jsonc
    SLANCIO_D1_ID_STAGING=STAGING-ID node scripts/deploy-config.ts staging
    npx wrangler d1 execute slancio-staging --remote --file=schema.sql -c wrangler.deploy.jsonc --env staging
    rm wrangler.deploy.jsonc
    ```
22. **Create both Workers** with a first deploy (the site stays locked: no settings yet means every request is refused):
    ```
    npm run build
    SLANCIO_D1_ID=PROD-ID node scripts/deploy-config.ts production && npx wrangler deploy -c wrangler.deploy.jsonc
    SLANCIO_D1_ID_STAGING=STAGING-ID node scripts/deploy-config.ts staging && npx wrangler deploy -c wrangler.deploy.jsonc --env staging
    rm wrangler.deploy.jsonc
    ```
23. **Sign the tool out.** From now on only Octopus deploys: `npx wrangler logout`.
24. **Access and two-factor, for each Worker** (`slancio` and `slancio-staging`), in the Cloudflare dashboard:
    - **Zero Trust:** the first time, pick a **team name** and the **Free** plan. Your team address is
      `https://TEAM-NAME.cloudflareaccess.com`.
    - **Workers & Pages → the Worker → Settings → Domains & Routes:** next to the workers.dev address, choose
      **Enable Cloudflare Access**.
    - **Zero Trust → Access → Applications → that application:** policy **Allow**, **Include → Emails →** the
      people allowed (staging: only you). Remove any rule that lets in "everyone in the account". Make sure
      **One-time PIN** is a login method. Copy the **Application Audience (AUD) Tag**.
    - **Zero Trust → Access settings → Independent MFA:** on, with **Authenticator application** and **Biometrics**,
      and required by both applications. **If it isn't offered on your plan, stop** and use "Sign in with Google" with
      2-Step Verification on for everyone instead.
    - Set each application's **session duration** on purpose (24 hours is fine), and consider **SameSite: Lax**.
25. **Worker secrets, for each Worker** (**Workers & Pages → the Worker → Settings → Variables and Secrets → Add**,
    type **Secret**). They are encrypted, and no one can read them back, including you:
    - `TEAM_DOMAIN`: `https://TEAM-NAME.cloudflareaccess.com`, with no slash at the end
    - `POLICY_AUD`: that Worker's AUD tag
    - `ALLOWED_EMAILS`: the same emails as its Access policy, separated by commas
26. **One deploy token per environment.** **Manage account → Account API tokens → Create token** (an
    account-owned token, so it isn't tied to your login). Give it the **Workers** role **Editor**, scoped to **just
    that one Worker** (`slancio-staging` for the staging token, `slancio` for production), and no other permissions.
    Copy each token once; Cloudflare won't show it again. If a deploy fails with an authentication error on the
    database, add **D1 Read** for that one database and nothing more. Also copy your **Account ID** (on the Workers
    overview page).

## Part 5: Octopus Deploy (once)

GitHub Actions builds and checks the package (CI); Octopus deploys it (CD). This split is common in companies:
Octopus keeps the deploy credentials, the environments and their order, who deployed what and when, and lets you
redeploy any earlier release in one click. Its free tier (10 projects, machines, tenants and users, no time limit)
covers this project.

27. **Sign up for Octopus Cloud** (octopus.com, *Start for free*) and pick an instance name. Your instance is
    `https://NAME.octopus.app`. Protect the sign-in the same way as GitHub: this account can deploy to production.
28. **Environments** (**Infrastructure → Environments**): add **Staging**, then **Production**, in that order.
29. **Lifecycle** (**Library → Lifecycles → Add lifecycle**), named `Slancio`: phase 1 **Staging**, set to
    *deploy automatically* when a release is created; phase 2 **Production**, deployed by hand. A release can't
    reach Production without passing Staging first.
30. **Docker Hub feed** (**Library → External feeds → Add feed**): type *Docker Container Registry*, name `Docker Hub`,
    URL `https://index.docker.io`. Octopus uses it to fetch the container the deploy runs in.
31. **The project** (**Projects → Add project**), named `Slancio` exactly (the workflow refers to it), lifecycle
    `Slancio`. In **Process**, add one **Run a Script** step, named `Deploy to Cloudflare`:
    - **Execution location:** run once on a worker, using the Ubuntu dynamic worker pool (*Hosted Ubuntu*). Each
      deploy gets a fresh virtual machine that is destroyed afterwards.
    - **Container image:** run inside a container, feed `Docker Hub`, image
      `octopusdeploy/worker-tools:6.6.7-ubuntu.24.04`. That is Octopus's own tools image, which includes Node; the
      full version tag stops it changing under you. Update it on purpose (check its release notes first).
    - **Script source:** *Script file inside a package*, feed **Octopus Server (built-in)**, package ID `slancio`,
      script file `scripts/octopus-deploy.sh`, syntax Bash. The deploy steps therefore live in the repository and
      are reviewed in pull requests like everything else.
32. **Project variables** (**Project → Variables**). Tick *Sensitive* where shown: Octopus then encrypts the value,
    never shows it again and hides it in logs. Scope each value to its environment:

    | Name | Value | Scope | Sensitive |
    |---|---|---|---|
    | `Slancio.Target` | `staging` | Staging | |
    | `Slancio.Target` | `production` | Production | |
    | `Slancio.D1Id` | the staging database id | Staging | yes |
    | `Slancio.D1Id` | the production database id | Production | yes |
    | `Cloudflare.ApiToken` | the staging token (step 26) | Staging | yes |
    | `Cloudflare.ApiToken` | the production token (step 26) | Production | yes |
    | `Cloudflare.AccountId` | your account id | (none) | |

33. **A sign-in for GitHub, with no key to leak.** **Configuration → Users → Create service account**, named
    `GitHub Actions (slancio)`. In its **OpenID Connect** section, add an identity for **GitHub Actions**: your
    repository (`TJWhitelock/slancio`), filtered to the **environment** `octopus`. Copy the **service account ID**.
    Then **Configuration → Teams → Add team** `Release publishers`, with that service account as its only member and
    the roles **Package publisher** and **Release creator**, limited to the `Slancio` project. It can upload
    packages and create releases; it can't deploy to Production or change settings. (If the automatic Staging
    deployment says the account lacks permission, add **Deployment creator** for the **Staging** environment only.)
34. **Optional, as at most companies: an approval step.** Add a **Manual Intervention Required** step *before*
    `Deploy to Cloudflare`, run only in **Production**, with you as the responsible team. Production then waits for
    a recorded approval even after someone promotes it. On your own, promoting is already a deliberate act, so this
    is for practice.
35. **The GitHub side.** **Settings → Environments → New environment** `octopus`: **Deployment branches and tags →
    Selected branches → `main`**. Add two **environment secrets**: `OCTOPUS_URL` (`https://NAME.octopus.app`) and
    `OCTOPUS_SERVICE_ACCOUNT_ID`. Neither can deploy anything on its own: Octopus accepts the sign-in only from a run
    in this environment, which only `main` can use. GitHub holds no Cloudflare credential.
    Then **Settings → Secrets and variables → Actions → Variables → New repository variable**: name
    `OCTOPUS_READY`, value `true`. Until it exists, the Release workflow builds, tests and attests every push to
    `main` but skips handing it to Octopus, so it doesn't fail before Octopus is set up.
36. **Run a release.** **Actions → Release → Run workflow.** It builds, tests, signs the package's provenance,
    checks it, uploads it to Octopus and creates release `1.0.N`. In Octopus, watch the release deploy to Staging
    by itself. Check staging on your phone (sign-in, two-factor, a quick tick). Then, on the release in Octopus,
    choose **Deploy to Production**.
37. **Test production** in a private window: it must show Cloudflare's sign-in page, refuse an email that isn't
    allowed, and ask for two-factor. Compare the bundle checksum in Octopus's deploy log with the one in the GitHub
    run's build log: the same number means Octopus deployed exactly what GitHub built.

---

## Day to day

1. `git switch -c short-description` (never work on `main`; the ruleset blocks it anyway).
2. Change code. `npm run local` to try it, `npm test` and `npm run e2e` to check it.
3. `git commit` (the hook scans for secrets and lints). `git push -u origin short-description`.
4. Open a pull request. CI, CodeQL and the secret scan run. Read the diff yourself as if someone else wrote it.
5. **Squash and merge.** Release hands it to Octopus, which deploys it to staging. Check it, then promote it to
   production in Octopus.
6. **Dependabot** opens pull requests for updates (each version at least 14 days old). Merge them the same way. After
   one changes `.devcontainer/`, rebuild your container (**Dev Containers: Rebuild Container**, or the Codespaces one).
   If a Playwright update fails the toolchain test, it tells you the one command that brings the image's copy along.
7. **Each week:** the Security tab (Dependabot, code scanning, secret scanning), the Scorecard result, and the
   Worker and Access logs. Anything wrong: [runbook.md](runbook.md).
