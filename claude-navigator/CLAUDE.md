# Claude Navigator (Mac app)

An Electron app: Kevin's own folder tree for Claude chats, projects and artifacts, with claude.ai open alongside in a webview. It also holds Chief of Staff on the Mac: mail, calendar, Granola, Monday, and the MCP connector that the phone app and claude.ai talk to.

Read the root `CLAUDE.md` first. It carries the rules that matter most: never send an email, where secrets go, releases only on "publish", never use em dashes.

## The files

| File | Lines | What it holds |
|---|---|---|
| `index.html` | ~23,400 | The entire UI. One inline `<script>`, vanilla JS, one big IIFE. No framework, no build step. |
| `main.js` | ~2,600 | Electron main process. Windows, IPC, the Anthropic API calls, the webview plumbing. |
| `preload.js` | ~180 | The bridge. Everything the renderer can reach is listed here. |
| `accounts.js` | ~350 | Microsoft sign-in and token refresh. `graphBg` is the background-safe Graph call. |
| `mailindex.js` | ~220 | Builds the local mail index from Microsoft Graph, folder by folder. |
| `mailindex-worker.js` | ~225 | The MiniSearch index itself, in a `utilityProcess`. Scoring and ranking live here. |
| `offline.js` | ~260 | The offline layer. |
| `fsync.js` | ~370 | File sync. |
| `granola.js`, `monday.js`, `look.js`, `maillog.js` | small | One concern each. |
| `connector/index.ts` | ~780 | The MCP server, deployed as a Supabase Edge Function. |
| `helper/NavDraft.swift` | | The native helper. Built by `helper/build.sh`. |

Only one runtime dependency: `electron-updater`. `vendor/` holds MiniSearch and the Lucide icon set, both vendored with their licences.

## Editing index.html

23,000 lines in one file, so never rewrite it and never let an edit land on the wrong copy of a line. The idiom is a Python heredoc with a helper that asserts exactly one match, and every write happens at the end, so a failed assertion writes nothing at all:

```bash
python3 - <<'PY'
import io
p = 'claude-navigator/index.html'
s = io.open(p, encoding='utf-8').read()

def rep(a, b):
    global s
    assert s.count(a) == 1, (s.count(a), a[:70])
    s = s.replace(a, b)

rep('old exact text', 'new exact text')

io.open(p, 'w', encoding='utf-8').write(s)
PY
```

Then check it still parses. Node cannot read HTML, so the script blocks have to come out to a **real file** first. Process substitution (`node --check <(...)`) fails with ENOENT:

```bash
python3 -c "
import io, re
s = io.open('claude-navigator/index.html', encoding='utf-8').read()
b = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', s, re.S)
io.open('/tmp/mac.js','w',encoding='utf-8').write('\n;\n'.join(b))
" && node --check /tmp/mac.js
```

The `PostToolUse` hook in `.claude/settings.json` runs exactly this after every edit to `index.html` and blocks on a syntax error, so a broken edit cannot be left behind quietly. It does not catch logic errors. Nothing here has a test runner, so prove behaviour by driving the real code: the mail scoring work was verified by stubbing `process.parentPort` and running `mailindex-worker.js` against thousands of synthetic documents.

`node test/skin.js` checks the skin survives the trip from the window to Claude's page. `node test/mailinline.js` checks the pictures in a signature land in the message body rather than in the file list. `node test/maildelete.js` checks the two kinds of delete stay apart and that Claude is still locked out of the hard one. `node test/mailprofile.js` checks that one profile's accounts never answer for another, and that the people he writes to deliberately do. `node test/mailpeople.js` checks the book of people you write to: that it only ever fills from something Kevin did, that it is one book every profile sees, that a book saved the old way per profile is folded into it, and that every suggestion box reads it before it asks Microsoft. `node test/instrbox.js` checks that a staff member's project instructions land in Claude's Instructions box and nowhere else, and that nobody is marked as set up unless the instructions were read back out of the project; it needs a browser, because the two scripts are page scripts. `node test/calattend.js` checks that people added to a meeting that already exists really are added, and that the message afterwards counts them honestly. `node test/projectgone.js` checks that a staff member whose Claude Project has gone from the account is told so rather than pushed at, and, the harder half, that a project list the app could not trust is never read as proof that a live project is gone. `node test/calcache.js` checks that the kept diary is never a lie: kept whole or not at all, used only for the range it was read for, an account signed out of dropped, and never claiming a read finished. `node test/staffactions.js` checks the tool that reads a staff member's actions back: that asking never makes a folder, that open means what the app's own count means, and that a list too long for one answer falls back to counts rather than stopping half way. `node test/sharechat.js` checks sharing a staff member's open chat with another Claude account of his: that the address goes in the dialog's own email box and never the search box or the chat's message box, that a click nobody was invited by is reported as a failure, and that an address already on the chat is not invited twice; it needs a browser. `node test/sigpaste.js` checks a signature pasted as HTML survives the cleaner and that nothing that runs gets through; it needs a browser, because `sigClean` leans on `DOMParser`, so it drives the real code in Chromium through Playwright rather than in Node. Write tests this way, lifting the real code out of the file with a regex rather than retyping it, so the test cannot pass against a copy that no longer exists.

