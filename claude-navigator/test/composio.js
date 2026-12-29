// Does each profile carry its own Composio account, and does nothing leak between profiles?
//
// Composio holds every one of Kevin's mailboxes at once and acts in none of them unless it is told which. That
// makes the account name part of what a profile IS, like its mail accounts, not a setting off to one side. This
// checks the one place every surface reads before it acts for a profile, list_staff, and checks the save path
// on both of its branches, because a second step written on one path only has bitten this app before.
//
// The code under test is lifted out of index.html with a regex, never retyped, so the test cannot pass against
// a copy that no longer ships.
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('FAIL: ' + m); } };
const eq = (a, b, m) => ok(a === b, `${m}\n  got:    ${JSON.stringify(a)}\n  wanted: ${JSON.stringify(b)}`);

function cut(from, to) {
  const i = src.indexOf(from);
  if (i < 0) throw new Error('not found in index.html: ' + from.slice(0, 60));
  const j = src.indexOf(to, i + from.length);
  if (j < 0) throw new Error('end not found after: ' + from.slice(0, 60));
  return src.slice(i, j);
}

// ----- The real list_staff answer, lifted whole -----
const body = cut("if (q.kind === 'list_staff') {", "if (q.kind === 'lookup_address')");
const answer = new Function('profiles', 'cos', 'q', `${body}\nreturn null;`);

const team = (...names) => ({ nodes: names.map(n => ({ kind: 'staff', name: n, role: n + "'s job" })) });

// Two profiles with a Composio account, one without. This is Kevin's real shape: he keeps organisations apart.
const PROFS = [
  { id: 'p1', name: 'Monkey Baa', composio: 'Monkey Baa' },
  { id: 'p2', name: 'NCTI', composio: 'NCTI' },
  { id: 'p3', name: 'Personal' },
];
const COS = { teams: { p1: team('Ana'), p2: team('Bo'), p3: team('Cy') } };
const out = answer(() => PROFS, COS, { kind: 'list_staff' });

ok(/Monkey Baa \(Composio account: Monkey Baa\):/.test(out), 'the profile heading names its own Composio account');
ok(/NCTI \(Composio account: NCTI\):/.test(out), 'the second profile names its own account too');
ok(/^Personal:/m.test(out), 'a profile with no Composio account is named plainly, with no empty brackets');
ok(!/Personal \(Composio/.test(out), 'a profile with no account gets no Composio label');
ok(/name its Composio account on the call/.test(out), 'the answer says the account has to be named');
ok(/refuse an action that names none/.test(out), 'the answer says Composio refuses rather than guessing');
ok(/Never act in one profile/.test(out), 'the answer warns against acting in the wrong mailbox');

// The staff still come through, and under the right profile.
ok(/Monkey Baa \(Composio account: Monkey Baa\):\n- Ana/.test(out), 'Ana is under Monkey Baa');
ok(/NCTI \(Composio account: NCTI\):\n- Bo/.test(out), 'Bo is under NCTI');
ok(!/Monkey Baa[\s\S]*?- Bo[\s\S]*?\n\nNCTI/.test(out), 'no staff member appears under the wrong profile');

// One account name must never be offered for another profile. This is the leak that matters.
const mb = out.slice(out.indexOf('Monkey Baa'), out.indexOf('NCTI'));
ok(!/NCTI/.test(mb), "NCTI's account name never appears in the Monkey Baa section");

// ----- Nothing at all set up: the old answer is untouched -----
eq(answer(() => [], { teams: {} }, { kind: 'list_staff' }), 'He has no staff set up in the app yet.',
  'with no profiles the answer is unchanged');

// ----- No Composio anywhere: no guidance line, so nobody is told to name an account that does not exist -----
const bare = answer(() => [{ id: 'p1', name: 'Monkey Baa' }], { teams: { p1: team('Ana') } }, { kind: 'list_staff' });
ok(!/Composio/.test(bare), 'with no Composio accounts the word never appears');
eq(bare, "Monkey Baa:\n- Ana: Ana's job", 'the plain answer is exactly as it was before this change');

// ----- A profile set up but with no staff still must not strand its account -----
const noStaff = answer(() => [{ id: 'p1', name: 'Monkey Baa', composio: 'Monkey Baa' }], { teams: {} }, { kind: 'list_staff' });
eq(noStaff, 'He has no staff set up in the app yet.', 'a profile with an account but no staff falls back cleanly');

// ----- The save path, on both branches -----
// Lifted as source, because it lives in a dialog close handler that needs a real document. What matters is that
// each branch is there at all: the edit branch and the create branch are written in different places, and a
// second step put on only one of them is exactly how the meeting attendees bug happened.
const close = cut("pdlg.addEventListener('close'", "$('profileDelete').addEventListener");
ok(/const cmp = \(\(\) => \{ const el = \$\('profileComposio'\);/.test(close), 'the value is read from the field');
ok(/\.trim\(\)\.slice\(0, 80\)/.test(close), 'the value is trimmed and bounded');
ok(/if \(cmp\) pf\.editing\.composio = cmp; else delete pf\.editing\.composio;/.test(close),
  'editing a profile saves the account, and clearing the field removes it');
ok(/if \(cmp\) p\.composio = cmp;/.test(close), 'creating a profile saves the account too');
eq((close.match(/composio/g) || []).length, 4, 'the account is handled on both branches and nowhere else');

// ----- The field exists, and is in the Mail pane where the accounts are -----
const pane = cut('<div class="ppane" data-pane="mail"', '<div class="dlg-actions">');
ok(/id="profileComposio"/.test(pane), 'the field is in the Mail pane, beside the accounts it belongs to');
ok(/Composio holds every mailbox at once/.test(pane), 'the field says why it is needed');
ok(/\$\('profileComposio'\)\.value = \(p && p\.composio\) \|\| ''/.test(src), 'the dialog fills the field when it opens');

// ----- The phone and the connector get it on the profile too -----
ok(/composio: p\.composio \|\| ''/.test(src), 'the profile payload carries the account');

// ----- House rules -----
ok(!/\u2014/.test(body + close + pane), 'no em dashes in any of the code this test touches');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
