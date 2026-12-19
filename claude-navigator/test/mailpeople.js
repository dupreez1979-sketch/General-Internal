// The people you write to: one book, shared by every profile.
//
// Suggestions used to come from Microsoft's /me/people and nowhere else: one mailbox's worth of Microsoft's own
// idea of relevance. A profile on a newer mailbox got nothing useful, and nothing typed in the app was ever
// written down. So the app keeps its own book.
//
// 0.8.50 kept that book per profile, which was wrong. Kevin writes to the same people from more than one
// organisation, and a name he has used before has to come up wherever he is: a box in NCTI could not see somebody
// he had only ever written to from Monkey Baa, which is the opposite of what the book is for. There is now one
// book, and a book saved the old way is folded into it.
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
const code = cut('  const PEOPLE_MAX = 600;', '  // Everything the book holds, so it can be read and pruned.');

let pass = 0, fail = 0;
const has = (what, ok) => { if (ok) { pass++; console.log('PASS ', what); } else { fail++; console.log('FAIL ', what); } };

// --- the world the book lives in ------------------------------------------------------------------------------
// mailState is the saved Mail settings and mailApi is Microsoft. The book no longer asks which profile you are in,
// so state and mailProf are passed only to prove that it does not reach for them.
function world(opts = {}) {
  const mailState = { people: opts.people === undefined ? [] : JSON.parse(JSON.stringify(opts.people)) };
  const state = { get profileId() { throw new Error('the book must not care which profile you are in'); } };
  const mailProf = () => { throw new Error('the book must not care which profiles an account is in'); };
  const asked = [];
  let saves = 0;
  const mailSave = () => { saves++; };
  const mailApi = async (acc, req) => { asked.push({ acc, path: req.path }); return opts.graph ? opts.graph(acc, req) : { ok: false, error: 'no' }; };
  const make = new Function('mailState', 'state', 'mailProf', 'mailSave', 'mailApi', `
    ${code}
    return { mailPeopleAll, mailPeopleRank, mailPeopleSaw, mailPeopleFind, mailSuggest };
  `);
  return Object.assign(make(mailState, state, mailProf, mailSave, mailApi), { mailState, asked, saves: () => saves });
}

const who = (address, name) => ({ emailAddress: { address, name: name || '' } });

// --- what goes in the book ------------------------------------------------------------------------------------
{
  const w = world();
  w.mailPeopleSaw([who('lissa@example.org', 'Lissa Twomey')]);
  const book = w.mailState.people;
  has('somebody you wrote to goes in', book && book.length === 1);
  has('the address is kept folded down', book[0].a === 'lissa@example.org');
  has('the name is kept beside it', book[0].n === 'Lissa Twomey');
  has('the first time counts once', book[0].c === 1);
  has('it was written to disk', w.saves() === 1);
}
{
  const w = world();
  w.mailPeopleSaw([who('A@Example.org', 'A')]);
  w.mailPeopleSaw([who('a@example.org', 'Ada Lovelace')]);
  const book = w.mailState.people;
  has('a different capitalisation is the same person', book.length === 1);
  has('writing to them again counts twice', book[0].c === 2);
  has('a better name replaces a thinner one', book[0].n === 'Ada Lovelace');
}
{
  const w = world();
  w.mailPeopleSaw([who('a@example.org', 'a@example.org')]);
  has('a name that is only the address is not kept as a name', w.mailState.people[0].n === '');
}
{
  const w = world();
  w.mailPeopleSaw([who('not an address'), who(''), who('nobody@localhost'), { bad: 'x', emailAddress: {} }, null]);
  has('nothing that is not an email address goes in', w.mailState.people.length === 0);
  has('and nothing is written to disk for it', w.saves() === 0);
}
{
  const w = world();
  w.mailPeopleSaw([who('a@example.org'), who('b@example.org'), who('a@example.org')]);
  has('the same person twice in one message counts twice, once each', w.mailState.people.length === 2 && w.mailState.people[0].c === 2);
}

