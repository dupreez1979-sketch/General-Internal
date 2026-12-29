// Reading a staff member's actions back out of the app.
//
// Three things make this tool honest rather than merely useful, and this test holds all three.
//  1. It must not change his tree. staffFolder() MAKES the folder when there isn't one, so a question that used
//     it would quietly create folders for every staff member who has none. It must read with nodeOf.
//  2. "Open" must mean what the app's own Open actions count means, or the number here and the number on his
//     screen disagree and one of them is wrong.
//  3. It must never be cut in the middle. The answer is capped at 6000 characters on the way back, so a long
//     list that simply stops would look like a complete list. It falls back to counts instead, and says so.
//
// The branch is lifted out of index.html with a regex, never retyped.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const conn = fs.readFileSync(path.join(__dirname, '..', 'connector', 'index.ts'), 'utf8');
const mainjs = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('FAIL: ' + m); } };
const eq = (a, b, m) => ok(a === b, `${m}\n  got:    ${JSON.stringify(a)}\n  wanted: ${JSON.stringify(b)}`);
const has = (t, sub, m) => ok(String(t).includes(sub), `${m}\n  not found in:\n${String(t).slice(0, 700)}`);

function cut(from, to) {
  const i = src.indexOf(from);
  if (i < 0) throw new Error('not found: ' + from.slice(0, 60));
  const j = src.indexOf(to, i + from.length);
  if (j < 0) throw new Error('end not found');
  return src.slice(i, j);
}
const branch = cut("    if (q.kind === 'list_actions') {", "    if (q.kind === 'lookup_address') {");
ok(/list_actions/.test(branch) && branch.length > 400, 'the branch was lifted');

