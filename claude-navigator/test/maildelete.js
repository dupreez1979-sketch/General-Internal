// Deleting an email: does the right one of the two deletes happen, and is Claude still locked out of the hard one?
//
// Two kinds. Delete moves the email to Deleted Items, and Outlook can get it back. Delete for Good calls
// Graph's permanentDelete: the email leaves the mailbox and no longer sits in Deleted Items, so there is no
// undo in the app. The second must happen only where it was asked for, and never on Claude's say-so: the
// rule in CLAUDE.md is that only Kevin deletes for good, the same way only Kevin presses Send.
//
// Run after touching mail actions or the account guards:  node test/maildelete.js
const fs = require('fs');
const dir = require('path').join(__dirname, '..') + '/';
const html = fs.readFileSync(dir + 'index.html', 'utf8');
const acct = fs.readFileSync(dir + 'accounts.js', 'utf8');

const cut = (src, from, to) => {
  const a = src.indexOf(from);
  if (a < 0) throw new Error('not found: ' + from);
  const b = src.indexOf(to, a);
  if (b < 0) throw new Error('no end for: ' + from);
  return src.slice(a, b);
};

let pass = 0, fail = 0;
const ok = (name, cond, got) => {
  if (cond) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (got === undefined ? '' : '   got: ' + JSON.stringify(got))); }
};

// ---------- 1. The real guard in accounts.js, as the AI path runs it ----------
const guardSrc = cut(acct, 'const SENDS =', 'const realVal =');
const aiLines = cut(acct, "  if (p.includes('..')", '\n  if (isEvent) {');

const guard = new Function('method', 'path', `
  const inLane = () => ({ ok: true, reached: true });
  const graphNow = () => ({ ok: true, reached: true });
  ${guardSrc}
  const no = error => ({ ok: false, blocked: error });
  const id = 'ACC';
  const r = { method: method, path: path, body: undefined };
  let p = path;
  ${aiLines}
  return { ok: true, reached: true };
`);

const ID = 'AAMkADEx';
ok('Claude cannot delete an email for good', guard('POST', `/me/messages/${ID}/permanentDelete`).ok === false);
ok('and is told why', /only you|send|tell other people/i.test(guard('POST', `/me/messages/${ID}/permanentDelete`).blocked || ''));
ok('Claude cannot hard DELETE an email either', guard('DELETE', `/me/messages/${ID}`).ok === false);
ok('and is pointed at Deleted Items', /Deleted Items/.test(guard('DELETE', `/me/messages/${ID}`).blocked || ''));
ok('letter case does not get past it', guard('POST', `/me/messages/${ID}/PERMANENTDELETE`).ok === false);
ok('a query string does not get past it', guard('POST', `/me/messages/${ID}/permanentDelete?x=1`).ok === false);
ok('a trailing slash does not get past it', guard('POST', `/me/messages/${ID}/permanentDelete/`).ok === false);
ok('Claude may still move an email to Deleted Items', guard('POST', `/me/messages/${ID}/move`).ok === true);
ok('and may still read mail', guard('GET', '/me/messages').ok === true);

// ---------- 2. Which folder am I in? ----------
const wkSrc = cut(html, '  const mailFolderWk = () =>', '  // Asked every time');
const where = new Function('sel', 'folders', `
  const MAIL_ORDER = ${JSON.stringify(['inbox', 'drafts', 'sentitems', 'archive', 'deleteditems', 'junkemail', 'outbox'])};
  const mailState = { sel: sel };
  const mailAllFolders = () => folders.map(f => ({ f, depth: 0 }));
  ${wkSrc}
  return { wk: mailFolderWk(), trash: mailInTrash() };
`);

const FOLDERS = [
  { id: 'F-IN', wk: 'inbox', displayName: 'Inbox' },
  { id: 'F-DEL', wk: 'deleteditems', displayName: 'Deleted Items' },
  { id: 'F-JUNK', wk: 'junkemail', displayName: 'Junk Email' },
  { id: 'F-MINE', wk: '', displayName: 'Monkey Baa' },
];
const at = folder => where({ acc: 'ACC', folder: folder }, FOLDERS);

ok('Deleted Items is where Delete means for good', at('F-DEL').trash === true);
ok('Junk is too', at('F-JUNK').trash === true);
ok('the Inbox is not', at('F-IN').trash === false);
ok('one of his own folders is not', at('F-MINE').trash === false);
ok('an unknown folder is not', at('F-NOPE').trash === false, at('F-NOPE'));
ok('All Inboxes is not', where({ acc: '*', folder: 'inbox' }, FOLDERS).trash === false);
ok('nothing selected is not', where(null, FOLDERS).trash === false);
ok('a well-known name used outright still reads', where({ acc: '*', folder: 'deleteditems' }, FOLDERS).wk === 'deleteditems');

// ---------- 3. The real mailAct, driven ----------
const actSrc = cut(html, '  async function mailAct(m, what, arg, quiet)', '\n  // Which well-known folder is open');

async function act(what, arg) {
  const calls = [];
  const toasts = [];
  const m = { id: ID, _acc: 'ACC', isRead: true };
  const run = new Function('calls', 'toasts', 'm', `
    const mailState = { sel: { acc: 'ACC', folder: 'F-DEL' } };
    const mailGone = new Map();
    const mailUi = { msgs: [m], msg: m, msgBody: null, msgOpen: false };
    const mailMulti = new Map();
    const mailApi = (acc, req) => { calls.push({ acc, method: req.method || 'GET', path: req.path, body: req.body }); return Promise.resolve({ ok: true }); };
    const toast = t => toasts.push(t);
    const mailRenderMain = () => {};
    const mailOpen = () => {};
    const mailPopped = () => false;
    const mailLoadMessages = () => {};
    const mailRefreshFolders = () => {};
    ${actSrc}
    return mailAct;
  `)(calls, toasts, m);
  await run(m, what, arg);
  return { calls, toasts };
}

