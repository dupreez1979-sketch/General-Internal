---
name: publish
description: Cut a release of Claude Navigator (Mac) or Chief of Staff (phone). Use only when Kevin says "publish". Bumps the version in the right files, pushes, starts the workflow and watches it to the end.
---

# Publishing a release

Only run this when Kevin has said **publish**. Never cut a release off your own judgment, and never bump a version as part of ordinary work.

If he said "publish" without naming an app, publish whichever one has unreleased commits. If both do, ask which.

## Before anything

1. The working tree must be clean and everything committed and pushed. If it is not, commit and push first.
2. Check what is actually unreleased:

```bash
git log --oneline origin/claude/custom-ui-folder-nav-1vuehx -15
```

3. Say in one line what is about to ship, so he can stop you if it is the wrong set of changes.

## Mac: Claude Navigator

Three version numbers have to match, in two files:

| File | Line | Field |
|---|---|---|
| `claude-navigator/package.json` | 4 | `"version"` |
| `claude-navigator/package-lock.json` | 3 | `"version"` |
| `claude-navigator/package-lock.json` | 9 | `"version"` (inside `packages[""]`) |

Bump the patch number unless he asks otherwise. Verify all three afterwards:

```bash
grep -n '"version"' claude-navigator/package.json claude-navigator/package-lock.json | head
```

Commit and push. The push to `claude-navigator/package.json` is itself the trigger for `.github/workflows/claude-navigator-release.yml`. There is nothing to dispatch.

Watch it:

```bash
gh api repos/dupreez1979-sketch/General-Internal/actions/workflows/claude-navigator-release.yml/runs --jq '.workflow_runs[0] | {id, status, conclusion, created_at}'
```

It builds, signs and notarises on `macos-latest` and publishes to the separate public repo `dupreez1979-sketch/claude-navigator-releases`. Usually 6 to 10 minutes.

`claude-navigator-releases` is outside this session's GitHub scope, so the asset itself cannot be read back. A run that completes with no failed steps is the evidence available. Say so plainly rather than claiming the download was checked.

### A run that fails with no steps

If a run sits for about 15 minutes, logs no runner name and runs zero steps, GitHub failed to give it a macOS runner. Nothing is wrong with the code. Confirm by comparing against a healthy run, which names its runner and its labels:

```bash
gh api repos/dupreez1979-sketch/General-Internal/actions/runs/<run-id>/jobs --jq '.jobs[] | {name, conclusion, runner_name, labels, steps: (.steps | length)}'
```

Then re-run it rather than changing anything:

```bash
gh api -X POST repos/dupreez1979-sketch/General-Internal/actions/runs/<run-id>/rerun
```

## Phone: Chief of Staff

One version number: `MARKETING_VERSION` in `claude-navigator-phone/project.yml`, line 24. The build number looks after itself, from the workflow run number.

Bump it, commit, push. The push only runs the build check. TestFlight needs a hand dispatch:

```bash
gh api -X POST repos/dupreez1979-sketch/General-Internal/actions/workflows/claude-navigator-phone.yml/dispatches -f ref=claude/custom-ui-folder-nav-1vuehx
```

Then watch for the `testflight` job, not just `build`:

```bash
gh api repos/dupreez1979-sketch/General-Internal/actions/workflows/claude-navigator-phone.yml/runs --jq '.workflow_runs[0] | {id, status, conclusion, event}'
```

If it fails during signing, read `claude-navigator-phone/CLAUDE.md` on the certificate cap before touching the workflow.

## When it is done

Tell him the version number, what shipped, and how it will reach him: the Mac app updates itself within a few hours, or straight away from **… › Check for Updates…**; the phone build appears in TestFlight once Apple has processed it.
