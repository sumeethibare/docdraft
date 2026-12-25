# Release Checklist — `docdraft`

Repository: [`sumeethibare/autodocs`](https://github.com/sumeethibare/autodocs)  
Maintainer: `isuh & co`  
Package: `docdraft` (CLI binary: `docdraft`)

## 1. Pre-Publish Ownership & Account Verification

- [ ] Confirm you are logged into npm with publish rights for the unscoped package name `docdraft`.
  - Verify before publishing:
    ```bash
    npm whoami
    npm view docdraft
    ```
- [ ] Confirm npm 2FA is enabled for publishing.
- [ ] Confirm the GitHub repository exists at `https://github.com/sumeethibare/autodocs` and CI (`.github/workflows/ci.yml`) is green on Node `22`, `24`, and `26` across Ubuntu, macOS, and Windows.

## 2. Pre-Release Verification

Run inside `autodocs/`:

```bash
npm run typecheck
npm run build
npm test
npm pack --dry-run
```

Verify the packed tarball:

- [ ] Tarball name is `docdraft-<version>.tgz`.
- [ ] Tarball contains **only** `dist/`, `README.md`, `LICENSE`, and `package.json`.
- [ ] `package.json` has `"name": "docdraft"` and `"bin": { "docdraft": "./dist/cli/index.js" }`.
- [ ] Smoke-test the built CLI locally:
  ```bash
  node dist/cli/index.js --version
  node dist/cli/index.js --help
  ```
- [ ] Confirm no secrets, `.env` files, temp folders, or unintended files are in the working tree or package tarball.

## 3. Beta Pre-Release (`0.1.0-beta.0`)

Before cutting a stable `0.1.0` release, consider publishing a beta under the `beta` dist-tag:

1. Bump version locally:
   ```bash
   npm version 0.1.0-beta.0 --no-git-tag-version
   ```
   (Sync `CHANGELOG.md` and commit/tag when ready.)
2. Publish to the `beta` dist-tag:
   ```bash
   npm publish --tag beta
   ```
3. Smoke-test from a clean temp directory:
   ```bash
   npx docdraft@beta --version
   npx docdraft@beta --help
   ```
4. Once validated, promote or publish stable `0.1.0`:
   ```bash
   npm publish
   ```
   > **Note:** When using `--dry-run`, always verify the exact version and dist-tag first (`npm publish --dry-run --tag beta`).

## 4. GitHub Release Procedure (`sumeethibare/autodocs`)

1. Ensure `CHANGELOG.md` has the release heading and date matching `package.json`.
2. Commit release changes and push to `main`:
   ```bash
   git tag v0.1.0
   git push origin main --tags
   ```
3. On GitHub, open [Releases → Draft a new release](https://github.com/sumeethibare/autodocs/releases/new):
   - Select tag `v0.1.0` (or `v0.1.0-beta.0` with **Set as a pre-release** checked).
   - Title: `docdraft v0.1.0`.
   - Draft notes using `.github/RELEASE_NOTES_TEMPLATE.md`.
   - Publish the release.

## 5. Post-Release Checks

- [ ] Verify the package page loads at `https://www.npmjs.com/package/docdraft` with README, license, repository, homepage, and issues links intact.
- [ ] Confirm `npm view docdraft` reports the expected `version`, `dist-tags`, `bin.docdraft`, and `author`.
- [ ] In a separate temp directory, verify clean install and execution:
  ```bash
  npm init -y
  npm install -D docdraft
  npx docdraft --version
  npx docdraft --help
  ```
- [ ] Confirm README shields.io badges resolve correctly after npm and GitHub Actions update.

## 6. Rollback & Deprecation

npm strongly discourages unpublishing versions in use (and unpublishing is restricted after 72 hours). Prefer deprecating a broken version and publishing a patch release:

- **Deprecate a bad version:**
  ```bash
  npm deprecate docdraft@0.1.0 "Known issue: <summary>. Upgrade to docdraft@0.1.1."
  ```
- **Re-point a dist-tag (if rolling back `latest`):**
  ```bash
  npm dist-tag add docdraft@<good-version> latest
  ```
- **Fix forward:** Patch the bug, add a regression test, update `CHANGELOG.md`, bump the patch version (`0.1.1`), verify, publish, and create a matching GitHub release.
- **Last-resort unpublish (only within npm's allowed window for a broken brand-new release):**
  ```bash
  npm unpublish docdraft@<version>
  ```
