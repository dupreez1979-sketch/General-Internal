# General-Internal

Kevin du Preez's own repository. Three projects live here, each with its own CLAUDE.md:

| Folder | What it is | Read |
|---|---|---|
| `claude-navigator/` | Claude Navigator, a Mac app (Electron) | `claude-navigator/CLAUDE.md` |
| `claude-navigator-phone/` | Chief of Staff, an iPhone app (Swift) | `claude-navigator-phone/CLAUDE.md` |
| `board-storyboard/` | Monkey Baa board storyboard, a single HTML page | `board-storyboard/CLAUDE.md` |

Kevin works on a MacBook Air (M4) and an iPhone. He works across several organisations and keeps them apart.

Everything below applies everywhere in this repository.

## Never send an email

He presses send. Always. Draft it, save it, hand it to him, but never send, reply or forward, and never schedule a send. This is a fail-safe, not a preference: the mail-sending tools are denied in `.claude/settings.json` so that a mistake cannot send anything.

The same goes for anything that reaches other people or cannot be undone:

- Never invite or notify anyone else.
- Never set mail to forward, and never add a mail rule that moves or forwards.
- Never delete anything permanently.
- Creating things in his own calendar is fine. Reads need no approval.

The one exception lives in the app, not here: a Chief of Staff routine may email him through Resend, from a per-profile assistant address, and only ever to himself.

## Secrets

Certificates, passwords, tokens, API keys, the connector's private address and the APNs `.p8` go in exactly three places: GitHub Secrets, Supabase Edge Function secrets, or the app on the device. Never in chat, never in a file in this repository, never in a commit message.

Not secrets, and fine to write down: the Microsoft client ID, the Apple Team ID, the Apple Key ID.

This repository is public. So also: no licensed fonts, no brand artwork or logos, not his phone number, and do not hard-code his email addresses.

## Releases only on "publish"

Commit and push freely. Never cut a release until he says **publish**. The steps are in each app's own CLAUDE.md.

## Writing style

- **Never use em dashes.** Not in code comments, commit messages, documentation, UI copy or chat.
- Australian English spelling.
- Plain, direct language. Short sentences. No jargon he does not already use.
- His words for things, in the apps and in conversation: **profile** (never "company"), **Company folders**, **Meeting**, **Write It**.

## Git

Work on the branch `claude/custom-ui-folder-nav-1vuehx`. Push there, nowhere else, without being asked.

End every commit message with:

```
Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JXcJrC16fYeevKbogeBCP6
```

No pull requests unless he asks for one. A stop hook requires the work to be committed and pushed before a turn ends, so commit as you go.

## GitHub

`gh api` REST only. GraphQL is refused here, so `gh pr`, `gh issue`, `gh repo view` and the other porcelain commands all fail. The `mcp__github__` tools are unavailable except for watching a PR.

## Anthropic API in the apps

Paid API, his own key. Mac uses Haiku 5.5 (`claude-haiku-5-5`) for fast work and Sonnet 5.5 (`claude-sonnet-5-5`) for the rest. The phone uses Haiku only. ElevenLabs is not used.

## Querying logs

Never select `event_message`, or an unmasked `request.url`, from `function_edge_logs`. Those fields carry the connector's private address.
