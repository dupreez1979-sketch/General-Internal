// Which accounts a profile may reach, and what the app answers when Claude asks for somebody's address.
//
// Two different things, and they settled in different places.
//
// planAccs() narrows accounts to a profile. Every Chief of Staff and connector path runs through it, and it used
// not to narrow at all, so finding a calendar entry by name could reach into the wrong organisation. It takes a
// profile now, and planFind tries the profile on screen before the rest.
//
// lookup_address is the other one, and it goes the other way. 0.8.50 made it answer out of one profile's book
// only. Kevin asked for the opposite: he writes to the same people from more than one organisation, so anybody he
// has written to has to come back whatever profile he is in. A profile, if one is named, now only decides which
// mailbox Microsoft is asked first. It never narrows the answer.
//
// The real code is lifted out of index.html rather than retyped, so this cannot pass against a copy that has gone.
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const cut = (from, to) => {
  const a = src.indexOf(from);
  if (a < 0) throw new Error(`could not find: ${from}`);
  const b = src.indexOf(to, a);
  if (b < 0) throw new Error(`could not find: ${to}`);
  return src.slice(a, b);
};

let pass = 0, fail = 0;
const has = (what, ok) => { if (ok) { pass++; console.log('PASS ', what); } else { fail++; console.log('FAIL ', what); } };

// --- which accounts a profile may reach --------------------------------------------------------------------------
const accsSrc = cut('  const planAccs = pid =>', '\n  const planFindOf');
const planAccsOf = (accounts, profs) => new Function('mailUi', 'mailProf', `${accsSrc}\n return planAccs;`)(
  { accounts }, id => profs[String(id).split('>')[0]] || []);

{
  const accounts = [
    { id: 'mb', email: 'k@monkeybaa.example' },
    { id: 'nc', email: 'k@ncti.example' },
    { id: 'out', email: 'k@elsewhere.example' },
    { id: 'gone', email: 'k@old.example', needsSignIn: true },
    { id: 'shr', email: 'info@shared.example', shared: true },
  ];
  const planAccs = planAccsOf(accounts, { mb: ['monkeybaa'], nc: ['ncti'], gone: ['ncti'], shr: ['ncti'] });

  has('with no profile every account he can use is there', planAccs().map(a => a.id).join(',') === 'mb,nc,out');
  has('an account that needs signing in again is never used', !planAccs().some(a => a.id === 'gone'));
  has('a shared mailbox is never used', !planAccs().some(a => a.id === 'shr'));
  has('one profile gets only its own account', planAccs('ncti').map(a => a.id).join(',') === 'nc');
  has('and not the other profile\u2019s', !planAccs('ncti').some(a => a.id === 'mb'));
  has('an account in no profile is left out of a profile\u2019s list', !planAccs('ncti').some(a => a.id === 'out'));
  has('a profile with no account at all is an empty list, not everything', planAccs('nothing').length === 0);
  has('signing in again and being shared still count inside a profile', !planAccs('ncti').some(a => a.id === 'gone' || a.id === 'shr'));
}
{
  // An account can belong to more than one profile, which is how two of them end up sharing a mailbox.
  const planAccs = planAccsOf([{ id: 'both', email: 'k@x.example' }], { both: ['ncti', 'monkeybaa'] });
  has('an account in two profiles answers for both', planAccs('ncti').length === 1 && planAccs('monkeybaa').length === 1);
}

