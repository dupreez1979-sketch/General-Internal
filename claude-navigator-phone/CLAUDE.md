# Chief of Staff (iPhone app)

A small Swift app. It shows Claude in a webview, signed in once and staying signed in, and adds the things a phone is good for: voice, Drive mode, chimes, Siri, local storage.

Read the root `CLAUDE.md` first. It carries the rules that matter most: never send an email, where secrets go, releases only on "publish", never use em dashes.

## The files

There is no `.xcodeproj` in the repository. XcodeGen builds it from `project.yml` on GitHub's Mac, so `project.yml` is the project.

| File | What it holds |
|---|---|
| `project.yml` | The whole Xcode project: target, version, entitlements, Info.plist keys |
| `Sources/App.swift` | The app and its webview |
| `Sources/Voice.swift`, `Hearing.swift`, `Drive.swift`, `Chime.swift`, `Siri.swift` | Speech, listening, Drive mode, sounds, Siri |
| `Sources/Mail.swift`, `Local.swift`, `Fast.swift` | Mail, local storage, the fast path |
| `Web/index.html` | The page the app loads |
| `ExportOptions.plist` | Export settings for TestFlight |

Bundle id `com.dupreez.claude-navigator-phone`, display name "Chief of Staff", iOS 16 and up, iPhone only, portrait and both landscapes. `aps-environment: production`, so push goes to the production APNs.

The phone uses Haiku only.

## Publishing

Only when Kevin says **publish**. See `.claude/skills/publish/SKILL.md`, or in short:

1. Bump `MARKETING_VERSION` in `project.yml` (line 24).
2. Commit and push to `claude/custom-ui-folder-nav-1vuehx`. That alone only runs the build check.
3. Then dispatch the workflow by hand to send it to TestFlight:

```bash
gh api -X POST repos/dupreez1979-sketch/General-Internal/actions/workflows/claude-navigator-phone.yml/dispatches -f ref=claude/custom-ui-folder-nav-1vuehx
```

`.github/workflows/claude-navigator-phone.yml` has two jobs. `build` runs on every push that touches this folder: XcodeGen, then an unsigned simulator build, no secrets. `testflight` runs **only** on `workflow_dispatch`, needs `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8`, and signs with team `484VNWY9P3`. `CURRENT_PROJECT_VERSION` comes from the run number, so the build number looks after itself.

## The signing-certificate trap

Automatic signing asks Apple for a new development certificate on every run, because each runner is a fresh Mac with an empty keychain. Apple caps how many certificates an account may hold, and once the cap is hit nothing signs at all. Naming the identity by hand is refused as a conflict with automatic signing, so it cannot be fixed in the workflow. The cure is either to revoke unused certificates at developer.apple.com, or to move to manual signing with the certificate kept in GitHub Secrets.

If a TestFlight run fails on signing, check the certificate count before changing anything else.

The Apple Team ID and Key ID are not secrets. The `.p8` key file itself is, and only ever lives in GitHub Secrets.
