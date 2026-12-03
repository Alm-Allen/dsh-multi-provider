---
name: release-plugin
description: Use when releasing a new version of this plugin, bumping package.json version, updating or archiving CHANGELOG.md, verifying through full typecheck and test suites, cleaning build artifacts, committing, tagging, opening the GitHub Release from a tag, and publishing to npm by hand.
---

# Plugin Release Procedure & Skill

This skill documents the standard operating procedure (SOP) for releasing versions of `@alm-allen/dsh-multi-provider`. It covers commit auditing, SemVer decisions, CHANGELOG archiving, dual-baseline verification, clean build enforcement, Git tagging, tag-driven GitHub Releases, and manual npm publishing.

---

## 1. Release Flow Overview

```mermaid
graph TD
    A[Audit commits since last tag] --> B[Decide SemVer target version]
    B --> C[Update package.json & archive CHANGELOG.md]
    C --> D[Run verification: typecheck & vitest]
    D --> E[Clean build: rm -rf lib && npm run build]
    E --> F[Preview pack: npm pack --dry-run]
    F --> G[Git commit & create release tag v*]
    G --> H[Push commit & tag to GitHub]
    H --> I[release.yml opens the GitHub Release from CHANGELOG.md]
    I --> J[Manual npm publish with an Automation token]
```

1. **Commit Audit & SemVer**: Compare commits from the last release tag to `HEAD` and determine the version number.
2. **Version & Changelog Sync**:
   - Update `"version"` in `package.json`.
   - In `CHANGELOG.md`, move items under `## Unreleased` into a new `## <version> - YYYY-MM-DD` section, leaving a fresh `## Unreleased` placeholder above it.
3. **Verification & Clean Build**:
   - Run `npm run typecheck` and `npm test`.
   - Wipe `lib/` and rebuild (`rm -rf lib && npm run build`) to ensure no deleted source declarations leak into the bundle.
   - Run `npm pack --dry-run` to preview published files.
4. **Git Commit & Tag**:
   - Commit changes: `git commit -m "chore(release): bump package version to <version>"`.
   - Create annotated/lightweight tag: `git tag v<version>`.
5. **Push, GitHub Release & Manual npm Publish**:
   - Push to GitHub: `git push origin main --tags`.
   - The `.github/workflows/release.yml` workflow triggers on `v*` tags and opens the GitHub Release with the notes it extracts from `CHANGELOG.md`. It does **not** publish to npm.
   - Publish to npm yourself, from this checkout: `npm publish --access public`. `publishConfig.registry` pins registry.npmjs.org, so a mirror in your local `.npmrc` cannot redirect the upload.

---

## 2. Step-by-Step Procedure & Commands

### Step 1: Audit Commits & Determine Version

```powershell
# 1. Find the latest release tag
git describe --tags --abbrev=0

# 2. View commits since the last release tag
git log $(git describe --tags --abbrev=0 2>$null || "HEAD~10")..HEAD --oneline
git status

# 3. Choose SemVer increment:
# - Patch (e.g. 0.13.1 -> 0.13.2): Bug fixes, error logging, compatibility tweaks.
# - Minor (e.g. 0.13.1 -> 0.14.0): New features, provider lines, UI redesigns.
# - Prerelease (e.g. 0.13.2-alpha.1): Test builds (must be published with --tag alpha).
```

### Step 2: Update package.json & CHANGELOG.md

1. **Update `package.json`**:
   Change `"version": "x.y.z"` to the new version.

2. **Archive `CHANGELOG.md`**:
   Rename the current `## Unreleased` contents to `## <version> - YYYY-MM-DD`, keeping a fresh `## Unreleased` block at the top:
   ```markdown
   # Changelog

   ## Unreleased

   ## <version> - YYYY-MM-DD

   - **[Line / Feature] Title (#Issue)**
     - Details...
   ```

### Step 3: Verification & Clean Build

As noted in `AGENTS.md`, `lib/` is incremental and keeps declaration files of deleted sources. **Always clean before rebuilding**:

```powershell
# 1. Typecheck
npm run typecheck

# 2. Full test suite
npm test

# 3. Clean build
if (Test-Path lib) { Remove-Item -Recurse -Force lib }
npm run build

# 4. Pack dry-run to verify included files
npm pack --dry-run
```

### Step 4: Git Commit & Tag

```powershell
# 1. Stage release metadata
git add package.json CHANGELOG.md

# 2. Commit with conventional prefix
git commit -m "chore(release): bump package version to <version>"

# 3. Tag with v prefix (must match v* for GitHub Actions)
git tag v<version>
```

### Step 5: Push, GitHub Release & Manual npm Publish

```powershell
# Optional: Set local proxy if GitHub connection stalls
# $env:all_proxy="http://127.0.0.1:7890"

# Push the branch first, then the tag
git push origin main
git push origin v<version>
```

Once the tag is pushed, `.github/workflows/release.yml` does exactly two things:
1. Takes the `## <version> - <date>` section out of `CHANGELOG.md`.
2. Creates the GitHub Release for that tag, falling back to GitHub's generated
   commit list when the section is absent.

It does **not** publish to npm and needs no `NPM_TOKEN` secret. Publish yourself
(see section 4).

---

## 3. Automated One-Command Helper

A release helper script is available at `.dsh/skills/release-plugin/scripts/release.mjs`. You can trigger it via npm:

```powershell
# Bump and release a specific version
npm run release 0.13.2
```

This helper automatically handles updating `package.json`, archiving `CHANGELOG.md`, running `typecheck` and `test`, cleaning `lib/`, compiling, committing, and tagging.

---

## 4. Publishing to npm (Manual)

The registry upload is always a manual step. `publishConfig.registry` is pinned to
`https://registry.npmjs.org`, so the mirror in the local `.npmrc`
(`registry.npmmirror.com` on this machine) cannot redirect it.

The mirror's credential does not work against npmjs.org. `~/.npmrc` already carries
an `_authToken` line for npmmirror, so `npm whoami --registry https://registry.npmjs.org`
still answers `E401 Unauthorized` — that is expected, not a broken login. Add a
second, registry-scoped line for npmjs.org (an **Automation** token, so no
interactive OTP is needed):

```text
//registry.npmjs.org/:_authToken=<automation token>
```

The two lines coexist: one is scoped to `registry.npmmirror.com`, the other to
`registry.npmjs.org`. Do not replace the mirror line — the local install depends
on it.

```powershell
# 1. Verify which account the token belongs to
npm whoami --registry https://registry.npmjs.org

# 2. Publish (package.json already pins the registry)
npm publish --access public

# Prereleases need an explicit dist-tag
npm publish --access public --tag alpha
```

`prepack` runs the build, so the tarball always carries a fresh `lib/`. Preview
the file list first with `npm pack --dry-run`.

---

## 5. Traps & Invariants

1. **`lib/` Stale Files**: Never publish without `rm -rf lib && npm run build`. The build cache does not track deleted source files.
2. **Prerelease Tags**: npm 11+ refuses to publish prereleases without an explicit `--tag <dist-tag>`.
3. **Automation Tokens vs Publish Tokens**: Publish with an `Automation` token in `~/.npmrc`; a `Publish` token needs an interactive 2FA OTP the manual flow cannot answer. No CI secret is involved — the token lives only on the publishing machine.
4. **Registry Pinning**: `publishConfig.registry` is what keeps `npm publish` pointed at npmjs.org. Do not remove it, or the local mirror in `.npmrc` becomes the upload target.
