---
name: tech-review
description: The monthly technology review of Kevin's apps against what Anthropic and the other platforms have actually shipped. Researches the last month online, never from memory, checks each find against the real code, and proposes only what genuinely matters. Use when Kevin asks for the monthly review, the tech review, or asks what is new that the apps should be using. Also use when he asks whether the apps are still up to date, or whether something has been deprecated under them.
---

# The monthly technology review

Two apps, both built on Anthropic's API and the MCP protocol, both moving targets:

| App | Where | What it is |
|---|---|---|
| Claude Navigator | `claude-navigator/` | A Mac app (Electron). Also holds the MCP connector in `connector/index.ts`. |
| Chief of Staff | `claude-navigator-phone/` | An iPhone app (Swift). |

Read the repository's own `CLAUDE.md` files first if they are there. They carry the rules that matter: never send an email, where secrets go, releases only on "publish", never use em dashes.

The job is to keep these two current without churn. Most of what gets announced does not apply to Kevin. The value of this review is in what it rules **out** as much as what it recommends.

## 1. Fix the window, and read what came before

Work out today's date and set the window to the last calendar month, a little wider if the previous review was later than usual. Do not guess the date and do not assume the window from memory.

Then read the previous reviews in `tech-review/` oldest to newest, or at least the last two. They tell you what was already considered and dismissed, what was deferred and why, and what Kevin said no to. Do not re-report something he has already turned down. If he turned it down and the reason has since changed, say that explicitly: "you passed on this in March because X, and X is no longer true."

If `tech-review/` does not exist, this is the first run. Say so in the report and go wider than one month.

## 2. Research. Online, every time.

**Never answer this from your own knowledge.** Your training has a cutoff, the whole point of the review is what happened after it, and a confident wrong answer here is worse than no answer. Every claim in the report carries a date and a source URL. Search in parallel, it is much faster.

Cover at least:

- **Anthropic API changelog and release notes.** New endpoints, new parameters, new headers, changed defaults.
- **Deprecations, sunsets and retirement dates.** This is the most urgent category and the only one with a clock on it. Anything with a date attached goes to the top of the report.
- **Model pricing.** Not just the headline rate: look for tiering, thresholds and anything where the price changes with the size or shape of the request. The apps use Haiku and Sonnet, and Haiku charges five times as much for every token in a request once it passes 100,000 tokens. That sort of cliff is invisible in the response and has to be found by reading, not by watching the bill.
- **Models themselves.** New models, and whether the ones the apps name are still current or still available.
- **Prompt caching, batching and anything else that cuts cost.** Minimums change. Haiku's cacheable prefix went from 4,096 tokens to 512, which changes whether caching is worth doing at all.
- **The MCP specification.** Which revision is current, what is in it, what is now required, and what the connector already claims to support.
- **Claude Code and the Agent SDK**, where they touch how Kevin works.
- **The platforms underneath.** Electron for the Mac app, Swift and iOS for the phone, and Supabase Edge Functions for the connector. Security releases here matter more than features.

If a page will not load, say which one and carry on. Do not fill the gap from memory, and do not present a guess as a finding.

## 3. Check every find against the real code

This is the step that earns the review. **A report about the code is not evidence about the code.**

Tonight's example: a research pass concluded that moving the connector to MCP revision `2026-07-28` was "a breaking rewrite still ahead of him". Grepping `connector/index.ts` showed `server/discover`, `resultType`, `ttlMs`, `cacheScope`, `readOnlyHint`, `destructiveHint` and `Mcp-Name` all already present, and only Tasks missing. The work was done. Reporting the agent's framing would have sent him off on a rewrite he did not need.

So for each candidate, before it goes in the report:

- Grep for it. Is it already there? Half there?
- Does it apply to how the apps actually work? The phone uses Haiku only. ElevenLabs is not used. There is no streaming. A finding about something the apps do not do is not a finding.
- What would it actually cost to adopt, in files touched?

Record the answer either way. "Already done" is a useful line in the report, because it stops the same suggestion coming back next month.

## 4. Check the apps are still working, not just still current

Being up to date is not the same as being correct. Three things to ask Kevin to paste, since only his Mac can see them:

- Settings, **Is The Skin Working**. Says whether the skin genuinely lands on Claude's page.
- Settings, **How Claude's Page Is Styled**. Says whether Claude has renamed the variables the skin depends on. This one is the early warning: the skin is built on `.cds-root` and `--cds-*`, and Claude can rename those at any time without telling anyone.
- The running API cost in Settings, against what he expected to spend.

And run whatever tests the repository has, for example `node claude-navigator/test/skin.js`.

Note that **claude.ai cannot be probed from a cloud container.** It sits behind a bot challenge, so a headless browser gets "Just a moment..." and nothing else. Only Kevin's app, signed in, can see the real page. Ask him rather than concluding anything from a failed fetch.

## 5. Triage, then write it short

Four buckets, in this order. Anything that does not fit a bucket does not go in the report.

1. **Will break, or is already costing money.** Deprecations with dates, pricing cliffs, security releases. These are not suggestions.
2. **Worth doing.** Real benefit, small change, nothing to decide. Say what it costs in files touched.
3. **His call.** A genuine trade-off, or something that changes how the apps behave. Give him the options and a recommendation, not a survey.
4. **Ruled out.** One line each, with the reason. This is the bucket that keeps the review honest and stops next month repeating it.

Write it in his style: plain, direct, short sentences, Australian English, and **never an em dash**. No jargon he does not already use. If the honest answer is "nothing this month needs doing", that is a good month and a good report. Do not pad it.

Save it as `tech-review/YYYY-MM.md` and commit it, so next month's run can read it.

## 6. Only then, build

Report first. Implement what he picks, nothing else. Do not start work during the research pass because something looked obviously right.

When you do build:

- **Prove it works on the real thing. Never judge it by eye.** The skin on the Claude pane was dead for several releases while the CSS kept being rewritten, because nothing ever asked the page what had happened. The actual fault was one `!!` in the bridge that turned the colours into `true`. If a change reaches into something you cannot see, put a sentinel in it that you can ask about, like `--nav-skin-live: 1`.
- **Test by lifting the real code out of the file**, with a regex, rather than retyping it. A test against a retyped copy passes while the shipped code is broken. `claude-navigator/test/skin.js` is the pattern, including a case that proves the test would have caught the bug it was written for.
- **Follow the money.** If a change touches how the API is called, check the running cost tracker still tells the truth. Prompt caching changed what `input_tokens` means, which would have quietly understated his spend.
- `index.html` is one 23,000 line file. Patch it with the Python heredoc idiom in `claude-navigator/CLAUDE.md`, never a rewrite.

## 7. Releases

**Never cut a release unless Kevin says the word "publish".** Commit and push freely, bump a version number for no other reason. The steps are in `.claude/skills/publish/SKILL.md` and in each app's `CLAUDE.md`.

## What to be suspicious of

- Your own memory of the API. Check it.
- A subagent's conclusion about the code. Grep it.
- A finding that sounds impressive. Ask who it helps.
- A long list. Tonight's full review produced 84 findings and exactly two were worth doing. A review that recommends everything has not done the triage.