// --- one book, which is the whole point -------------------------------------------------------------------------
{
  // This is what Kevin asked for after 0.8.50: a name used in one organisation has to come up in the others.
  const w = world();
  w.mailPeopleSaw([who('eva@example.org', 'Eva')]);
  has('somebody you wrote to is in one flat list', Array.isArray(w.mailState.people));
  has('they are suggested whatever profile you are in', w.mailPeopleFind('eva').length === 1);
  has('the list is not carved up by profile', w.mailState.people.every(z => typeof z.a === 'string'));
}
{
  // The book is never asked which profile it is being read from: there is only one answer.
  const w = world({ people: [{ a: 'a@x.org', n: 'Ada', at: Date.now(), c: 2 }] });
  let threw = false;
  try { w.mailPeopleFind('ada'); } catch (e) { threw = true; }
  has('finding somebody never reads the profile you are in', !threw);
  let threw2 = false;
  try { w.mailPeopleSaw([who('b@x.org', 'Bea')]); } catch (e) { threw2 = true; }
  has('recording somebody never reads the profile you are in', !threw2);
  has('and both of them are in the one list', w.mailPeopleFind('ada').length === 1 && w.mailPeopleFind('bea').length === 1);
}
{
  // Anybody already kept the old way has to survive the change, not be thrown out.
  const now = Date.now();
  const w = world({ people: { ncti: [{ a: 'a@x.org', n: 'Ada', at: now, c: 2 }], monkeybaa: [{ a: 'b@x.org', n: 'Bea', at: now, c: 3 }] } });
  const book = w.mailPeopleAll();
  has('a book saved per profile is folded into one', Array.isArray(book) && book.length === 2);
  has('and everybody in it is kept', book.some(z => z.a === 'a@x.org') && book.some(z => z.a === 'b@x.org'));
  has('the folded book is what is saved from then on', Array.isArray(w.mailState.people));
  has('and everyone is findable afterwards', w.mailPeopleFind('ada').length === 1 && w.mailPeopleFind('bea').length === 1);
}
{
  // The same person kept in two profiles becomes one entry, with their times added up.
  const now = Date.now();
  const w = world({ people: { ncti: [{ a: 'a@x.org', n: '', at: now - 10, c: 2 }], monkeybaa: [{ a: 'a@x.org', n: 'Ada', at: now, c: 3 }] } });
  const book = w.mailPeopleAll();
  has('somebody in two old books becomes one person', book.length === 1);
  has('their counts are added together', book[0].c === 5);
  has('the name is kept from whichever book had one', book[0].n === 'Ada');
  has('and the later of the two times wins', book[0].at === now);
  has('they are suggested once, not twice', w.mailPeopleFind('ada').length === 1);
}
{
  const w = world({ people: {} });
  has('an empty old book folds to an empty new one', Array.isArray(w.mailPeopleAll()) && w.mailPeopleAll().length === 0);
}
{
  const w = world({ people: { ncti: [{ n: 'No Address' }, null, { a: 'ok@x.org', n: 'Fine', at: Date.now(), c: 1 }] } });
  has('rubbish in an old book is dropped as it folds', w.mailPeopleAll().length === 1);
}

// --- finding them ------------------------------------------------------------------------------------------------
{
  const now = Date.now();
  const w = world({ people: [
    { a: 'eva@example.org', n: 'Eva Di Cesare', at: now, c: 5 },
    { a: 'kevin.smith@other.org', n: '', at: now, c: 1 },
  ] });
  has('the first word of a name matches', w.mailPeopleFind('eva').length === 1);
  has('a later word of a name matches too', w.mailPeopleFind('cesare').length === 1);
  has('a word in the middle matches', w.mailPeopleFind('di').length === 1);
  has('the start of an address matches', w.mailPeopleFind('kevin').length === 1);
  has('a word inside an address matches', w.mailPeopleFind('smith').length === 1);
  has('the domain matches', w.mailPeopleFind('other').length === 1);
  has('one letter is too little to look on', w.mailPeopleFind('e').length === 0);
  has('nothing is too little to look on', w.mailPeopleFind('').length === 0);
  has('somebody who is not there is not invented', w.mailPeopleFind('zzz').length === 0);
  has('a hit carries a name and an address', w.mailPeopleFind('eva')[0].name === 'Eva Di Cesare' && w.mailPeopleFind('eva')[0].address === 'eva@example.org');
  has('a hit says it came from your own book', w.mailPeopleFind('eva')[0].mine === true);
}
{
  const w = world({ people: [{ a: 'a@x.org', n: '', at: Date.now(), c: 1 }] });
  has('no name falls back to the address', w.mailPeopleFind('a@x')[0].name === 'a@x.org');
}
{
  // Often beats lately, up to a point: a weekly correspondent is not pushed down by yesterday's one-off.
  const day = 86400e3, now = Date.now();
  const w = world({ people: [
    { a: 'once@x.org', n: 'Once Off', at: now, c: 1 },
    { a: 'often@x.org', n: 'Often Written', at: now - 20 * day, c: 12 },
  ] });
  has('the person you write to often comes first', w.mailPeopleFind('of')[0].address === 'often@x.org');
}
{
  const day = 86400e3, now = Date.now();
  const w = world({ people: [
    { a: 'new@x.org', n: 'New Person', at: now, c: 1 },
    { a: 'old@x.org', n: 'Old Person', at: now - 400 * day, c: 1 },
  ] });
  has('between two you wrote to once, the recent one comes first', w.mailPeopleFind('person')[0].address === 'new@x.org');
}

// --- the book does not grow for ever --------------------------------------------------------------------------
{
  const w = world();
  for (let i = 0; i < 700; i++) w.mailPeopleSaw([who(`p${i}@x.org`, `P ${i}`)]);
  has('the book is capped', w.mailState.people.length <= 600);
}
{
  const day = 86400e3, now = Date.now();
  const book = [{ a: 'keep@x.org', n: 'Keep Me', at: now, c: 50 }];
  for (let i = 0; i < 620; i++) book.push({ a: `p${i}@x.org`, n: `P ${i}`, at: now - 300 * day, c: 1 });
  const w = world({ people: book });
  w.mailPeopleSaw([who('one.more@x.org', 'One More')]);
  has('trimming keeps the person you actually write to', w.mailState.people.some(z => z.a === 'keep@x.org'));
  has('and drops the stale ones instead', w.mailState.people.length === 600);
}