## Prove it on the page, do not judge it by eye

The skin was dead for several releases while the CSS kept being rewritten, because nothing ever asked the page what had happened. The stylesheet now carries `--nav-skin-live: 1`, which nothing uses, and Settings has **Is The Skin Working**, which reports the whole chain: what the window sent, what main accepted, whether the stylesheet landed, and what the page is really painted with. Three answers, three different faults:

- **no `.cds-root`** on the page: the selector is wrong, Claude renamed things.
- **`.cds-root` but no sentinel**: the stylesheet never went in, or it lost the cascade.
- **sentinel present, page still grey**: Claude no longer paints itself from those variables.

Run that before changing a single declaration. Any webview styling has the same trap, so give it a sentinel too.

## Gotchas that have cost real time

- **`webContents.insertCSS` inserts at USER origin.** Every declaration needs `!important` or the page's own stylesheet wins.
- **A renderer can only reach webviews in its own window.** Anything cross-window goes through `main.js`.
- **A rich box cannot take markup.** The signature editor is a `contenteditable`, so HTML pasted into it arrives as the words of the HTML, and Kevin reasonably concluded the app could not take a signature made anywhere else. The only other way in was the clipboard watcher behind Design in Claude, which only fires on a design made in Claude right then. **Paste HTML** in the signature dialog takes the markup itself, through `sigClean`. Any editor that holds something people also author elsewhere needs a way in for the source.
- **A right-click is not a feature anyone can find.** Everything about a mail account (profiles, signature, rules, automatic replies, shared mailboxes, sign in again, remove it) sat behind a right-click on the account header with nothing on screen to say so, and Kevin reasonably concluded the app could not remove an account. There is now a `⋯` button on the header row as well. Any menu that is the only way to reach something needs a visible button too.
- **There are two deletes, and only Kevin gets the second.** Delete moves the email to Deleted Items with `/move`, and Outlook can get it back. Delete for Good calls `POST /me/messages/{id}/permanentDelete`: the email leaves the mailbox, is not in Deleted Items, and only an administrator could recover it, for a while. It is offered on the toolbar in Deleted Items and Junk, on both right-click menus, on Shift+Delete, and as **Empty This Folder** on those two folders. Every way in goes through `mailPurgeGo`, which asks first, so there is one place the question can be skipped by accident. `accounts.js` already blocks the AI path twice (`AI_NEVER` catches `/permanentDelete`, and a `DELETE` of a message is refused outright), which is the fail-safe for "never delete anything permanently": keep it that way.
- **Graph has no empty-a-folder call.** `mailFolder/permanentDelete` deletes the folder itself, so emptying Deleted Items means listing its messages and purging each one. `mailEmptyFolder` does that 50 at a time, three at a time within each round, stops at the first failure and says what it managed.
- **A signature's pictures are not attachments.** Most senders' logos and social icons arrive as real attachments, often unreferenced and named `image001.png`, so listing every attachment fills the file strip with other people's branding. `mailIsDeco` sets aside a small picture that the client attached for looks and the body never asked for, into `d.deco`, shown as one quiet "pictures from the signature" button. It is never dropped, only folded, and it never applies to a plain-text message, where there is no signature markup and every picture is a real file.
- **`contentId` is not on the base attachment type.** `GET /me/messages/{id}/attachments?$select=...,contentId` is refused with a 400, because `contentId` belongs to `fileAttachment`. The app sees only `ok: false`, so every file on the email vanishes from the reading pane while Forward, which asks differently, still has it. Ask for it as `microsoft.graph.fileAttachment/contentId`. `mailLoadAttachments` now falls back to the base properties if even that is refused, because a rough match on a signature's pictures beats showing no files at all. Any `$select` on a collection of a polymorphic type has this trap.
- **`/me/people` is one mailbox's idea of relevance, not an address book.** Every suggestion box used to ask Graph and nothing else, so a profile on a newer mailbox got nothing useful. Nothing typed in the app was ever written down. There is now a book of its own, `mailState.people`: `mailPeopleSaw` puts people in, `mailPeopleFind` looks them up, and `mailSuggest` is the single door every box goes through, own book first and Graph only to fill the rest. It fills only from something Kevin did himself, a message sent or a meeting saved, never from mail he merely read, and Settings has **People You Write To** to see and prune it. Do not add a suggestion box that asks Graph directly: `test/mailpeople.js` fails if one appears.
- **The book is one book, and that was a correction.** 0.8.50 keyed `mailState.people` by profile, on the reasoning that Kevin keeps his organisations apart. He asked for the opposite and he is right: he writes to the same people from more than one organisation, so a name he has used before has to come up wherever he is. A per-profile book meant an NCTI box could not see somebody he had only ever written to from Monkey Baa, which is the thing the book exists to fix. `mailPeopleAll()` folds a book saved the old way into one flat list the first time it is read, adding the counts together, so nobody is lost on the way through. Keeping organisations apart is about which **mailbox and calendar** are acted on, never about which people he is allowed to be reminded of.
- **The first text box in a dialog is not the box you want.** `FILL_INSTRUCTIONS` typed a staff member's project instructions into `document.querySelector('[role="dialog"] textarea')`, and `SAVE_INSTRUCTIONS` took a Save click as proof. On a dialog with another box before the instructions one (a description, a search) the instructions went into that box, Save was pressed, and `instructionsAt` was recorded: four staff sat on projects with empty instructions and the app never said a word. `INSTR_FIND` now finds the box by its own label, or the heading just above it, or as the only box in the dialog, and refuses to type anywhere when none of those hold. `SAVE_INSTRUCTIONS` presses Save, waits for Claude to close the box, opens it again and compares what is really in there. `cosInstrPush` marks a staff member done only on `saved` or `same`, and says which way it fell short otherwise. Anything else that drives Claude's own page has the same trap: find the control by what it is called, and read back what you changed.
- **A link to something in Claude is not evidence that it is still there.** Each staff member's project was held as a name and an address, in 42 places, and nothing ever asked Claude whether that address still answered. A project deleted or replaced in Claude left `cosInstrPush` driving the pane at a dead page, while the staff list still said “Instructions not added” with an Add button beside it. `cosProjectCheck(n)` now answers from the project list Claude itself gives, and `cosInstrState` reports `gone` ahead of every other state, because nothing can be saved into a project that is not there. Upgrading a project in Claude makes a new one and leaves the original, so the staff member has to be pointed at the new project afterwards: `cosRelink(n, pr)` is the one path that does it, the staff page and the More menu both lead with the `cosProjectMatches` candidate, and the card is shown ahead of “Finish setting up” because a gone project whose instructions were once saved showed no card at all and so looked finished. `cosRelink` forgets `instructionsAt` on purpose: the new project's Instructions box is empty, and a staff member who kept that date would be recorded as set up on an empty box, which is the fault `test/instrbox.js` exists to prevent. The hard half is the opposite mistake: `lib.projects` is replaced only when Claude's projects page actually answered, so an empty list means the scan never got there and a kept list can be weeks old, and either read as proof would mark every staff member dead. Hence `lib.projectsAt`, stamped only where the list is really replaced, and a flat refusal to say `gone` from a list that is empty, unstamped, over a week old, errored or signed out: those answer `unknown`, and the list then behaves exactly as it did before. Anything else that stores a Claude address and acts on it later has the same trap, and the same two halves to get right.
- **A cache of someone's diary is a chance to tell them they are free when they are not.** `calG` was in memory only, so every launch came up blank and stayed blank until the slowest account answered, across every account and every calendar, with one `calRender()` at the very end. Worse, the header's busy line only ever watched the subscribed feeds, so while Microsoft was being read it said nothing at all: a slow diary was indistinguishable from an empty one. The last read is now kept in `claudeNavigator.calCache` and painted at once. Three rules keep it honest, and all three are the kind that look like fussiness until they are missing. It is kept **whole or not at all**: a read where any account errored sets `calG.err` and is never kept, and one too big to store is stored as nothing rather than in part, because a diary missing a meeting looks exactly like a diary with nothing on. It is used **only for the exact range it was read for**, since the range is a month either side and a cache from another month would silently under-report. And it **never sets `calG.at` or `calG.key`**: those two mean a real read finished, reminders fire from the first and the ten-minute refresh keys off it, so a cache that set them would fire reminders for yesterday's diary and then skip the live read altogether. It records `calG.cachedAt` instead, and the header says “Last read 14:32, reading again” rather than passing it off as current. Any cache of something that moves needs that last part: say which it is showing.
- **Everything could put an action on a staff member's list and nothing could read one back.** `show_for_approval` adds actions, `act_on_item` opens and dismisses them, and `check_outcome` reports what became of a hand-over while deliberately withholding what it was and who it was for, within a seven day window. So “what is open for each of my staff” was unanswerable, which is a strange hole in an app whose whole point is that list. `list_actions` closes it, and three things about it are the point rather than the detail. It reads with `nodeOf`, never `staffFolder()`, because `staffFolder()` makes the folder when there is none, so a read-only question would have quietly created a folder for every staff member who has none. “Open” is the app's own meaning, the one behind the Open actions count on screen (a link on their list, not done, not archived, not a Skill, not something they produced), so the tool and the screen cannot disagree. And because the answer is capped at 6000 characters on the way back, a long list that simply stopped would read as a complete one: with 36 staff it does not fit, so it falls back to the count for everyone and says to ask for one profile by name. An ask tool needs nothing new in the connector's plumbing, which hands out `cos_asks` rows by `kind` and takes any text back, but it does need three edits that are easy to miss together: the tool in `ASK_TOOLS`, its arguments validated beside the others, the kind added to the allow-list in `main.js` (line ~2474), and a line in the skill text so Claude knows it exists. Miss the `main.js` one and the app drops the question on the floor, so the call waits its 25 seconds and reports that the Mac did not answer, which looks exactly like a sleeping Mac.
- **A backslash inside one of these page scripts has to be doubled, and nothing tells you otherwise.** The scripts injected into Claude's page are built as template literals, so `\s` in the source reaches the page as plain `s` and `\b` as a backspace character. `SHARE_FIND` was written with single backslashes and `node --check` passed, the file looked right, and the script ran without throwing. What it actually did was strip the letter "s" out of every string it normalised, so "People with access" read as "People with acce", and the regex meant to find the Invite button could never match anything. Only one of eight cases in `test/sharechat.js` failed, which is what made it findable at all: the symptom was a button that was never pressed, three steps away from the cause. `INSTR_FIND` doubles every backslash for this reason. Any new page script must too, and a test that drives it in a real browser is the only thing that catches it, because every static check passes.
- **Inviting somebody to a chat is an outward action, so it is read back.** Claude can share one chat with a named address, and the invitation is tied to that address: it is how Kevin gets a staff member's chat into his other account. `cosShareRows()` lists every open chat across every profile (his decision, taken knowingly: an NCTI chat shared to a Monkey Baa address crosses the line he keeps everywhere else), and `SHARE_CHAT` drives Claude's own Share dialog. It carries both lessons the Instructions box taught, because the ending here is worse. The box is found by what it is called, never as the first field in the dialog: a share dialog holds a search box and the chat's own message box is still behind it, and an email address typed into the wrong one with the button pressed beside it shares the chat with whoever that box was for. And the address is read back out of the dialog afterwards, because a button that was clicked is not proof that anybody was invited: `SHARE_CHAT` answers `failed` when the address never appears, `refused` when Claude says no (on a Team or Enterprise plan, sharing outside the organisation is off by default), and `nobox` when it could not find the field, having typed nothing anywhere. Only `shared` and `already` mean he is on it. An action still sitting at `claude.ai/new` has no chat to share, so those are counted and said out loud rather than offered as a button that would do nothing.
- **`mailVisible()` narrows by profile and `planAccs()` did not.** Every Chief of Staff and connector path runs through `planAccs()`, so a calendar entry could be found in the wrong organisation. `planAccs(pid)` now takes a profile, and `planFind` tries the profile on screen first and the other accounts only if nothing by that name is there that day. Any new path that reaches accounts has to decide which profile it is acting for: `planAccs()` bare means every account, and that is a deliberate choice rather than the default. **`lookup_address` is the deliberate exception**: it answers from the one book and asks every account, because people are not kept apart. A `profile` on it only decides which mailbox Graph is asked first. The connector's own wording for that argument still describes the old narrowing and is due a correction next time it is deployed.
- **A two-step save needs its second step on both paths.** A designed invitation goes up without the people, the picture goes on, and the people are added last, so each of them gets one invitation and it is the finished one. On an edit the second step was never written: `first.attendees` is deleted so Graph keeps the old list, and `last.attendees` was set only for a new meeting. Anybody typed into Invite was dropped with no error, the button still said Send and the toast still said "Meeting changed". Putting the people in a request of their own is also what makes Graph tell only the attendees who changed, so adding one person does not re-invite everybody.
- **Graph cannot save an event quietly.** There is no flag on `PATCH /me/events` that suppresses the update email, so the app must never offer a Save that promises not to tell anyone. The honest control is to say who will be told. An attendees-only request is the one lever: it notifies only the people who changed.
- **Graph's `isInline` and `hasAttachments` both lie.** A forwarded signature logo usually arrives with `isInline` false while the body still asks for it by `cid:`, and a message whose only pictures are inline reports `hasAttachments` false. Decide what to place in the body from the `cid:` links in the body, never from the flags. That was a real bug: the logo came out as a broken-image box with the alt text showing, and sat at the top of the message as a 45 KB attachment.
- **Microsoft Graph `messages/delta` returns oldest first.** For newest-first you need `$orderby=receivedDateTime desc`, which is why the mail index does two passes: a shallow skim of every folder, then a deep read of each.
- **Large Graph attachments come back without an id.** A small attachment (`POST /attachments`, under 3 MB) returns its id; `createUploadSession` chunks do not, so the id has to be looked up afterwards by name and size.
- **The MCP connector speaks two protocol eras.** `MODERN = ["2026-07-28"]` has no initialize handshake and uses `server/discover`; `LEGACY` covers `2025-11-25`, `2025-06-18`, `2025-03-26` and `2024-11-05`. It also does elicitation and MCP-UI (`ui/initialize`, protocol `2026-01-26`). Changing one era's path means checking the other.
- **Build:** hardened runtime, **not** App Sandbox, with `com.apple.security.automation.apple-events` entitled. Entitlements are in `build/entitlements.mac.plist`.

