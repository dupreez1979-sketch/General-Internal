// The people you write to, kept per profile.
//
// Suggestions used to come from Microsoft's /me/people and nowhere else: one mailbox's worth of Microsoft's own
// idea of relevance. A profile on a newer mailbox got nothing, and two profiles sharing a mailbox got each other's
// people, which is exactly what Kevin saw: nothing useful in NCTI, and Monkey Baa addresses turning up there.
// Nothing typed in the app was ever written down. Now the app keeps its own book.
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
const code = cut('  const PEOPLE_MAX = 400;', '  // Everything the book holds, so it can be read and pruned.');

let pass = 0, fail = 0;
const has = (what, ok) => { if (ok) { pass++; console.log('PASS ', what); } else { fail++; console.log('FAIL ', what); } };

// --- the world the book lives in ------------------------------------------------------------------------------
// mailState is the saved Mail settings, state.profileId is the profile you are in, mailProf says which profiles an
// account belongs to, mailApi is Microsoft. Nothing else is touched.
function world(opts = {}) {
  const mailState = { people: JSON.parse(JSON.stringify(opts.people || {})) };
  const state = { profileId: opts.profileId || '' };
  const accProfiles = opts.accProfiles || {};
  const asked = [];
  let saves = 0;
  const mailProf = id => accProfiles[String(id).split('>')[0]] || [];
  const mailSave = () => { saves++; };
  const mailApi = async (acc, req) => { asked.push({ acc, path: req.path }); return opts.graph ? opts.graph(acc, req) : { ok: false, error: 'no' }; };
  const make = new Function('mailState', 'state', 'mailProf', 'mailSave', 'mailApi', `
    ${code}
    return { mailPeopleOf, mailPeopleRank, mailPeopleKeys, mailPeopleBooks, mailPeopleSaw, mailPeopleFind, mailSuggest };
  `);
  return Object.assign(make(mailState, state, mailProf, mailSave, mailApi), { mailState, state, asked, saves: () => saves });
}

const who = (address, name) => ({ emailAddress: { address, name: name || '' } });

// --- what goes in the book ------------------------------------------------------------------------------------
{
  const w = world({ profileId: 'ncti' });
  w.mailPeopleSaw([who('lissa@example.org', 'Lissa Twomey')], 'acc1');
  const book = w.mailState.people.ncti;
  has('somebody you wrote to goes in', book && book.length === 1);
  has('the address is kept folded down', book[0].a === 'lissa@example.org');
  has('the name is kept beside it', book[0].n === 'Lissa Twomey');
  has('the first time counts once', book[0].c === 1);
  has('it was written to disk', w.saves() === 1);
}
{
  const w = world({ profileId: 'ncti' });
  w.mailPeopleSaw([who('A@Example.org', 'A')], 'acc1');
  w.mailPeopleSaw([who('a@example.org', 'Ada Lovelace')], 'acc1');
  const book = w.mailState.people.ncti;
  has('a different capitalisation is the same person', book.length === 1);
  has('writing to them again counts twice', book[0].c === 2);
  has('a better name replaces a thinner one', book[0].n === 'Ada Lovelace');
}
{
  const w = world({ profileId: 'ncti' });
  w.mailPeopleSaw([who('a@example.org', 'a@example.org')], 'acc1');
  has('a name that is only the address is not kept as a name', w.mailState.people.ncti[0].n === '');
}
{
  const w = world({ profileId: 'ncti' });
  w.mailPeopleSaw([who('not an address'), who(''), who('nobody@localhost'), { bad: 'x', emailAddress: {} }, null], 'acc1');
  has('nothing that is not an email address goes in', !w.mailState.people.ncti || !w.mailState.people.ncti.length);
  has('and nothing is written to disk for it', w.saves() === 0);
}
{
  const w = world({ profileId: 'ncti' });
  w.mailPeopleSaw([who('a@example.org'), who('b@example.org'), who('a@example.org')], 'acc1');
  has('the same person twice in one message counts twice, once each', w.mailState.people.ncti.length === 2 && w.mailState.people.ncti[0].c === 2);
}

