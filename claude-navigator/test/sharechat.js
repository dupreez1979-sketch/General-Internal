// Sharing a staff member's chat with another Claude account of his.
//
// Inviting somebody to a chat is an outward action: an address that goes in gets an email and can then read the
// conversation. So this test is mostly about the two ways that could go wrong quietly.
//
//  1. The WRONG BOX. A share dialog holds more than one field: a search box, and the chat's own message box is
//     still on the page behind it. The Instructions box taught this the hard way, when "the first textarea in the
//     dialog" typed a staff member's instructions into a description field and pressed Save. Typing an email
//     address into the wrong box and pressing the button beside it is the same fault with a worse ending.
//  2. NO READ BACK. A button that was clicked is not proof that anybody was invited. If Claude refuses, or the
//     address never appears, the app must say so rather than report it as shared.
//
// The page scripts are lifted out of index.html and driven in a real browser, because they need a DOM.
// The list of open chats is lifted and driven in Node.  Run:  node test/sharechat.js
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const cut = (from, to) => {
  const a = src.indexOf(from); if (a < 0) throw new Error('not found: ' + from.slice(0, 60));
  const b = src.indexOf(to, a + from.length); if (b < 0) throw new Error('no end for: ' + from.slice(0, 60));
  return src.slice(a, b);
};
const findSrc = cut('  const SHARE_FIND = `', '\n  // Invites one address to the chat');
const chatSrc = cut('  const SHARE_CHAT = email => `', "\n  // One staff member's instructions");
const rowsSrc = cut('  const COS_SHARE_TO =', '\n  // Invites the address to one chat');

let pass = 0; const fails = [];
const ok = (c, m) => { if (c) pass++; else fails.push(m); };
const eq = (got, want, m) => ok(got === want, `${m}\n    got:  ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`);

// Build the page script exactly as the app injects it.
const SHARE_CHAT = new Function(`${findSrc}\n${chatSrc}\nreturn SHARE_CHAT;`)();
ok(/role="dialog"/.test(SHARE_CHAT('a@b.co')), 'the page script was lifted and built');
ok(!/staffFolder/.test(rowsSrc), 'the list never calls staffFolder()');

const ADDR = 'kevin@monkeybaa.com.au';

// Each scenario is a page: a Share button, and whatever dialog it opens.
const PAGE = body => `<!doctype html><meta charset="utf-8"><body>${body}</body>`;
// A chat page always has the message box on it, open dialog or not. It must never be typed into.
const MSGBOX = `<input id="msg" placeholder="Reply to Claude">`;

const scenarios = [
  { name: 'a plain share dialog invites the address', want: 'shared',
    body: `${MSGBOX}<button id="sh">Share</button>
      <script>
        sh.onclick = () => { const d = document.createElement('div'); d.setAttribute('role','dialog');
          d.innerHTML = '<h3>People with access</h3><input id="em" type="email" placeholder="Add people by email"><ul id="who"></ul><button>Done</button>';
          document.body.appendChild(d);
          d.querySelector('#em').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.value) {
            const li = document.createElement('li'); li.textContent = e.target.value; who.appendChild(li); e.target.value = ''; } }); };
      <\/script>` },

  { name: 'it picks the email box, not the search box or the message box', want: 'shared',
    body: `${MSGBOX}<button id="sh">Share chat</button>
      <script>
        sh.onclick = () => { const d = document.createElement('div'); d.setAttribute('role','dialog');
          d.innerHTML = '<input id="find" placeholder="Search people"><h3>People with access</h3>' +
            '<label for="em">Invite by email</label><input id="em" type="text"><ul id="who"></ul><button>Done</button>';
          document.body.appendChild(d);
          d.querySelector('#em').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.value) {
            const li = document.createElement('li'); li.textContent = e.target.value; who.appendChild(li); e.target.value = ''; } }); };
      <\/script>`,
    after: async page => {
      eq(await page.$eval('#msg', e => e.value), '', 'the chat message box was left alone');
      eq(await page.$eval('#find', e => e.value), '', 'the search box was left alone');
    } },

  { name: 'an address already on the chat is not invited again', want: 'already',
    body: `${MSGBOX}<button id="sh">Share</button>
      <script>
        sh.onclick = () => { const d = document.createElement('div'); d.setAttribute('role','dialog');
          d.innerHTML = '<h3>People with access</h3><input id="em" type="email"><ul><li>${ADDR}</li></ul><button>Done</button>';
          document.body.appendChild(d); };
      <\/script>`,
    after: async page => { const v = await page.$eval('#em', e => e.value).catch(() => ''); eq(v, '', 'nothing was typed, so no second invitation'); } },

  { name: 'a dialog with nowhere to put an address types nowhere', want: 'nobox',
    body: `${MSGBOX}<button id="sh">Share</button>
      <script>
        sh.onclick = () => { const d = document.createElement('div'); d.setAttribute('role','dialog');
          d.innerHTML = '<h3>Share this chat</h3><input id="find" placeholder="Search"><button>Cancel</button>';
          document.body.appendChild(d); };
      <\/script>`,
    after: async page => {
      eq(await page.$eval('#msg', e => e.value), '', 'the message box is still empty');
      const v = await page.$eval('#find', e => e.value).catch(() => ''); eq(v, '', 'and so is the search box');
    } },

  { name: 'it presses the Invite button when Enter does nothing', want: 'shared',
    body: `${MSGBOX}<button id="sh">Share</button>
      <script>
        sh.onclick = () => { const d = document.createElement('div'); d.setAttribute('role','dialog');
          d.innerHTML = '<h3>People with access</h3><input id="em" type="email"><button id="inv">Invite</button><ul id="who"></ul><button>Done</button>';
          document.body.appendChild(d);
          inv.onclick = () => { if (em.value) { const li = document.createElement('li'); li.textContent = em.value; who.appendChild(li); em.value = ''; } }; };
      <\/script>` },

  { name: 'Claude refusing to share outside the account is reported, not called shared', want: 'refused',
    body: `${MSGBOX}<button id="sh">Share</button>
      <script>
        sh.onclick = () => { const d = document.createElement('div'); d.setAttribute('role','dialog');
          d.innerHTML = '<h3>People with access</h3><input id="em" type="email"><p id="err"></p><button>Done</button>';
          document.body.appendChild(d);
          em.addEventListener('input', () => { err.textContent = "You can't share this chat outside your organisation."; }); };
      <\/script>` },

  { name: 'a page with no Share button is not a chat', want: 'noshare', body: `${MSGBOX}` },

  // The one that matters most: the app did everything right and nobody was invited.
  { name: 'a click that invites nobody is a failure, not a success', want: 'failed',
    body: `${MSGBOX}<button id="sh">Share</button>
      <script>
        sh.onclick = () => { const d = document.createElement('div'); d.setAttribute('role','dialog');
          d.innerHTML = '<h3>People with access</h3><input id="em" type="email"><ul id="who"></ul><button>Done</button>';
          document.body.appendChild(d); };
      <\/script>` },
];

