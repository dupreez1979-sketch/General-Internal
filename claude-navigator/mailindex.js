// Mail search: keeping the index (mailindex-worker.js) in step with your mailboxes.
//
// For each account, and each shared mailbox under it, every folder except Junk is read in newest first, one page at
// a time and one request at a time, so the rest of Mail stays quick. Newest first matters: until a folder is
// finished, what you can search is the part of it you are most likely to want. Every folder gives up its most
// recent mail before any folder is read in deeply. Once a folder is all in, the app switches to asking Microsoft
// only for what changed ("delta" links), every few minutes. Where it has got to is saved after every page, so
// quitting the app loses nothing: it carries on from there next time.
//
// What is kept, on this Mac only, in the app's data folder: who an email is from and to, its subject, date, and
// the first few thousand characters of its text. Removing an account from the app removes its index.

const { app, utilityProcess } = require('electron');
const fs = require('fs');
const path = require('path');
const accounts = require('./accounts');
const maillog = require('./maillog');

const dir = () => path.join(app.getPath('userData'), 'mailindex');
const stateFile = () => path.join(dir(), 'state.json');
const SELECT = 'subject,from,toRecipients,ccRecipients,receivedDateTime,bodyPreview,hasAttachments,isRead,isDraft,conversationId';
const TEXT_MAX = 3000;
const FIRST_PAGES = 8;                    // the newest ~200 of every folder, before any folder is read in deeply

let worker = null, ready = null, seq = 0;
const waiting = new Map();
let state = null;                         // { boxes: { key: { folders: { id: { name, link, done } }, error, at } } }
let boxes = [];                           // [{ acc, box }] : the mailboxes to keep indexed (box '' is the account's own)
let running = false, stopping = false, counts = {}, timer = null;