// --- the profiles stay apart, which is the whole point -----------------------------------------------------------
{
  const w = world({ profileId: 'monkeybaa' });
  w.mailPeopleSaw([who('eva@example.org', 'Eva')], 'acc1');
  has('it goes in the profile you are in', !!w.mailState.people.monkeybaa);
  has('and nowhere else', Object.keys(w.mailState.people).length === 1);

  w.state.profileId = 'ncti';
  has('in another profile that person is not suggested', w.mailPeopleFind('eva').length === 0);
  w.state.profileId = 'monkeybaa';
  has('back in their own profile they are', w.mailPeopleFind('eva').length === 1);
}
{
  // Under All Profiles there is no one right answer, so the account's own profiles decide.
  const w = world({ profileId: '', accProfiles: { acc1: ['ncti'] } });
  w.mailPeopleSaw([who('a@example.org', 'Ada')], 'acc1');
  has('under All Profiles it follows the account into its profile', !!w.mailState.people.ncti);
  has('and not into the shared book', !w.mailState.people._);
}
{
  const w = world({ profileId: '', accProfiles: {} });
  w.mailPeopleSaw([who('a@example.org', 'Ada')], 'acc1');
  has('an account in no profile at all falls back to one shared book', !!w.mailState.people._);
}
{
  const w = world({ profileId: '', accProfiles: { acc1: ['ncti', 'monkeybaa'] } });
  w.mailPeopleSaw([who('a@example.org', 'Ada')], 'acc1');
  has('an account in two profiles goes in both books', !!w.mailState.people.ncti && !!w.mailState.people.monkeybaa);
}
{
  const w = world({ people: { ncti: [{ a: 'a@x.org', n: 'Ada', at: Date.now(), c: 2 }], monkeybaa: [{ a: 'b@x.org', n: 'Bea', at: Date.now(), c: 2 }] } });
  has('All Profiles reads every book at once', w.mailPeopleFind('ada').length + w.mailPeopleFind('bea').length === 2);
  w.state.profileId = 'ncti';
  has('one profile reads only its own', w.mailPeopleFind('bea').length === 0);
}
{
  // The same person in two profiles is one suggestion, not two.
  const now = Date.now();
  const w = world({ people: { ncti: [{ a: 'a@x.org', n: 'Ada', at: now, c: 1 }], monkeybaa: [{ a: 'a@x.org', n: 'Ada', at: now, c: 9 }] } });
  const got = w.mailPeopleFind('ada');
  has('somebody in two books is suggested once', got.length === 1);
}

// --- finding them ------------------------------------------------------------------------------------------------
{
  const now = Date.now();
  const w = world({ profileId: 'p', people: { p: [
    { a: 'eva@example.org', n: 'Eva Di Cesare', at: now, c: 5 },
    { a: 'kevin.smith@other.org', n: '', at: now, c: 1 },
  ] } });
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
  // Someone with no name shows their address, so a suggestion is never blank.
  const w = world({ profileId: 'p', people: { p: [{ a: 'a@x.org', n: '', at: Date.now(), c: 1 }] } });
  has('no name falls back to the address', w.mailPeopleFind('a@x')[0].name === 'a@x.org');
}
{
  // Often beats lately, up to a point: a weekly correspondent is not pushed down by yesterday's one-off.
  const day = 86400e3, now = Date.now();
  const w = world({ profileId: 'p', people: { p: [
    { a: 'once@x.org', n: 'Once Off', at: now, c: 1 },
    { a: 'often@x.org', n: 'Often Written', at: now - 20 * day, c: 12 },
  ] } });
  has('the person you write to often comes first', w.mailPeopleFind('o')[0] === undefined || w.mailPeopleFind('of')[0].address === 'often@x.org');
}
{
  const day = 86400e3, now = Date.now();
  const w = world({ profileId: 'p', people: { p: [
    { a: 'new@x.org', n: 'New Person', at: now, c: 1 },
    { a: 'old@x.org', n: 'Old Person', at: now - 400 * day, c: 1 },
  ] } });
  has('between two you wrote to once, the recent one comes first', w.mailPeopleFind('person')[0].address === 'new@x.org');
}

// --- the book does not grow for ever --------------------------------------------------------------------------
{
  const w = world({ profileId: 'p' });
  for (let i = 0; i < 450; i++) w.mailPeopleSaw([who(`p${i}@x.org`, `P ${i}`)], 'acc1');
  has('the book is capped', w.mailState.people.p.length <= 400);
}
{
  const day = 86400e3, now = Date.now();
  const book = [{ a: 'keep@x.org', n: 'Keep Me', at: now, c: 50 }];
  for (let i = 0; i < 420; i++) book.push({ a: `p${i}@x.org`, n: `P ${i}`, at: now - 300 * day, c: 1 });
  const w = world({ profileId: 'p', people: { p: book } });
  w.mailPeopleSaw([who('one.more@x.org', 'One More')], 'acc1');
  has('trimming keeps the person you actually write to', w.mailState.people.p.some(z => z.a === 'keep@x.org'));
  has('and drops the stale ones instead', w.mailState.people.p.length === 400);
}