(async () => {
  const browser = await chromium.launch();
  for (const s of scenarios) {
    const page = await browser.newPage();
    await page.setContent(PAGE(s.body));
    let got; try { got = await page.evaluate(SHARE_CHAT(ADDR)); } catch (e) { got = 'threw: ' + e.message; }
    eq(got, s.want, s.name);
    if (s.after) await s.after(page);
    await page.close();
  }
  await browser.close();

  // ---- the list of open chats, in Node ----
  const L = (name, url, over = {}) => Object.assign({ id: 'i' + name, type: 'link', name, url, done: false }, over);
  let made = 0;
  const world = {
    profiles: [{ id: 'p1', name: 'Monkey Baa' }, { id: 'p2', name: 'NCTI' }],
    teams: {
      p1: { nodes: [{ kind: 'staff', name: 'Board Secretary', id: 's1', folderId: 'f1' },
                    { kind: 'staff', name: 'Chief of Staff', id: 's0', folderId: 'f0', chief: true }] },
      p2: { nodes: [{ kind: 'staff', name: 'Finance Officer', id: 's3', folderId: 'f3' }] },
    },
    nodes: {
      f1: { type: 'folder', children: [
        L('Live chat one', 'https://claude.ai/chat/aaa'),
        L('Live chat two', 'https://claude.ai/chat/bbb'),
        L('Never started', 'https://claude.ai/new?q=hello'),
        L('Also never started', 'https://claude.ai/new?q=again'),
        L('Finished chat', 'https://claude.ai/chat/ccc', { done: true }),
        L('Archived chat', 'https://claude.ai/chat/ddd', { id: 'arch1' }),
        L('A skill', 'https://claude.ai/chat/eee', { id: 'skill1' }),
        L('An output', 'https://claude.ai/chat/fff', { isOut: true }),
        { id: 'nf', type: 'file', name: 'notes.pdf' },
      ] },
      f3: { type: 'folder', children: [L('NCTI chat', 'https://claude.ai/chat/ggg')] },
      f0: { type: 'folder', children: [L('Chief chat', 'https://claude.ai/chat/hhh')] },
    },
  };
  const api = new Function('profiles', 'cos', 'nodeOf', 'workItems', 'inSkills', 'inArchive', 'isOutputItem', 'staffFolder', 'ls',
    `${rowsSrc}\nreturn { cosShareRows, cosShareOk };`)(
    () => world.profiles, { teams: world.teams }, id => world.nodes[id] || null,
    f => (f && f.children) || [], id => id === 'skill1', id => id === 'arch1' ? {} : null,
    x => !!x.isOut, () => { made++; return null; }, { get: () => '', set: () => {} });

  const { rows, unstarted } = api.cosShareRows();
  eq(made, 0, 'listing the chats made no folder');
  eq(rows.length, 3, 'only the live chats are listed');
  eq(unstarted, 2, 'the actions never started in Claude are counted, not listed');
  ok(rows.every(r => /claude\.ai\/chat\//.test(r.x.url)), 'every row is a real chat, so there is something to share');
  ok(!rows.some(r => r.x.name === 'Finished chat'), 'a finished chat is not open');
  ok(!rows.some(r => r.x.name === 'Archived chat'), 'an archived chat is not open');
  ok(!rows.some(r => r.x.name === 'A skill'), 'a Skill is not a staff chat');
  ok(!rows.some(r => r.x.name === 'An output'), 'something they produced is not a chat to share');
  ok(!rows.some(r => r.x.name === 'Chief chat'), 'the chief of staff is not one of his staff');
  ok(rows.some(r => r.p.name === 'NCTI'), 'every profile is included, which is what he asked for');
  eq(api.cosShareOk('kevin@monkeybaa.com.au'), true, 'a real address is allowed');
  eq(api.cosShareOk('not an address'), false, 'rubbish is refused');
  eq(api.cosShareOk(''), false, 'and so is nothing');

  console.log(`\n${pass} passed, ${fails.length} failed`);
  for (const f of fails) console.log('FAIL: ' + f);
  process.exit(fails.length ? 1 : 0);
})();
