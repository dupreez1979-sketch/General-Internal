// Is a staff member's Claude Project still there, and does the app ever say so when it cannot know?
//
// The app held each staff member's project as a name and an address and never asked Claude whether that address
// still answered. A project deleted or replaced in Claude left cosInstrPush driving the Claude pane at a dead page,
// and the staff list still said "Instructions not added" with an Add button, so nothing ever told Kevin the link
// was dead. That matters most right before a bulk project upgrade, which is exactly when links break.
//
// The danger in the fix is the opposite mistake: calling a live project gone. The project list is replaced only
// when Claude's projects page actually answered, so an empty list means the scan never got there, and a kept list
// can be weeks old. Either would mark every staff member dead. So the rule this test holds is: say 'gone' only from
// a list that is complete and recent, and say 'unknown' for everything else.
//
// Both functions are lifted out of index.html with a regex, never retyped, so the test cannot pass against a copy
// that no longer ships.
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('FAIL: ' + m); } };
const eq = (a, b, m) => ok(a === b, `${m}\n  got:    ${JSON.stringify(a)}\n  wanted: ${JSON.stringify(b)}`);

function cut(from, to) {
  const i = src.indexOf(from);
  if (i < 0) throw new Error('not found: ' + from.slice(0, 60));
  const j = src.indexOf(to, i + from.length);
  if (j < 0) throw new Error('end not found after: ' + from.slice(0, 60));
  return src.slice(i, j);
}

const body = cut("  // Whether a staff member's Claude Project is still in his account.", '  function cosInstrCheck() {');
ok(/function cosProjectCheck/.test(body), 'the lifted block holds cosProjectCheck');
ok(/function cosInstrState/.test(body), 'the lifted block holds cosInstrState');

// The real code, with only the things it reaches out to stubbed.
const build = (lib) => new Function('lib', 'nodeOf', 'staffSkillSig', 'connOnFlag', `
  ${body}
  return { cosProjectCheck, cosInstrCheck: null, cosInstrState, projKey, COS_PROJECT_FRESH };`)(
  lib, () => ({ id: 'f1' }), () => 'sig', () => true);

const NOW = Date.now();
const good = (over = {}) => Object.assign({
  signedIn: true, error: null, projects: [{ name: 'Monkey Baa EA', url: 'https://claude.ai/project/aaa111' }],
  projectsAt: NOW - 60e3,
}, over);
const staff = (url, over = {}) => Object.assign({
  id: 's1', kind: 'staff', name: 'Dana', folderId: 'f1', instructionsAt: NOW - 86400e3, instructionsSkills: 'sig',
  claudeProject: url ? { name: 'Monkey Baa EA', url } : undefined,
}, over);

// ---- it is there ----
{
  const { cosProjectCheck } = build(good());
  eq(cosProjectCheck(staff('https://claude.ai/project/aaa111')).k, 'live', 'a project in the list is live');
  eq(cosProjectCheck(staff('https://claude.ai/project/aaa111/')).k, 'live', 'a trailing slash is still the same project');
  eq(cosProjectCheck(staff('https://claude.ai/project/aaa111?tab=files')).k, 'live', 'a query string is still the same project');
  eq(cosProjectCheck(staff('https://claude.com/project/aaa111')).k, 'live', 'the other Claude domain is still the same project');
  eq(cosProjectCheck(staff('https://claude.ai/project/AAA111')).k, 'live', 'the id is matched whatever its case');
}

// ---- it is not there ----
{
  const { cosProjectCheck } = build(good());
  eq(cosProjectCheck(staff('https://claude.ai/project/zzz999')).k, 'gone', 'a project absent from a good list is gone');
  eq(cosProjectCheck(staff('https://claude.ai/project/aaa11')).k, 'gone', 'a project id is matched whole, not as a prefix');
}

