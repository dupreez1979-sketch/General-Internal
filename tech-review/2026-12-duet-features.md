# Claude Duet, feature by feature, against Chief of Staff

Asked on 26 December 2026: research Duet properly and work out how much of Chief of Staff it can replace,
because Anthropic built it and you would rather use theirs than ours.

Seven researchers, one area each, every claim read off Anthropic's own pages that day. Sources at the end.

The honest headline: **Duet can replace the proactive half of Chief of Staff and should. It cannot replace the
other half, and not because we built ours better. Two things Duet does not have are the two things your setup is
built on.**

---

## The three findings that decide everything

### 1. A Duet rule can permit. It cannot forbid.

This is the one that matters most, and it is not close.

Every official description of a Duet rule is a permission to skip asking: "set a standing rule by telling Claude
Duet once which steps it can take without asking". Nothing on any Anthropic page describes a rule that prohibits
an action, and nothing says a prohibition would be enforced.

Sending email in Duet is approval-gated, never blockable: "With your approval, it can send emails from the
accounts you've connected." There are actions Anthropic puts out of reach, but that list is theirs, not yours:
"trading securities, banking actions such as moving money between accounts, and accessing someone else's
account". There is a second list of steps no rule can switch off, which includes paying and deleting an order.
**Sending email is on neither list.**

So you cannot tell Duet "never send an email" and have it hold. The only way to make sending impossible in Duet
is to not connect the mailbox, and even that leaves the cloud browser, which can reach webmail and which no
documented setting stops.

Against that, your rule in this repository is enforced in code: the mail tools are denied by name, and
`accounts.js` blocks the dangerous path twice over. That is a different kind of thing from a setting in someone
else's product.

Worth being precise about the wording too. Every behavioural promise on every Duet page is "designed to", and
Anthropic says so itself: "Some of what's described here is still changing: how often it asks for approval, how
you sign in, and how well the sensitive-information checks tell what's private from what's harmless."

### 2. Duet cannot hold your three mailboxes.

No Anthropic page addresses using two or more accounts of the same kind at once. There is no account selector,
no naming convention, and no documented default for which one an instruction lands in.

The documented way to change which Microsoft account is in use is to disconnect and reconnect: "to switch
between a work or school account and a personal account, disconnect and connect again". On Team and Enterprise
only work or school accounts are supported at all, so a work mailbox and a personal one cannot coexist there.

One thread is worth testing rather than assuming: the admin pages say "If the organization has more than one
Microsoft 365 connector, the tool must be saved on each one", so more than one connector entry can exist. No
page says whether one person can put a different tenant on each.

**This is why Composio is not a side issue. It is the only thing you have that holds three Outlook mailboxes at
once with names you can say out loud.** I confirmed that by running it: Composio refuses an Outlook action that
names no account and lists the three aliases back, and naming NCTI or Monkey Baa returns those exact mailboxes.
So Composio is load-bearing for any Duet plan, and it is also the one place your never-send rule has a hole.
Those two facts are now tied together.

### 3. A project can message into Duet. Nothing else is known to.

**Corrected on 27 December 2026 by Kevin's own test, which overturned what this section first said.** The
documentation says nothing can message into Duet, and that is still true of the documentation. The product does
more.

What the test showed, on one new-type project, "Monkey Baa, Staff, Technology Officer":

- Duet messaged the project and the project answered, with no approval card needed on Duet's side.
- **The reply came back into the Duet chat**, about 11 seconds later. That was the open question this review
  said only Kevin could answer. The answer is yes.
- **The project then messaged Duet first**, unprompted, and it started a turn there. Kevin was shown the text on
  a card and allowed it. The project reports that the Duet chat is listed as "Claude (Duet)" when it looks for
  his other projects, so Duet is an addressable target and not only a sender.
- The project's message reaches Duet itself rather than appearing straight in the chat Kevin reads. He sees it
  when Duet posts about it.

So Duet is a two-way participant with new-type projects. Classic projects can be read from Duet but still cannot
be messaged.