(async () => {
  {
    const r = await act('delete');
    ok('Delete moves the email to Deleted Items', r.calls.length === 1 && r.calls[0].path === `/me/messages/${ID}/move` && r.calls[0].body.destinationId === 'deleteditems', r.calls);
    ok('and never calls permanentDelete', !r.calls.some(c => /permanentDelete/i.test(c.path)), r.calls);
    ok('and says where it went', /Deleted Items/.test(r.toasts.join(' ')), r.toasts);
  }
  {
    const r = await act('purge');
    ok('Delete for Good calls permanentDelete', r.calls.length === 1 && r.calls[0].path === `/me/messages/${ID}/permanentDelete`, r.calls);
    ok('as a POST', r.calls[0].method === 'POST', r.calls[0]);
    ok('with no body, as Graph requires', r.calls[0].body === undefined, r.calls[0]);
    ok('and never moves it instead', !r.calls.some(c => /\/move$/.test(c.path)), r.calls);
    ok('and says it is for good', /for good/i.test(r.toasts.join(' ')), r.toasts);
  }
  {
    const r = await act('archive');
    ok('Archive is untouched', r.calls[0].body.destinationId === 'archive', r.calls);
  }
  {
    const r = await act('read', false);
    ok('Mark as Unread is untouched', r.calls[0].method === 'PATCH', r.calls);
  }

  // ---------- 4. Every way in asks first ----------
  const purgeSrc = cut(html, '  async function mailPurgeGo(m, many)', '\n  function mailAllFolders');
  const askSrc = cut(html, '  const mailPurgeAsk = n =>', '\n  async function mailPurgeGo');
  const gate = answer => {
    const seen = { asked: 0, question: '', ran: null };
    const go = new Function('seen', 'answer', `
      const askOk = q => { seen.asked++; seen.question = q; return Promise.resolve(answer); };
      ${askSrc}
      const mailMulti = new Map([['a', {}], ['b', {}]]);
      const mailBulk = what => { seen.ran = 'bulk:' + what; };
      const mailAct = (m, what) => { seen.ran = 'one:' + what; };
      ${purgeSrc}
      return mailPurgeGo;
    `)(seen, answer);
    return { seen, go };
  };
  {
    const { seen, go } = gate(true);
    await go({ id: ID }, false);
    ok('one email asks before deleting for good', seen.asked === 1);
    ok('and the question says it cannot be undone', /cannot get it back/.test(seen.question), seen.question);
    ok('and the question does not promise Deleted Items', /will not be in Deleted Items/.test(seen.question), seen.question);
    ok('and then it happens', seen.ran === 'one:purge', seen.ran);
  }
  {
    const { seen, go } = gate(false);
    await go({ id: ID }, false);
    ok('saying no deletes nothing', seen.ran === null, seen.ran);
  }
  {
    const { seen, go } = gate(true);
    await go(null, true);
    ok('several emails ask once and name the number', seen.asked === 1 && /\b2 emails\b/.test(seen.question), seen.question);
    ok('and then all of them go', seen.ran === 'bulk:purge', seen.ran);
  }
  {
    const { seen, go } = gate(false);
    await go(null, true);
    ok('saying no to several deletes nothing', seen.ran === null, seen.ran);
  }

  // ---------- 5. The buttons and keys are wired to the gate, not straight to the action ----------
  ok('the toolbar button in Deleted Items goes through the question',
    /if \(mailInTrash\(\)\) tool\('del', 'Delete for Good'[^\n]*mailPurgeGo\(m, many\(\)\)/.test(html));
  ok('the toolbar has both wordings', (html.match(/'Delete for Good'/g) || []).length === 2, (html.match(/'Delete for Good'/g) || []).length);
  ok('the Delete key purges in Deleted Items and with Shift', /const good = e\.shiftKey \|\| mailInTrash\(\)/.test(html));
  ok('the right-click menu offers it', /label: 'Delete for Good…', run: \(\) => mailPurgeGo\(m, false\)/.test(html));
  ok('several selected offer it', /label: 'Delete for Good…', run: \(\) => mailPurgeGo\(null, true\)/.test(html));
  ok('both menu labels are written the same way', (html.match(/'Delete for Good…'/g) || []).length === 2, (html.match(/'Delete for Good…'/g) || []).length);
  ok('emptying a folder is offered only on Deleted Items and Junk',
    /\['deleteditems', 'junkemail'\]\.includes\(f\.wk\) \? \{ label: 'Empty This Folder/.test(html));
  ok('nothing calls permanentDelete without going through the question or the empty-folder run',
    (html.match(/permanentDelete/g) || []).length === 2, (html.match(/permanentDelete/g) || []).length);

  // ---------- 6. The account menu is reachable without a right-click ----------
  ok('the account header carries a visible button', /<button class="more" type="button" aria-label="What you can do with this account">/.test(html));
  ok('it opens the account menu', /mb\.addEventListener\('click', e => \{ e\.stopPropagation\(\);[^\n]*mailAccountMenu\(a, r0\.left/.test(html));
  ok('it does not also fold the account away', /e\.stopPropagation\(\)/.test(cut(html, "{ const mb = h.querySelector('.more');", '\n      h.addEventListener(\'click\'')));
  ok('removing an account is still in that menu', /Remove This Account from the App/.test(html));
  ok('and still says the mail stays in Outlook', /Your mail stays in Outlook/.test(html));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