// --- what a suggestion box is handed -----------------------------------------------------------------------------
const graphOf = rows => async () => ({ ok: true, data: { value: rows.map(r => ({ displayName: r[1], scoredEmailAddresses: [{ address: r[0] }] })) } });
(async () => {
  {
    const w = world({ people: [{ a: 'mine@x.org', n: 'Mine Already', at: Date.now(), c: 3 }],
      graph: graphOf([['theirs@x.org', 'Theirs From Microsoft']]) });
    const got = await w.mailSuggest('acc1', 'mi', 6);
    has('your own book comes first', got[0].address === 'mine@x.org' && got[0].mine === true);
    has('Microsoft fills the rest', got.some(z => z.address === 'theirs@x.org' && z.mine === false));
    has('Microsoft was asked for the same words', w.asked.length === 1 && w.asked[0].path.includes('%22mi%22'));
  }
  {
    const w = world({ people: [{ a: 'both@x.org', n: 'Both Places', at: Date.now(), c: 3 }],
      graph: graphOf([['BOTH@x.org', 'Both Places']]) });
    const got = await w.mailSuggest('acc1', 'both', 6);
    has('somebody in both places is listed once', got.length === 1 && got[0].mine === true);
  }
  {
    const book = [];
    for (let i = 0; i < 9; i++) book.push({ a: `pat${i}@x.org`, n: `Pat ${i}`, at: Date.now(), c: 2 });
    const w = world({ people: book, graph: graphOf([['x@x.org', 'X']]) });
    const got = await w.mailSuggest('acc1', 'pat', 6);
    has('a full list from your own book never bothers Microsoft', w.asked.length === 0);
    has('and it is still only as long as asked for', got.length === 6);
  }
  {
    const w = world({ people: [{ a: 'mine@x.org', n: 'Mine', at: Date.now(), c: 1 }],
      graph: async () => { throw new Error('offline'); } });
    const got = await w.mailSuggest('acc1', 'mine', 6);
    has('Microsoft being unreachable still leaves your own book', got.length === 1);
  }
  {
    const w = world({ graph: async () => ({ ok: false, error: 'no' }) });
    const got = await w.mailSuggest('acc1', 'nobody', 6);
    has('nothing anywhere is an empty list, not a crash', Array.isArray(got) && got.length === 0);
  }
  {
    const w = world({ people: [{ a: 'mine@x.org', n: 'Mine', at: Date.now(), c: 1 }] });
    const got = await w.mailSuggest('', 'mine', 6);
    has('with no account it answers from the book alone', got.length === 1 && w.asked.length === 0);
  }
  {
    const w = world({ graph: async () => ({ ok: true, data: { value: [{ displayName: 'No Address', scoredEmailAddresses: [] }] } }) });
    const got = await w.mailSuggest('acc1', 'no', 6);
    has('somebody Microsoft gives with no address is left out', got.length === 0);
  }
  {
    // A box in one organisation suggesting somebody first met in another: the thing Kevin asked for.
    const w = world({ people: [{ a: 'eva@monkeybaa.example', n: 'Eva Di Cesare', at: Date.now(), c: 4 }] });
    const got = await w.mailSuggest('ncti-account', 'eva', 6);
    has('a Monkey Baa person is suggested while you are in NCTI', got.length === 1 && got[0].address === 'eva@monkeybaa.example');
  }

  // --- the wiring, read out of the source ------------------------------------------------------------------------
  has('the compose box asks for suggestions this way', /const ppl = await mailSuggest\(acc\.id, last, 6\);/.test(src));
  has('the Invite box on a meeting does too', /const got = await mailSuggest\(A, last, 7\);/.test(src));
  has('and forwarding an invitation does too', /const ppl = await mailSuggest\(g\.acc, last, 6\);/.test(src));
  has('no box asks Microsoft for people on its own any more', !/\/me\/people\?\$search=\$\{encodeURIComponent\('"' \+ last/.test(src));
  has('a message you send puts its people in the book', /mailPeopleSaw\(v\.lists\.to\.concat\(v\.lists\.cc, v\.lists\.bcc\)\.filter\(z => !z\.bad\)\);/.test(src));
  has('a meeting you save and an invitation you forward do too', (src.match(/mailPeopleSaw\(people\.filter\(z => !z\.bad\)\);/g) || []).length === 2);
  has('nobody is recorded against a profile any more', !/mailPeopleSaw\([^;]*,\s*(g\.acc|C\.acc|accId|inst)/.test(src));
  has('the other window takes the book in', /for \(const k of \['profiles', 'sigs', 'shared', 'learn', 'people',/.test(src));
  has('there is somewhere to read it and prune it', /function mailPeopleDlg\(\)/.test(src) && /row\('People You Write To'/.test(src));
  has('what it says about itself does not promise a list per profile', !/row\('People You Write To', '[^']*from this profile/.test(src));
  has('it is never built from mail you only read', !/mailPeopleSaw\([^)]*from/.test(src));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