const keyOf = b => (b.box ? `${b.acc}>${b.box}` : b.acc);
function loadState() {
  if (state) return state;
  try { state = JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch (e) { state = { boxes: {} }; }
  if (!state.boxes) state.boxes = {};
  return state;
}
function saveState() { try { fs.mkdirSync(dir(), { recursive: true }); fs.writeFileSync(stateFile(), JSON.stringify(state)); } catch (e) { /* try again next page */ } }

function ask(msg) {
  return new Promise(resolve => {
    if (!worker) return resolve({ ok: false, error: 'Search is not running' });
    const id = ++seq;
    waiting.set(id, resolve);
    worker.postMessage(Object.assign({ id }, msg));
  });
}
function start() {
  if (ready) return ready;
  worker = utilityProcess.fork(path.join(__dirname, 'mailindex-worker.js'), [], { serviceName: 'Mail search' });
  worker.on('message', m => { const r = waiting.get(m.id); if (r) { waiting.delete(m.id); r(m.data); } });
  worker.on('exit', () => { worker = null; ready = null; for (const r of waiting.values()) r({ ok: false, error: 'Search stopped' }); waiting.clear(); });
  ready = ask({ op: 'init', dir: dir() }).then(r => { if (r && r.counts) counts = r.counts; return r; });
  return ready;
}

const clean = t => String(t || '').replace(/\r/g, '').replace(/[ \t ]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const people = l => (l || []).map(x => x.emailAddress).filter(Boolean).map(e => `${e.name || ''} ${e.address || ''}`.trim()).join(', ');
function toDoc(key, folderId, m) {
  const f = (m.from && m.from.emailAddress) || {};
  // (A draft is indexed by its subject and people only: its words are not kept, as a draft can hold notes from a meeting.)
  const body = m.isDraft ? '' : m.body && m.body.contentType && String(m.body.contentType).toLowerCase() === 'text' ? clean(m.body.content).slice(0, TEXT_MAX) : '';
  return {
    k: `${key}|${m.id}`, i: m.id, a: key, f: folderId, s: m.subject || '', fn: f.name || '', fa: f.address || '', w: `${f.name || ''} ${f.address || ''}`.trim(),
    t: people((m.toRecipients || []).concat(m.ccRecipients || [])), d: Date.parse(m.receivedDateTime) || 0, p: m.isDraft ? '' : m.bodyPreview || '', x: m.isDraft ? '' : body || clean(m.bodyPreview),
    h: m.hasAttachments ? 1 : 0, r: m.isRead ? 1 : 0, dr: m.isDraft ? 1 : 0, c: m.conversationId || '',
  };
}

async function listFolders(b) {
  const who = b.box ? `/users/${encodeURIComponent(b.box)}` : '/me';
  const out = [];
  const junk = await accounts.graphBg(b.acc, { path: `${who}/mailFolders/junkemail?$select=id` });
  // Deleted Items is left out as well: it is often the biggest folder by far, and rarely what you are looking for.
  const bin = await accounts.graphBg(b.acc, { path: `${who}/mailFolders/deleteditems?$select=id` });
  const skip = new Set([junk.ok && junk.data && junk.data.id, bin.ok && bin.data && bin.data.id].filter(Boolean));
  const walk = async (path0, depth) => {
    let p = `${path0}?$top=100&$select=id,displayName,childFolderCount,totalItemCount`;
    for (let page = 0; p && page < 20; page++) {
      const r = await accounts.graphBg(b.acc, { path: p });
      if (!r.ok) { if (!depth) throw Object.assign(new Error(r.error || 'Could not read the folders'), { needsSignIn: r.needsSignIn }); return; }
      for (const f of r.data.value || []) {
        if (skip.has(f.id) || /^(conversation history|sync issues|rss feeds|rss subscriptions|conflicts|local failures|server failures|outbox)$/i.test(f.displayName || '')) continue;
        out.push({ id: f.id, name: f.displayName || '', total: f.totalItemCount || 0 });
        if (f.childFolderCount && depth < 6) await walk(`${who}/mailFolders/${f.id}/childFolders`, depth + 1);
      }
      p = r.data['@odata.nextLink'] || null;
    }
  };
  await walk(`${who}/mailFolders`, 0);
  return out;
}

// Microsoft asked the app to slow down: stop reading this mailbox in for a good while (longer each time it happens
// in a row), so your own mail is never held up by it. It carries on from where it stopped.
function rest(st, seconds) {
  st.rests = Math.min(6, (st.rests || 0) + 1);
  const mins = Math.max(Math.ceil((seconds || 0) / 60), Math.min(60, 5 * Math.pow(2, st.rests - 1)));
  st.restUntil = Date.now() + mins * 60e3; st.error = '';
  maillog.add({ kind: 'index', error: `Search indexing is resting for ${mins} minutes because Microsoft asked the app to slow down` });
  saveState();
}
async function syncBox(b) {
  const key = keyOf(b), who = b.box ? `/users/${encodeURIComponent(b.box)}` : '/me';
  const S = loadState();
  const st = S.boxes[key] = S.boxes[key] || { folders: {} };
  st.error = '';
  if (st.restUntil && st.restUntil > Date.now()) return;      // resting, as Microsoft asked
  let folders;
  try { folders = await listFolders(b); } catch (e) { st.error = e.needsSignIn ? 'Sign in again' : String(e.message || e); saveState(); return; }
  // Folders that have gone: forget their mail.
  const live = new Set(folders.map(f => f.id));
  for (const id of Object.keys(st.folders)) if (!live.has(id)) { delete st.folders[id]; await ask({ op: 'dropFolder', acc: key, folder: id }); }
  // Two rounds: every folder gives up its newest few hundred first, then they are read in deeply. So a big Inbox
  // no longer keeps the rest of your mail out of search for hours.
  for (const round of [0, 1]) {
    for (const f of folders) {
      if (stopping) return;
      const fs0 = st.folders[f.id];
      if (!round && fs0 && (fs0.backDone || fs0.done)) continue;      // nothing new to skim: its deep turn comes next
      if (await syncFolder(b, key, who, st, f, round ? 4000 : FIRST_PAGES)) return;
    }
  }
  st.at = Date.now(); st.rests = 0;
  saveState();
}

// One folder, as far as maxPages will take it. Returns 'rest' when Microsoft asked the app to slow down.
async function syncFolder(b, key, who, st, f, maxPages) {
  const fs0 = st.folders[f.id] = Object.assign(st.folders[f.id] || {}, { name: f.name, total: f.total });
  if (fs0.done && fs0.backDone === undefined) fs0.backDone = true;    // read in fully before the app worked this way
  let noBody = !!fs0.noBody;
  const body = () => (noBody ? '' : ',body');
  const deltaStart = () => `${who}/mailFolders/${f.id}/messages/delta?$select=${SELECT}${body()}`;
  const backStart = () => `${who}/mailFolders/${f.id}/messages?$orderby=receivedDateTime%20desc&$top=25&$select=${SELECT}${body()}`;
  // Newest first until the folder is all in, then Microsoft's delta link for what changes from now on.
  const back = !fs0.backDone;
  let link = back ? (fs0.back || backStart()) : (fs0.link || deltaStart());
  for (let page = 0; link && page < maxPages && !stopping; page++) {
    await new Promise(res => setTimeout(res, 700));                 // unhurried: your own mail comes first
    const r = await accounts.graphBg(b.acc, { path: link, prefer: 'outlook.body-content-type="text", odata.maxpagesize=25' });
    if (!r.ok && (r.status === 429 || r.status === 503)) { rest(st, r.retryAfter); return 'rest'; }
    if (!r.ok) {
      // Some mailboxes will not give the text this way: carry on with the short preview Microsoft always gives.
      const first = back ? !fs0.back : !fs0.link;
      if (!noBody && first && (r.status === 400 || r.status === 501)) { noBody = fs0.noBody = true; link = back ? backStart() : deltaStart(); continue; }
      // A link that has gone stale: start this part of the folder again.
      if (!first && (r.status === 410 || r.status === 400)) { if (back) { delete fs0.back; link = backStart(); } else { delete fs0.link; fs0.done = false; link = deltaStart(); } continue; }
      st.error = r.needsSignIn ? 'Sign in again' : r.error || 'Could not read mail'; saveState(); return 'stop';
    }
    const add = [], gone = [];
    for (const m of r.data.value || []) { if (m['@removed']) gone.push(`${key}|${m.id}`); else if (m.receivedDateTime || m.subject !== undefined) add.push(toDoc(key, f.id, m)); }
    if (gone.length) await ask({ op: 'remove', acc: key, keys: gone });
    if (add.length) await ask({ op: 'add', acc: key, docs: add });
    counts[key] = Math.max(0, (counts[key] || 0) + add.length - gone.length);
    const next = r.data['@odata.nextLink'], delta = r.data['@odata.deltaLink'];
    if (back) { fs0.back = next || fs0.back; if (!next) { fs0.backDone = true; delete fs0.back; } }
    else { fs0.link = next || delta || fs0.link; if (delta) fs0.done = true; }
    saveState();
    link = next || null;
  }
  return '';
}

async function syncAll() {
  if (running || !boxes.length || loadState().paused) return;
  running = true; stopping = false;
  try {
    await start();
    const live = new Set(accounts.list().filter(a => !a.needsSignIn).map(a => a.id));
    for (const b of boxes) { if (stopping) break; if (live.has(b.acc)) await syncBox(b); }
    const c = await ask({ op: 'counts' }); if (c && c.counts) counts = c.counts;
  } catch (e) { /* offline: the next round tries again */ }
  running = false;
}

// The window says which mailboxes exist (accounts, and the shared mailboxes you added under them).
function setBoxes(list) {
  const known = new Set(accounts.list().map(a => a.id));
  boxes = (Array.isArray(list) ? list : []).filter(b => b && known.has(String(b.acc))).map(b => ({ acc: String(b.acc), box: /^[^\s\/?#@>|]+@[^\s\/?#@>|]+$/.test(String(b.box || '')) ? String(b.box) : '' }));
  start();
  // Mailboxes no longer here: forget their index.
  const S = loadState(), keep = new Set(boxes.map(keyOf));
  for (const k of Object.keys(S.boxes)) if (!keep.has(k)) { delete S.boxes[k]; ask({ op: 'drop', acc: k }); delete counts[k]; }
  saveState();
  if (!timer) { timer = setInterval(syncAll, 5 * 60e3); setTimeout(syncAll, 8000); }
  return { ok: true };
}
function status() {
  const S = loadState();
  return {
    paused: !!S.paused,
    running,
    boxes: boxes.map(b => {
      const k = keyOf(b), st = S.boxes[k] || { folders: {} }, fl = Object.values(st.folders);
      return { restUntil: st.restUntil && st.restUntil > Date.now() ? st.restUntil : 0, key: k, count: counts[k] || 0, about: fl.reduce((n, f) => n + (f.total || 0), 0), folders: fl.length, done: fl.filter(f => f.backDone || f.done).length, complete: fl.length > 0 && fl.every(f => (f.backDone || f.done) && f.done), error: st.error || '', at: st.at || 0 };
    }),
  };
}
async function search(q, opt) {
  await start();
  const r = await ask({ op: 'search', q: String(q || ''), opt: opt || {} });
  if (r && r.ok) { const S = loadState(); for (const x of r.results) { const st = S.boxes[x._acc]; x._folderName = (st && st.folders[x._folder] && st.folders[x._folder].name) || ''; } }
  return r;
}
// Start a mailbox's index again from nothing.
async function reset(key) {
  stopping = true;
  for (let i = 0; running && i < 100; i++) await new Promise(r => setTimeout(r, 100));
  const S = loadState(); delete S.boxes[key]; saveState();
  await ask({ op: 'drop', acc: key }); delete counts[key];
  setTimeout(syncAll, 500);
  return { ok: true };
}
function stop() { stopping = true; try { if (worker) worker.kill(); } catch (e) { /* gone */ } }

async function texts(keys) { await start(); const r = await ask({ op: 'texts', keys }); return (r && r.texts) || {}; }

function setPaused(on) { const S = loadState(); S.paused = !!on; saveState(); if (on) stopping = true; else setTimeout(syncAll, 500); maillog.add({ kind: 'index', error: on ? 'Search indexing paused by you' : 'Search indexing switched back on' }); return { ok: true, paused: S.paused }; }

module.exports = { setPaused, texts, setBoxes, status, search, reset, syncNow: () => { syncAll(); return { ok: true }; }, stop };