// ---- when it must refuse to answer ----
// Each of these once marked, or would have marked, every staff member as dead.
{
  const cases = [
    ['an empty project list (the scan never reached the projects page)', good({ projects: [] })],
    ['no project list at all', good({ projects: undefined })],
    ['a list that was never stamped', good({ projectsAt: 0 })],
    ['a list read over a week ago', good({ projectsAt: NOW - 8 * 864e5 })],
    ['not signed in to Claude', good({ signedIn: false })],
    ['Claude\u2019s lists could not be read', good({ error: 'projects page timed out' })],
  ];
  for (const [why, lib] of cases) {
    const { cosProjectCheck } = build(lib);
    eq(cosProjectCheck(staff('https://claude.ai/project/zzz999')).k, 'unknown', `says unknown, never gone, with ${why}`);
    ok(cosProjectCheck(staff('https://claude.ai/project/zzz999')).why.length > 0, `says why it cannot tell with ${why}`);
  }
  // Just inside a week is still trusted, so the check does not go quiet a day early.
  const { cosProjectCheck } = build(good({ projectsAt: NOW - 6 * 864e5 }));
  eq(cosProjectCheck(staff('https://claude.ai/project/zzz999')).k, 'gone', 'a list read six days ago is still trusted');
}

// ---- an address that is not a project ----
{
  const { cosProjectCheck } = build(good());
  eq(cosProjectCheck(staff('https://claude.ai/new')).k, 'unknown', 'a non-project address is unknown, not gone');
  eq(cosProjectCheck(staff(null)).k, 'none', 'no project at all is none');
  eq(cosProjectCheck(null).k, 'none', 'no staff member at all is none');
}

// ---- what the staff list then says ----
{
  const live = build(good()), dead = build(good());
  eq(live.cosInstrState(staff('https://claude.ai/project/aaa111'), true).k, 'ok', 'a live project with current instructions is ok');

  const st = dead.cosInstrState(staff('https://claude.ai/project/zzz999'), true);
  eq(st.k, 'gone', 'a dead project is reported as gone');
  eq(st.go, 'Relink\u2026', 'and the one thing to do is relink it, not add instructions');
  ok(/no longer in your Claude account/.test(st.why), 'and it says plainly that the project is not in Claude');
  ok(!/\u2014/.test(st.why + st.say + st.go), 'no em dashes');

  // The bug that started this: a dead project whose instructions were never added used to offer Add, which
  // drove the Claude pane at a page that is not there. Gone has to outrank every other state.
  const never = dead.cosInstrState(staff('https://claude.ai/project/zzz999', { instructionsAt: 0 }), true);
  eq(never.k, 'gone', 'gone outranks "instructions not added"');
  const stale = dead.cosInstrState(staff('https://claude.ai/project/zzz999', { instructionsSkills: 'old' }), true);
  eq(stale.k, 'gone', 'gone outranks "out of date"');

  // And with nothing to go on, the list behaves exactly as it did before this change.
  const unsure = build(good({ projects: [] }));
  eq(unsure.cosInstrState(staff('https://claude.ai/project/zzz999', { instructionsAt: 0 }), true).k, 'todo',
    'with no trustworthy list the list says what it always said');
  eq(unsure.cosInstrState(staff('https://claude.ai/project/zzz999'), true).k, 'ok',
    'and a staff member is never knocked off up-to-date by a check that could not run');
}

// ---- the wiring around it ----
{
  ok(/if \(st\.k === 'ok'\) ok\+\+; else if \(n\.claudeProject && st\.k !== 'gone'\) behind\.push/.test(src),
    'Update All leaves out the staff whose projects are gone');
  ok(/if \(cosProjectCheck\(n\)\.k === 'gone'\)[\s\S]{0,220}?return done\('gone'\);/.test(src),
    'cosInstrPush refuses a gone project itself, whichever way it was reached');
  ok(/if \(r === 'gone'\) \{ gone\.push\(n\); continue; \}/.test(src),
    'and a run of them counts those separately instead of stopping dead');
  ok(!/if \(r === 'gone'\)[\s\S]{0,80}delete \w+\.instructionsAt/.test(src),
    'a gone project never has its record cleared, the way a failed save does');
  ok(/if \(k === 'projects'\) lib\.projectsAt = Date\.now\(\)/.test(src),
    'the projects list is stamped only where it is actually replaced');
  ok(/projectsAt: lib\.projectsAt/.test(src), 'and that stamp is kept between launches');
}

