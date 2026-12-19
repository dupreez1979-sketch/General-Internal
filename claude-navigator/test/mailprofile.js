// Kevin keeps his organisations apart. Asking the app for an address did not.
//
// mailVisible() narrows accounts to the profile you are in. planAccs() did not narrow at all, and every Chief of
// Staff and connector path runs through it, so lookup_address asked up to four accounts with no profile filter.
// That is how a Monkey Baa address came back while he was working in NCTI.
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
    // The real one matches any word of a name or of the address; this is enough to tell the books apart.
    (q, top, pid) => ((opts.book || {})[pid] || []).filter(z => `${z.name} ${z.address}`.toLowerCase().includes(String(q).toLowerCase())).slice(0, top),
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
const book = {
  'p-mb': [{ name: 'Eva Di Cesare', address: 'eva@monkeybaa.example', mine: true }],
  'p-nc': [{ name: 'Nick Example', address: 'nick@ncti.example', mine: true }],
};

(async () => {
  {
    const { text, asked } = await lookup({ a: { name: 'Eva', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book });
    has('a name asked for in NCTI does not come back from Monkey Baa', !text.includes('monkeybaa.example'));
    has('and the Monkey Baa account is never even asked', !asked.includes('mb'));
    has('it says which profile it looked in', text.includes('NCTI'));
  }
  {
    const { text, asked } = await lookup({ a: { name: 'Eva', profile: 'Monkey Baa' }, profiles: [MB, NC], accounts: ACCS, book });
    has('asked for in Monkey Baa, she is found', text.includes('eva@monkeybaa.example'));
    has('his own book is listed before anything Microsoft knows', text.indexOf('eva@monkeybaa.example') === text.indexOf('<') + 1);
    has('and only that profile\u2019s account is topped up from', asked.join(',') === 'mb');
  }
  {
    // A profile named loosely still resolves: Claude says "Monkey Baa Theatre Company", he calls it "Monkey Baa".
    const { text } = await lookup({ a: { name: 'Eva', profile: 'monkey baa theatre company' }, profiles: [MB, NC], accounts: ACCS, book });
    has('a longer version of a profile name still finds it', text.includes('eva@monkeybaa.example'));
  }
  {
    const { text } = await lookup({ a: { name: 'Eva', profile: 'Acme Widgets' }, profiles: [MB, NC], accounts: ACCS, book });
    has('a profile he does not have is said so, not guessed at', /no profile called/.test(text) && !text.includes('eva@'));
  }
  {
    // No profile named: it still answers, because a wrong profile beats no answer, but it says where each came from.
    const { text } = await lookup({ a: { name: 'Eva' }, profiles: [MB, NC], accounts: ACCS, book });
    has('with no profile named it still answers', text.includes('eva@monkeybaa.example'));
    has('each address is labelled with the profile it is from', text.includes('\u2014 Monkey Baa'));
    has('and Claude is told to name the profile next time', /Pass profile next time/.test(text));
  }
  {
    const { text } = await lookup({ a: { name: 'Eva', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book });
    has('a profile that was named is not told to name one', !/Pass profile next time/.test(text));
  }
  {
    const { text, asked } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book,
      graph: () => ({ ok: true, data: { value: [{ displayName: 'Zed Ncti', scoredEmailAddresses: [{ address: 'zed@ncti.example' }] }] } }) });
    has('an empty book falls through to Microsoft', text.includes('zed@ncti.example'));
    has('but only that profile\u2019s account is asked', asked.join(',') === 'nc');
  }
  {
    const { text } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, book });
    has('nobody anywhere is said plainly, naming the profile', /Nobody he writes to in NCTI/.test(text));
  }
  {
    const { text } = await lookup({ a: { name: '' }, profiles: [MB, NC], accounts: ACCS, book });
    has('no name at all is refused', /No name was given/.test(text));
    const none = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: ACCS, accs: [], book });
    has('no account signed in at all is said plainly', /No mail account is connected/.test(none.text));
  }
  {
    // An account he has not sorted into any profile is still his, so it answers when no profile was named.
    const accs = ACCS.concat([{ id: 'loose', profiles: [] }]);
    const { asked } = await lookup({ a: { name: 'Zed' }, profiles: [MB, NC], accounts: accs, book,
      graph: () => ({ ok: false }) });
    has('an unsorted account is asked when no profile was named', asked.includes('loose'));
  }
  {
    const accs = ACCS.concat([{ id: 'loose', profiles: [] }]);
    const { asked } = await lookup({ a: { name: 'Zed', profile: 'NCTI' }, profiles: [MB, NC], accounts: accs, book,
      graph: () => ({ ok: false }) });
    has('an unsorted account is not asked when a profile was named', !asked.includes('loose'));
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

  // --- the wiring, read out of the source -----------------------------------------------------------------------
  has('planAccs takes a profile', /const planAccs = pid => \(mailUi\.accounts \|\| \[\]\)\.filter\(a => !a\.needsSignIn && !a\.shared && \(!pid \|\| mailProf\(a\.id\)\.includes\(pid\)\)\)/.test(src));
  has('finding an entry by name tries this profile first', /const here = planAccs\(state\.profileId\), rest = planAccs\(\)\.filter\(a => !here\.includes\(a\)\)/.test(src));
  has('and only falls back to the rest when nothing was found', /for \(const a of here\) await ask\(a\);\n\s*if \(!hits\.length\) for \(const a of rest\) await ask\(a\);/.test(src));
  has('the book can be read for a profile other than the one on screen', /function mailPeopleFind\(q, top = 6, pid\)/.test(src));

  const ts = fs.readFileSync(path.join(__dirname, '..', 'connector', 'index.ts'), 'utf8');
  has('the connector lets Claude name the profile', /name: "lookup_address"[\s\S]{0,900}?profile: \{ type: "string"/.test(ts));
  has('and passes it on to the Mac', /const pf = String\(a\.profile \|\| ""\)\.trim\(\)\.slice\(0, 80\); if \(pf\) args\.profile = pf;/.test(ts));
  has('and the guide tells Claude to pass it', /Pass \\`profile\\` as well/.test(ts));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