Still unknown, because it was not tested: an API, a webhook, a scheduled task, or an outside app such as the
Chief of Staff connector messaging Duet. There is still no Duet API, no webhook and no URL scheme, and the only
programmatic surface is the Compliance API, which is Enterprise, beta and read only. Anthropic still says in the
present tense: "We're also working to add the ability to email and message Claude Duet on more of the platforms
you use."

**This opens a route that looked closed.** The app cannot call Duet. A project can. A project also keeps its own
scheduled tasks running, and a project can call our connector's tools. So a project could be the relay: its
scheduled task reads what is waiting in the app, then messages Duet. That is a design worth testing, not a thing
known to work. Nobody has tried it.

---

## What Duet can replace, and what it cannot

| Chief of Staff does | Duet | Verdict |
|---|---|---|
| Morning brief | Has one natively, every morning, with priorities and meeting prep | **Replace.** Theirs is better and it is free with the plan. |
| Checking for things that need you | Checks connected apps every few hours, flags what is urgent | **Replace**, with one caveat below. |
| Routines | Set by asking in plain words, run on their own, notify you when done | **Replace**, with real caveats below. |
| Telling you on your phone | Push notifications when background work finishes or needs review, voice, its own iPhone and Mac apps | **Replace.** This is the phone app, and better. |
| Reaching a staff member | Messages a project directly; the reply comes back for project to project | **Replace Hand Over**, once you have upgraded a project and tested it. |
| Mail and calendar across three profiles | No documented support for more than one account of a kind | **Keep ours.** Duet cannot do this. |
| Nothing is sent without you pressing send | Approval cards, but permissive rules only and no prohibition | **Keep ours.** Duet cannot be made to guarantee it. |
| Keeping your organisations apart | Channels "share the same memory"; memory is account-wide | **Keep ours.** See below. |
| Company folders, the folder tree, Design Studio | Nothing comparable. A Make tab holds finished outputs | **Keep ours.** |
| A record of what was approved | Task list only. No approval log on Pro, Max or Ultra | **Keep ours.** |

### On keeping your organisations apart

Duet offers nothing for it. The only sentence Anthropic publishes on channels and memory says the opposite:
separate channels for different topics "share the same memory". There are no Duet profiles, no spaces, no
per-channel memory and no per-organisation scoping inside Duet.

Worse for your purposes, Duet keeps working notes that are not in your account memory and that you cannot see:
"It also keeps some working notes that don't appear in Settings." You cannot read them, correct them or delete
one. The only control is deleting all your Duet data.

The separation Anthropic does offer is at the Claude account level, switching between organisations, and in
projects, where each project has its own memory. Even there the default leaks one way: project memory can be
referenced outside the project unless you turn "Use account memory" off on that project.

Nothing documents what happens when Duet works inside a project. The memory article says Duet "adds to your
memory"; the projects rule says new memory in a project is saved to the project. Neither page reconciles them
for Duet. Treat where Duet writes as unknown.

### Caveats on the parts worth replacing

- **Check-ins are not prompt.** "It checks your accounts at set intervals, so it might not see something urgent
  right away." No interval is published, and nothing outside Duet can prompt a check.
- **Routines run without asking.** "Routines run on their own, so they won't always ask first, but auto mode
  checks important actions." Payment still asks inside a routine. Sending email is not given that protection.
- **Routines cannot be narrowed.** Nothing documents a per-routine permission scope. A routine inherits
  everything and asks less.
- **No routine list is documented.** You create and stop one by asking. There is no documented place they are
  listed or edited. The only switch is Pause all scheduled tasks, which stops the brief and check-ins too.
- **Your model choice does not apply to the background.** "Briefs, check-ins, and scheduled tasks use Claude
  Duet's defaults."
- **It eats the weekly limit.** "Because Claude Duet keeps working while you're away, you may reach your weekly
  limit sooner than with chat alone." At the limit, the brief and check-ins stop unless usage credits are on.
  Anthropic publishes no number for any of this, so it has to be measured in Settings, Usage.
- **Mac calendar and reminders are United States only**, on Pro, Max and Ultra. You are in Australia, so that
  part of the Mac app is not available to you.

---

## The shape that actually works

Duet coordinates. The app stays the gate and keeps the profiles.