// ---- relinking them onto the project that replaced the old one ----
// Upgrading a project in Claude makes a new one and leaves the original, so after the old address stops
// answering the app has to be pointed at the new project. The thing that must not be got wrong is the
// instructions: the new project's Instructions box is empty, so a staff member who kept instructionsAt
// would be recorded as set up on an empty box, which is the exact fault instrbox.js exists to prevent.
{
  const relink = cut('  function cosRelink(n, pr) {', '\n  // One More menu');
  ok(/delete n\.instructionsAt/.test(relink), 'relinking forgets the instructions, because the new project has none');
  ok(/cosStartSetup\(n\)/.test(relink), 'and starts the setup that writes them into it');

  let said = null, started = null;
  const fn = new Function('cosChange', 'cosStartSetup', `${relink} return cosRelink;`)(
    (apply, msg) => { apply(); said = msg; }, (n) => { started = n; });

  const n = staff('https://claude.ai/project/zzz999');
  fn(n, { name: 'Monkey Baa \u00b7 Staff \u00b7 Dana', url: 'https://claude.ai/project/new777' });
  eq(n.claudeProject.url, 'https://claude.ai/project/new777', 'the staff member now points at the new project');
  eq(n.claudeProject.name, 'Monkey Baa \u00b7 Staff \u00b7 Dana', 'under its own name');
  eq(n.instructionsAt, undefined, 'and their old instructions date is gone, not kept');
  ok(started === n, 'their setup is started so the instructions are written in');
  ok(/now uses/.test(said || ''), 'and it says what changed');
  ok(!/\u2014/.test(said || ''), 'no em dashes');

  // A project with no name of its own must still be linkable, not land as "undefined".
  const n2 = staff('https://claude.ai/project/zzz999');
  fn(n2, { url: 'https://claude.ai/project/new888' });
  eq(n2.claudeProject.name, 'Claude project', 'a project with no name gets a plain one');
}

// ---- the wiring for the relink ----
{
  ok((src.match(/function cosRelink\(n, pr\)/g) || []).length === 1, 'there is one relink path, not several');
  ok(!/n\.claudeProject = \{ name: pr\.name \|\| 'Claude project'[\s\S]{0,120}cosStartSetup\(n\); \} \}\)\)/.test(src),
    'the old inline copy in the menu was replaced by it, so the two cannot drift');
  ok(/const goneNow = cosProjectCheck\(n\)\.k === 'gone', goneMatch = goneNow \? cosProjectMatches\(n\) : \[\]/.test(src),
    'the menu only suggests replacements when the project has actually gone');
  ok(/if \(cosUi\.setupFor !== n\.id && cosProjectCheck\(n\)\.k === 'gone'\) \{/.test(src),
    'the staff member\u2019s own page says it');
  ok(/cosProjectCheck\(n\)\.k === 'gone'\) \{[\s\S]{0,2000}?\}\n    else if \(cosUi\.setupFor !== n\.id && \(!n\.claudeProject \|\| !n\.instructionsAt\)\)/.test(src),
    'and says it ahead of the finish-setting-up card, which is the case that looked finished');
  ok(/\.cos-setup\.gone \{/.test(src), 'and the card reads as a fault rather than as something to do');
}

// ---- the list has to work as the worksheet for upgrading projects ----
// Working through the staff one at a time means the list must say which project each row is about, must
// not imply a check it never made, and must not offer to open a project that is not there.
{
  ok(/Project not checked, because \$\{pc\.why\}/.test(src),
    'a row says when the project could not be checked, instead of letting "Up to date" imply it was');
  ok(/n\.claudeProject \? `Project: \$\{n\.claudeProject\.name\}` : ''/.test(src),
    'and names the project the row is about');
  ok(/if \(n\.claudeProject && n\.claudeProject\.url && pc\.k !== 'gone'\)/.test(src),
    'Open is offered only for a project that is actually there');
  ok(/\.ic-open \{/.test(src), 'and it is sized as a quiet secondary button');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