// --- looking an address up ----------------------------------------------------------------------------------------
let body = cut("      const name = String(a.name || '').trim().slice(0, 120);", "    if (q.kind === 'find_free_time')");
body = body.replace(/\s*\}\s*$/, '');          // (the close of the lookup_address branch)
const lookup = (opts) => {
  const asked = [];
  const profs = opts.profiles || [];
  const run = new Function('a', 'accs', 'profiles', 'mailPeopleFind', 'planAccs', 'mailApi', 'mailProf',
    `return (async () => {\n${body}\n})();`);
  return run(
    opts.a || {},
    opts.accs === undefined ? (opts.accounts || []) : opts.accs,
    () => profs,
    // One book, no profile to narrow it by. The real one matches any word of a name or of the address.
    (q, top) => (opts.book || []).filter(z => `${z.name} ${z.address}`.toLowerCase().includes(String(q).toLowerCase())).slice(0, top),
    pid => (opts.accounts || []).filter(x => !pid || (x.profiles || []).includes(pid)),
    async (id, req) => { asked.push(id); return (opts.graph || (() => ({ ok: false })))(id, req); },
    id => ((opts.accounts || []).find(x => x.id === id) || {}).profiles || [],
  ).then(text => ({ text, asked }));
};

const MB = { id: 'p-mb', name: 'Monkey Baa' };
const NC = { id: 'p-nc', name: 'NCTI' };
const ACCS = [
  { id: 'mb', profiles: ['p-mb'] },
  { id: 'nc', profiles: ['p-nc'] },
];
// One book. Eva was first written to from Monkey Baa; Nick from NCTI. Both are simply people he writes to.
const book = [
  { name: 'Eva Di Cesare', address: 'eva@monkeybaa.example', mine: true },
  { name: 'Nick Example', address: 'nick@ncti.example', mine: true },
];