Duet already sees all eight of our connector's tools, which you confirmed yourself. Every one of them is safe by
construction: none sends an email or an invitation. So Duet can do the noticing, the chasing and the drafting,
and hand everything to the app through `show_for_approval`, where you press send. That is not a compromise, it is
the division that matches what each side can actually guarantee.

Three things make it real, in order:

1. **Decide the Composio question.** It is now the keystone, not a loose end. It is the only thing that holds
   three mailboxes, and it is the one place a send can get out without the app. Those cannot both stay true.
2. **Done on 27 December.** One staff project was upgraded and messaging works both ways. Before any bulk
   upgrade, read the addendum in `2026-12.md` first: every staff link in the app would break silently, and
   deleting an original permanently deletes its chats.
3. **Then let the phone app go.** The research supports your instinct. Duet's iPhone app does the proactive work
   ours was meant to do, with push notifications and voice, and keeps going when the phone is shut. Ours cannot
   catch that. Nothing is lost that the Mac app does not already hold.

## What only you can check

1. Whether a project's own scheduled task can read the app through our connector and then message Duet. That is
   now the only known candidate for an inbound route, and nobody has tried it.
2. In Duet, does it see the Composio connector, and does it refuse an Outlook action with no account named?
3. In Composio's dashboard, can a connection be held to read-only actions?
4. Settings, **Is The Skin Working** and **How Claude's Page Is Styled**, neither checked this month.

## Where Anthropic's own pages disagree

Worth knowing, because both are current and you may be told either.

- **Asking before messaging a project.** The help centre says Duet "is designed to ask before it messages a
  session, task, or project, unless you choose to always allow it". The launch article says Duet "can message
  your Claude Code sessions and projects without a permission card each time, and Auto mode checks each one".
  These cannot both be the default.
- **The model.** The launch article says Opus 5.5. The product page says "Claude Opus" with no version. Opus 5.6
  shipped on 21 December and no page says whether Duet moved.
- **Connector count.** 6,000 on one page, 15,000 on another.
- **The cloud browser's plans.** Its own page says it is not available on Team. The Duet page says Duet is.

## Pace of change

Three Duet changelog entries since November: one admin controls change on 9 December, the launch on 10 December,
and model choice on 21 December. **November is empty.** Across the rest of Claude the same changelog carried
roughly twenty entries a working week in December. Duet is not moving fast, which cuts both ways: less churn to
chase, and less reason to expect the two gaps above to close soon.

## Sources

All read 26 December 2026.

- [Get started with Claude Duet](https://support.claude.com/en/articles/17631495-get-started-with-claude-duet)
- [Claude Duet safety, privacy and security](https://claude.com/resources/articles/claude-duet-safety-privacy-and-security)
- [Install and use Claude Duet for Mac](https://support.claude.com/en/articles/18942477-install-and-use-claude-duet-for-mac)
- [Work has a new rhythm with Claude Duet](https://claude.com/resources/articles/claude-duet-waitlist-lifted)
- [Claude Duet product page](https://claude.com/product/claude-duet)
- [Let Claude coordinate ongoing work with Projects](https://code.claude.com/docs/en/claude-projects)
- [Use Claude's chat search and memory](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context)
- [Microsoft 365 connector security guide](https://support.claude.com/en/articles/12684923-microsoft-365-connector-security-guide)
- [Microsoft 365 connector](https://claude.com/docs/connectors/microsoft/365)
- [Use the cloud browser in Claude](https://support.claude.com/en/articles/18442783-use-the-cloud-browser-in-claude)
- [Save logins so Claude can sign in for you](https://support.claude.com/en/articles/19073289-save-logins-so-claude-can-sign-in-for-you)
- [How do usage and length limits work](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work)
- [Manage usage credits](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans)
- [Compliance API, sessions](https://platform.claude.com/docs/en/manage-claude/compliance-sessions)
- [Changelog](https://claude.com/changelog)

Two hosts were refused by this session's network while the research ran: `academy.claude.com`, now allowed for
next time, and `privacy.claude.com`, which carries the consumer data retention periods. So no Duet retention
period is stated here, because none is published on a page that could be read. Anthropic publishes no Duet
retention period on its Duet pages at all, and Enterprise custom retention does not name Duet in either its
covered or its excluded list.