## The Anthropic API

In `main.js`:

- `API_MODEL = 'claude-haiku-5-5'` (line ~2322)
- `API_TIERS` (line ~2436): `fast` is Haiku with a 1,000-token cap, `smart` is `claude-sonnet-5-5` with 4,000
- header `anthropic-version: '2026-10-21'`
- `fast` sends `thinking: { type: 'disabled' }` and `output_config: { effort: 'low' }`

The system prompt is sent as a cached block once it is over `CACHE_MIN` characters, because it is the same
on every call. Below roughly 512 tokens nothing caches and nothing is charged for trying. A `fast` question
over `FAST_MAX` characters is promoted to `smart`: Haiku charges five times as much for every token in a
request once it passes 100,000 tokens, and the answer does not say it happened. There is no streaming.

The running cost in Settings (`API_PRICE`, `fastUse` in `index.html`) prices fresh, cached and written
tokens separately. If you change what is cached, change that too, or the figure quietly understates itself.

## Publishing

Only when Kevin says **publish**. See `.claude/skills/publish/SKILL.md`, or in short:

1. Bump `version` in `package.json` (line 4) and the two `version` lines in `package-lock.json` (lines 3 and 9). All three must match.
2. Commit and push to `claude/custom-ui-folder-nav-1vuehx`.
3. The push to `claude-navigator/package.json` triggers `.github/workflows/claude-navigator-release.yml`, which builds, signs and notarises on `macos-latest` and publishes to the separate public repo `dupreez1979-sketch/claude-navigator-releases`.
4. Watch the run with `gh api`. It usually takes 6 to 10 minutes.

`claude-navigator-releases` is outside this session's GitHub scope, so the published asset cannot be read back from here. A workflow run that finishes with no failed steps is the available evidence.

`RELEASING.md` is the user-facing version of all this, written for Kevin, including the one-time Apple and GitHub setup.

## If a release run fails with no steps

It happened once: a run sat for exactly 15 minutes, logged no runner name and ran zero steps. That is GitHub failing to allocate a macOS runner, not a problem with the code. A healthy run names its runner and its labels. Re-run it rather than changing anything:

```bash
gh api -X POST repos/dupreez1979-sketch/General-Internal/actions/runs/<run-id>/rerun
```