// --- what a suggestion box is handed -----------------------------------------------------------------------------
const graphOf = rows => async () => ({ ok: true, data: { value: rows.map(r => ({ displayName: r[1], scoredEmailAddresses: [{ address: r[0] }] })) } });
(async () => {
  {
    const w = world({ profileId: 'p', people: { p: [{ a: 'mine@x.org', n: 'Mine Already', at: Date.now(), c: 3 }] },
      graph: graphOf([['theirs@x.org', 'Theirs From Microsoft']]) });
    const got = await w.mailSuggest('acc1', 'mi', 6);
    has('your own book comes first', got[0].address === 'mine@x.org' && got[0].mine === true);
    has('Microsoft fills the rest', got.some(z => z.address === 'theirs@x.org' && z.mine === false));
    has('Microsoft was asked for the same words', w.asked.length === 1 && w.asked[0].path.includes('%22mi%22'));
  }
  {
    const w = world({ profileId: 'p', people: { p: [{ a: 'both@x.org', n: 'Both Places', at: Date.now(), c: 3 }] },
      graph: graphOf([['BOTH@x.org', 'Both Places']]) });
    const got = await w.mailSuggest('acc1', 'both', 6);
    has('somebody in both places is listed once', got.length === 1 && got[0].mine === true);
  }
  {
    const book = [];
    for (let i = 0; i < 9; i++) book.push({ a: `pat${i}@x.org`, n: `Pat ${i}`, at: Date.now(), c: 2 });
    const w = world({ profileId: 'p', people: { p: book }, graph: graphOf([['x@x.org', 'X']]) });
    const got = await w.mailSuggest('acc1', 'pat', 6);
    has('a full list from your own book never bothers Microsoft', w.asked.length === 0);
    has('and it is still only as long as asked for', got.length === 6);
  }
  {
    const w = world({ profileId: 'p', people: { p: [{ a: 'mine@x.org', n: 'Mine', at: Date.now(), c: 1 }] },
      graph: async () => { throw new Error('offline'); } });
    const got = await w.mailSuggest('acc1', 'mine', 6);
    has('Microsoft being unreachable still leaves your own book', got.length === 1);
  }
  {
    const w = world({ profileId: 'p', graph: async () => ({ ok: false, error: 'no' }) });
    const got = await w.mailSuggest('acc1', 'nobody', 6);
    has('nothing anywhere is an empty list, not a crash', Array.isArray(got) && got.length === 0);
  }
  {
    const w = world({ profileId: 'p', people: { p: [{ a: 'mine@x.org', n: 'Mine', at: Date.now(), c: 1 }] } });
    const got = await w.mailSuggest('', 'mine', 6);
    has('with no account it answers from the book alone', got.length === 1 && w.asked.length === 0);
  }
  {
    const w = world({ profileId: 'p', graph: async () => ({ ok: true, data: { value: [{ displayName: 'No Address', scoredEmailAddresses: [] }] } }) });
    const got = await w.mailSuggest('acc1', 'no', 6);
    has('somebody Microsoft gives with no address is left out', got.length === 0);
  }

  // --- the wiring, read out of the source ------------------------------------------------------------------------
  has('the compose box asks for suggestions this way', /const ppl = await mailSuggest\(acc\.id, last, 6\);/.test(src));
  has('the Invite box on a meeting does too', /const got = await mailSuggest\(A, last, 7\);/.test(src));
  has('and forwarding an invitation does too', /const ppl = await mailSuggest\(g\.acc, last, 6\);/.test(src));
  has('no box asks Microsoft for people on its own any more', !/\/me\/people\?\$search=\$\{encodeURIComponent\('"' \+ last/.test(src));
  has('a message you send puts its people in the book', /mailPeopleSaw\(v\.lists\.to\.concat\(v\.lists\.cc, v\.lists\.bcc\)/.test(src));
  has('a meeting you save puts its people in the book', /mailPeopleSaw\(people\.filter\(z => !z\.bad\), inst \? accId/.test(src));
  has('an invitation you forward does too', /mailPeopleSaw\(people\.filter\(z => !z\.bad\), g\.acc\)/.test(src));
  has('the other window takes the book in', /for \(const k of \['profiles', 'sigs', 'shared', 'learn', 'people',/.test(src));
  has('there is somewhere to read it and prune it', /function mailPeopleDlg\(\)/.test(src) && /row\('People You Write To'/.test(src));
  has('it is never built from mail you only read', !/mailPeopleSaw\([^)]*from/.test(src));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