(async () => {
  {
    // The thing Kevin asked for: in NCTI, somebody he only ever wrote to from Monkey Baa still comes back.
    const { text } = await lookup({ a: { name: 'Eva', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book });
    has('a name asked for in NCTI still comes back from the one book', text.includes('eva@monkeybaa.example'));
    has('naming a profile does not hide anybody', !/Nobody he writes to/.test(text));
  }
  {
    const { text } = await lookup({ a: { name: 'Eva', profile: 'Monkey Baa' }, profiles: [MB, NC], accounts: ACCS, book });
    has('asked for in her own profile she is found too', text.includes('eva@monkeybaa.example'));
    has('his own book is listed before anything Microsoft knows', text.indexOf('eva@monkeybaa.example') === text.indexOf('<') + 1);
  }
  {
    const { text } = await lookup({ a: { name: 'Eva' }, profiles: [MB, NC], accounts: ACCS, book });
    has('with no profile named at all she is found', text.includes('eva@monkeybaa.example'));
    has('no address is labelled with a profile', !text.includes('Monkey Baa'));
    has('and Claude is not told to name a profile next time', !/Pass profile next time/.test(text));
  }
  {
    const { text } = await lookup({ a: { name: 'Eva', profile: 'Acme Widgets' }, profiles: [MB, NC], accounts: ACCS, book });
    has('a profile he does not have is not a refusal any more', text.includes('eva@monkeybaa.example'));
  }
  {
    // A profile named loosely still resolves, which only matters for which mailbox is asked first.
    const { asked } = await lookup({ a: { name: 'Zed', profile: 'monkey baa theatre company' }, profiles: [MB, NC], accounts: ACCS, book,
      graph: () => ({ ok: false }) });
    has('a longer version of a profile name still resolves', asked[0] === 'mb');
  }
  {
    const { text, asked } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book,
      graph: () => ({ ok: true, data: { value: [{ displayName: 'Zed Ncti', scoredEmailAddresses: [{ address: 'zed@ncti.example' }] }] } }) });
    has('an empty book falls through to Microsoft', text.includes('zed@ncti.example'));
    has('and the named profile\u2019s mailbox is the one asked first', asked[0] === 'nc');
  }
  {
    // Nobody in the book, nobody in the named profile's mailbox: the others are still asked.
    const { asked } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book,
      graph: () => ({ ok: false }) });
    has('the other organisations are asked after, not skipped', asked.includes('nc') && asked.includes('mb'));
  }
  {
    const accs = ACCS.concat([{ id: 'loose', profiles: [] }]);
    const { asked } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: accs, book,
      graph: () => ({ ok: false }) });
    has('an account in no profile is asked as well', asked.includes('loose'));
  }
  {
    const { asked } = await lookup({ a: { name: 'Zed' }, profiles: [MB, NC], accounts: ACCS, book,
      graph: () => ({ ok: false }) });
    has('with no profile named every account is asked', asked.includes('mb') && asked.includes('nc'));
  }
  {
    const { asked } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book,
      graph: () => ({ ok: false }) });
    has('no mailbox is asked twice', asked.length === new Set(asked).size);
  }
  {
    const { text } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book });
    has('nobody anywhere is said plainly, without blaming a profile', /Nobody he writes to matches/.test(text) && !/in NCTI/.test(text));
  }
  {
    const { text } = await lookup({ a: { name: '' }, profiles: [MB, NC], accounts: ACCS, book });
    has('no name at all is refused', /No name was given/.test(text));
    const none = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, accs: [], book });
    has('no account signed in at all is said plainly', /No mail account is connected/.test(none.text));
  }
  {
    const { text } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book,
      graph: () => { throw new Error('offline'); } });
    has('Microsoft falling over is an answer, not a crash', typeof text === 'string' && text.length > 0);
  }
  {
    const { text } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book,
      graph: () => ({ ok: true, data: { value: [
        { displayName: 'A', scoredEmailAddresses: [{ address: 'a@ncti.example' }] },
        { displayName: 'B', scoredEmailAddresses: [{ address: 'A@NCTI.example' }] },
      ] } }) });
    has('the same address twice is listed once', text.split('ncti.example').length - 1 === 1);
  }
  {
    const many = [
      { name: 'Ann One', address: 'a@x.example', mine: true },
      { name: 'Ann Two', address: 'b@x.example', mine: true },
      { name: 'Ann Three', address: 'c@x.example', mine: true },
      { name: 'Ann Four', address: 'd@x.example', mine: true },
    ];
    const { text } = await lookup({ a: { name: 'Ann' }, profiles: [MB, NC], accounts: ACCS, book: many });
    has('never more than three come back', text.split('x.example').length - 1 === 3);
    has('and he is asked which one when there is a choice', /ask him/.test(text));
  }
  {
    const one = [{ name: 'Solo Person', address: 'solo@x.example', mine: true }];
    const { text } = await lookup({ a: { name: 'Solo' }, profiles: [MB, NC], accounts: ACCS, book: one });
    has('one clear answer is not padded with a question', !/ask him/.test(text));
  }

  // --- the wiring, read out of the source -----------------------------------------------------------------------
  has('planAccs takes a profile', /const planAccs = pid => \(mailUi\.accounts \|\| \[\]\)\.filter\(a => !a\.needsSignIn && !a\.shared && \(!pid \|\| mailProf\(a\.id\)\.includes\(pid\)\)\)/.test(src));
  has('finding an entry by name tries this profile first', /const here = planAccs\(state\.profileId\), rest = planAccs\(\)\.filter\(a => !here\.includes\(a\)\)/.test(src));
  has('and only falls back to the rest when nothing was found', /for \(const a of here\) await ask\(a\);\n\s*if \(!hits\.length\) for \(const a of rest\) await ask\(a\);/.test(src));
  has('the book is no longer read for one profile', /function mailPeopleFind\(q, top = 6\)/.test(src));
  has('and lookup_address reads the whole of it', /for \(const z of mailPeopleFind\(name, 3\)\) add\(z\.name, z\.address\);/.test(src));
  has('no answer carries an em dash', !/\u2014/.test(cut("      const name = String(a.name || '').trim().slice(0, 120);", "    if (q.kind === 'find_free_time')")));

  const ts = fs.readFileSync(path.join(__dirname, '..', 'connector', 'index.ts'), 'utf8');
  has('the connector still lets Claude name the profile', /name: "lookup_address"[\s\S]{0,900}?profile: \{ type: "string"/.test(ts));
  has('and passes it on to the Mac', /const pf = String\(a\.profile \|\| ""\)\.trim\(\)\.slice\(0, 80\); if \(pf\) args\.profile = pf;/.test(ts));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