// ---- 1. it must never make a folder ----
ok(!/staffFolder\s*\(/.test(branch), 'it never calls staffFolder(), which would make a folder just by asking');
ok(/nodeOf\(/.test(branch), 'it reads the folder with nodeOf instead');

// ---- the world the branch runs in ----
const L = (name, over = {}) => Object.assign({ id: 'i' + name, type: 'link', name, done: false }, over);
let madeFolder = 0;
function run(q, world) {
  const nodes = world.nodes;
  const fn = new Function('profiles', 'cos', 'nodeOf', 'workItems', 'inSkills', 'inArchive', 'isOutputItem', 'staffFolder', 'q',
    `const a = q.args || {};\n${branch}\nreturn '(no branch)';`);
  return fn(
    () => world.profiles,
    { teams: world.teams },
    id => nodes[id] || null,
    f => (f && f.children) || [],
    id => !!(world.skills || []).includes(id),
    id => (world.archived || []).includes(id) ? { archiveFolder: true } : null,
    x => !!x.isOut,
    () => { madeFolder++; return null; },      // if this is ever called the first check already failed
    q);
}
const world = () => ({
  profiles: [{ id: 'p1', name: 'Monkey Baa' }, { id: 'p2', name: 'NCTI' }],
  teams: {
    p1: { nodes: [
      { kind: 'staff', name: 'Board Secretary', id: 's1', folderId: 'f1' },
      { kind: 'staff', name: 'Technology Officer', id: 's2', folderId: 'f2' },
      { kind: 'staff', name: 'Chief of Staff', id: 's0', folderId: 'f0', chief: true },
    ] },
    p2: { nodes: [{ kind: 'staff', name: 'Finance Officer', id: 's3', folderId: 'f3' }] },
  },
  nodes: {
    f1: { type: 'folder', children: [
      L('Draft the February board pack'),
      L('Chase the interest declarations'),
      L('Lodge the annual return', { done: true, doneAt: Date.parse('2026-12-20T02:00:00Z') }),
      L('Old minutes', { id: 'arch1' }),
      L('Board pack final.docx', { isOut: true }),
      L('How to run a board meeting', { id: 'skill1' }),
      { id: 'notalink', type: 'file', name: 'scan.pdf' },
    ] },
    f2: { type: 'folder', children: [L('Upgrade the staff projects')] },
    f3: { type: 'folder', children: [] },
    f0: { type: 'folder', children: [L('Should never be counted')] },
  },
  archived: ['arch1'], skills: ['skill1'],
});

// ---- 2. open means what the app means ----
{
  const w = world();
  const t = run({ kind: 'list_actions', args: {} }, w);
  eq(madeFolder, 0, 'no folder was made just by asking');
  has(t, '3 staff, 3 open actions', 'the chief is left out of the count, so three and not four');
  has(t, '- Board Secretary: 2 open', 'the done, archived, output, Skills and non-link items are all left out');
  has(t, 'Draft the February board pack', 'an open action is written out');
  has(t, 'Chase the interest declarations', 'and so is the other one');
  ok(!t.includes('Lodge the annual return'), 'a finished action is not open');
  ok(!t.includes('Old minutes'), 'an archived action is not open');
  ok(!t.includes('Board pack final.docx'), 'something they produced is not an action');
  ok(!t.includes('How to run a board meeting'), 'a Skill is not an action');
  ok(!t.includes('scan.pdf'), 'a file on their folder is not an action');
  ok(!t.includes('Should never be counted'), 'the chief of staff is not one of his staff');
  has(t, '- Finance Officer: nothing open', 'somebody with nothing on still appears, said plainly');
  has(t, 'Monkey Baa', 'grouped under the profile');
  has(t, 'NCTI', 'and the other profile');
  ok(!/closed/.test(t), 'nothing about closed actions unless asked');
}

// ---- what has been closed, when asked ----
{
  const t = run({ kind: 'list_actions', args: { closed_since: '2026-12-01' } }, world());
  has(t, '1 closed since 2026-12-01', 'the total says how many were closed');
  has(t, '- Board Secretary: 2 open, 1 closed', 'and so does their line');
  has(t, 'Lodge the annual return', 'the closed action is named');
  const none = run({ kind: 'list_actions', args: { closed_since: '2026-12-25' } }, world());
  ok(!none.includes('Lodge the annual return'), 'one closed before the day asked for is left out');
  has(none, '0 closed since 2026-12-25', 'and counted as none');
}

// ---- one profile ----
{
  const t = run({ kind: 'list_actions', args: { profile: 'monkey baa' } }, world());
  has(t, 'Monkey Baa', 'the profile asked for is there, whatever the letter case');
  ok(!t.includes('Finance Officer'), 'and the other profile is not');
  eq(run({ kind: 'list_actions', args: { profile: 'Nowhere' } }, world()),
    'He has no staff set up under \u201CNowhere\u201D.', 'a profile he does not have says so');
  const empty = world(); empty.teams = {};
  eq(run({ kind: 'list_actions', args: {} }, empty), 'He has no staff set up in the app yet.', 'no staff at all says so');
}

// ---- 3. never cut in the middle ----
{
  const big = world();
  big.teams.p1.nodes = []; big.nodes = {};
  for (let i = 0; i < 40; i++) {
    const fid = 'bf' + i;
    big.teams.p1.nodes.push({ kind: 'staff', name: 'Staff member number ' + i, id: 's' + i, folderId: fid });
    big.nodes[fid] = { type: 'folder', children: Array.from({ length: 12 },
      (_, k) => L(`Action ${k} for staff member ${i}, written out at the sort of length a real one runs to`, { id: `b${i}x${k}` })) };
  }
  big.teams.p2.nodes = [];
  const t = run({ kind: 'list_actions', args: {} }, big);
  ok(t.length <= 6000, `the answer fits the 6000 character cap (it is ${t.length})`);
  has(t, '40 staff, 480 open actions', 'the totals are still right');
  has(t, 'Ask again for one profile by name', 'it says the wording was left out and how to get it');
  ok(!/\baction 0 for staff member 0\b/i.test(t), 'it drops the wording for everyone rather than listing some and stopping');
  for (let i = 0; i < 40; i++) ok(t.includes(`Staff member number ${i}: 12 open`), `staff member ${i} still has a count`);
}

// ---- a staff member with no folder yet ----
{
  const w = world(); w.teams.p2.nodes = [{ kind: 'staff', name: 'New Starter', id: 's9' }];
  const t = run({ kind: 'list_actions', args: {} }, w);
  has(t, 'New Starter: no folder yet', 'somebody with no folder is said to have none, not counted as nothing open');
  eq(madeFolder, 0, 'and no folder was made for them');
}

// ---- the wiring, on both sides ----
{
  ok(/name: "list_actions"/.test(conn), 'the connector offers the tool');
  ok(/readOnlyHint: true/.test(conn.slice(conn.indexOf('name: "list_actions"'))), 'and marks it read-only');
  ok(/Give closed_since as YYYY-MM-DD\./.test(conn), 'the connector refuses a date it cannot read');
  ok(/'list_staff', 'list_actions'/.test(mainjs), 'the app lets the question through');
  ok(/\\`list_actions\\`/.test(conn), 'and the skill tells Claude it exists');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
