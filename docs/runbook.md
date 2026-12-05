# Runbook: when something goes wrong

## A release broke something

**Roll back first, investigate second.** Either way takes a minute or less:

- **In Octopus** (the usual way): open the `Slancio` project, pick the last good release and choose **Deploy to
  Production** (or **Redeploy**). Octopus records who did it and when, and runs the same reviewed deploy script.
- **In Cloudflare**, if Octopus is unavailable: **Workers & Pages → slancio → Deployments**, then on the last good
  version **⋯ → Rollback**. Cloudflare keeps the last 100 versions. Octopus's history won't show this one, so note
  it.

Then fix the code on a branch, and release again through the normal pull request.

The database is not rolled back by this. If a release damaged data, see "Data was changed" below.

### Releasing a risky change gradually (optional)

Instead of promoting a release to production in Octopus straight away: in **Deployments**, choose **Deploy version** for the new version and
give it 10% of traffic, the rest staying on the current version. Watch **Logs** for a while, then raise it to 100%,
or roll back. Each request picks a version at random, so one person may see both during the split.

## A secret was committed

Assume it is compromised the moment it reaches GitHub, even if you delete it a minute later.

1. **Revoke or rotate it first.** A Cloudflare token: **Account API tokens → Roll** (or delete), then update the
   sensitive variable in Octopus (**Project → Variables**). A Worker secret: set a new value in the Worker's **Variables and Secrets**.
   Access settings: create a new Access application (new AUD tag) and update `POLICY_AUD`.
2. Close the secret scanning alert on GitHub as **revoked**.
3. Remove it from the code in a normal pull request. Rewriting history doesn't un-leak it (copies and forks may
   exist), so revoking in step 1 is what actually protects you.
4. Add a rule to `.gitleaks.toml` if gitleaks didn't catch that kind of secret, so it can't happen again.

## Someone may have got in

1. Zero Trust → **Access → revoke the person's sessions**. Remove their email from the Access policy and from the
   Worker secret `ALLOWED_EMAILS`.
2. If your own Cloudflare, GitHub or Octopus login may be exposed: change the password, reset two-factor, delete
   every API token and re-create the deploy tokens (then update them in Octopus), sign out other sessions, and check
   GitHub's **Settings → Security log** and Octopus's **Configuration → Audit**.
3. Read the Access logs and Worker logs straight away, and save a copy (the free plan keeps them for a short time).
4. Tell the people affected. If UK data protection law applies to your use, a breach may need reporting to the ICO
   within 72 hours.

## Data was changed or lost

D1 **Time Travel** restores a database to any minute in the last 7 days (free plan). Find a time before the
problem, then restore. Restore **staging** first to check the time is right. People can also restore their own
backup file in **More → Backup and restore**.

## A dependency has a vulnerability

Dependabot opens a pull request. Let CI run, read what changed, then merge and release. If there is no fixed
version yet, check whether Slancio actually uses the affected part before deciding to wait.
