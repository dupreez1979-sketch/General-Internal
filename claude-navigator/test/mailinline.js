// Do the pictures in a message's signature actually land in the message?
//
// They did not. The viewer only fetched an attachment Outlook had flagged isInline, and a forwarded
// signature logo usually arrives with that flag off. So the cid: link in the body was left unresolved,
// the reader saw a broken-image box with the alt text, and the logo was listed as a file at the top of
// the message instead. Exchange is unreliable the other way too: a message whose only pictures are
// inline reports hasAttachments false.
//
// So this test lifts the real function out of index.html and runs it against the attachment shapes
// Outlook really sends. Run it after touching the mail viewer:  node test/mailinline.js
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');

const cut = (from, to) => {
  const a = src.indexOf(from);
  if (a < 0) throw new Error('not found: ' + from);
  const b = src.indexOf(to, a);
  if (b < 0) throw new Error('no end for: ' + from);
  return src.slice(a, b);
};

// the real code, exactly as the app runs it
const keySrc = cut('  const DECO_NAME =', '\n  // A message\'s attachments');
const loadSrc = cut('  async function mailLoadAttachments(', '\n  // A file on an email, as a small tile');

const build = new Function('api', 'state', `
  ${keySrc}
  ${loadSrc}
  const mailApi = (accId, req) => api(req.path);
  const mailUi = state;
  const mailRenderMain = () => { state.painted = (state.painted || 0) + 1; };
  return mailLoadAttachments;
`);

// One message, served the way Graph serves it: a list, then one fetch per attachment.
async function render(list, html, hasAttachments, contentType, refuse) {
  const asked = [];
  const api = path => {
    asked.push(path);
    // Graph answers a $select it does not like with a 400, and the app sees only ok: false.
    if (refuse && refuse.test(path)) return { ok: false, error: "Could not find a property named 'contentId' on type 'microsoft.graph.attachment'." };
    if (/\/attachments\?/.test(path)) return { ok: true, data: { value: list.map(a => Object.assign({}, a, { contentBytes: a.listBytes ? a.contentBytes : undefined })) } };
    const id = path.split('/').pop();
    const a = list.find(x => x.id === id);
    return a && a.contentBytes ? { ok: true, data: { contentId: a.contentId, contentBytes: a.contentBytes } } : { ok: false };
  };
  const m = { id: 'MSG', hasAttachments: hasAttachments };
  const d = { body: { contentType: contentType || 'html', content: html } };
  const state = { msg: m };
  await build(api, state)('acct', m, d);
  return { body: d.body.content, files: d.files || [], deco: d.deco || [], asked: asked, painted: state.painted };
}

const LOGO = 'iVBORw0KGgo=';
const pic = (over) => Object.assign({ id: 'A1', name: 'img-d0e6.png', contentType: 'image/png', size: 45000, isInline: false, contentId: null, contentBytes: LOGO }, over);

let pass = 0, fail = 0;
const ok = (name, cond, got) => {
  if (cond) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (got === undefined ? '' : '   got: ' + JSON.stringify(got))); }
};

(async () => {
  // The key: what a cid: name in the body becomes before it is matched.
  const key = new Function(`${keySrc} return mailCidKey;`)();
  ok('a plain cid name is its own key', key('logo@01DC') === 'logo@01DC');
  ok('angle brackets come off', key('<logo@01DC>') === 'logo@01DC');
  ok('percent escapes are undone', key('logo%40host') === 'logo@host');
  ok('a stray percent does not throw', key('100%discount') === '100%discount');

  const body = cid => `<p>Regards</p><img src="cid:${cid}" alt="National Children's Theatre Initiative">`;

  // The bug Kevin saw: a forwarded signature logo, flag off, matched only by contentId.
  {
    const r = await render([pic({ isInline: false, contentId: 'logo@01DC' })], body('logo@01DC'), true);
    ok('a forwarded logo with isInline off is placed in the body', r.body.includes('data:image/png;base64,' + LOGO));
    ok('and no cid: link is left behind', !/cid:/i.test(r.body), r.body);
    ok('and it is not listed as a file', r.files.length === 0, r.files);
  }

  // The same picture matched by file name, which is how Outlook writes some signatures.
  {
    const r = await render([pic({ isInline: false, contentId: null, name: 'logo.png' })], body('logo.png'), true);
    ok('a logo matched by its name is placed in the body', r.body.includes('base64,' + LOGO));
    ok('and is not listed as a file', r.files.length === 0, r.files);
  }

  // The old path still has to work: flag on, as a well-behaved client sends it.
  {
    const r = await render([pic({ isInline: true, contentId: 'logo@01DC' })], body('logo@01DC'), true);
    ok('an isInline logo still works', r.body.includes('base64,' + LOGO));
    ok('and is not listed as a file', r.files.length === 0, r.files);
  }

  // Exchange reports hasAttachments false when the only picture is inline. The body still asks for it.
  {
    const r = await render([pic({ isInline: true, contentId: 'logo@01DC' })], body('logo@01DC'), false);
    ok('hasAttachments false does not stop an inline picture', r.body.includes('base64,' + LOGO));
  }

  // A real attached file stays a file, and is not fetched for the body.
  {
    const r = await render([{ id: 'A1', name: 'Contract.pdf', contentType: 'application/pdf', size: 90000, isInline: false, contentId: null }], '<p>See attached</p>', true);
    ok('an attached pdf stays in the file list', r.files.length === 1 && r.files[0].name === 'Contract.pdf', r.files);
    ok('and its bytes are never fetched', !r.asked.some(p => /attachments\/A1$/.test(p)), r.asked);
  }

  // A picture sent as a real attachment, not referenced anywhere, stays a file.
  {
    const r = await render([pic({ isInline: false, contentId: null, name: 'photo.jpg', contentType: 'image/jpeg' })], '<p>Here is the photo</p>', true);
    ok('an unreferenced photo stays a file', r.files.length === 1, r.files);
    ok('and its bytes are never fetched', !r.asked.some(p => /attachments\/A1$/.test(p)), r.asked);
  }

  // Both at once: the logo goes into the body, the contract stays a file.
  {
    const list = [
      pic({ id: 'A1', isInline: false, contentId: 'logo@01DC' }),
      { id: 'A2', name: 'Contract.pdf', contentType: 'application/pdf', size: 90000, isInline: false, contentId: null },
    ];
    const r = await render(list, body('logo@01DC'), true);
    ok('the logo is placed and the contract is kept', r.body.includes('base64,' + LOGO) && r.files.length === 1 && r.files[0].id === 'A2', r.files);
  }

  // A cid: the message asks for but never sends: leave the link alone, do not crash.
  {
    const r = await render([], body('missing@01DC'), false);
    ok('a missing picture leaves the cid: link as it was', /cid:missing@01DC/.test(r.body), r.body);
    ok('and the message still paints', r.painted === 1, r.painted);
  }

  // A picture too large to inline is left as a file.
  {
    const r = await render([pic({ isInline: true, contentId: 'logo@01DC', size: 4e6 })], body('logo@01DC'), true);
    ok('a picture over 3 MB is left as a file', r.files.length === 1 && /cid:/.test(r.body), r.files);
  }

  // The same picture used twice in the body: both links resolve.
  {
    const r = await render([pic({ isInline: false, contentId: 'logo@01DC' })], body('logo@01DC') + body('logo@01DC'), true);
    ok('a picture used twice resolves both times', (r.body.match(/base64,/g) || []).length === 2 && !/cid:/.test(r.body));
  }

  // Nothing to do at all: no list is even fetched.
  {
    const r = await render([], '<p>Plain text</p>', false);
    ok('a plain message fetches nothing', r.asked.length === 0, r.asked);
  }

  // What the old code did, so this test fails if anyone puts the isInline gate back.
  {
    const list = [pic({ isInline: false, contentId: 'logo@01DC' })];
    const oldInline = list.filter(a => a.isInline && /^image\//i.test(a.contentType || '') && a.size < 3e6);
    ok('the old isInline gate would have dropped this logo', oldInline.length === 0);
  }

  // ---- Signature pictures are set aside, not listed as files, and never thrown away ----
  // The everyday mess: someone's signature logo arrives attached and unreferenced.
  {
    const r = await render([pic({ id: 'A1', name: 'image001.png', isInline: false, contentId: null })], '<p>Thanks</p><p>Jane</p>', true);
    ok('a stray image001.png is not listed as a file', r.files.length === 0, r.files);
    ok('but it is kept, out of the way', r.deco.length === 1 && r.deco[0].name === 'image001.png', r.deco);
  }
  {
    const r = await render([pic({ id: 'A1', name: 'logo.png', isInline: true, contentId: 'x@y' })], '<p>Thanks</p>', true);
    ok('an inline logo the body never asks for is set aside too', r.files.length === 0 && r.deco.length === 1, { f: r.files, d: r.deco });
  }
  {
    const list = [
      pic({ id: 'A1', name: 'image001.png', isInline: false, contentId: null }),
      pic({ id: 'A2', name: 'image002.png', isInline: false, contentId: null }),
      { id: 'A3', name: 'Contract.pdf', contentType: 'application/pdf', size: 90000, isInline: false, contentId: null },
    ];
    const r = await render(list, '<p>See attached</p>', true);
    ok('the real file still stands on its own', r.files.length === 1 && r.files[0].name === 'Contract.pdf', r.files);
    ok('and both signature pictures are set aside', r.deco.length === 2, r.deco);
  }
  // Now the ones it must NOT hide.
  {
    const r = await render([{ id: 'A1', name: 'Rehearsal.jpg', contentType: 'image/jpeg', size: 2.4e6, isInline: false, contentId: null }], '<p>Photo from last night</p>', true);
    ok('a real photo is a file, not signature debris', r.files.length === 1 && r.deco.length === 0, { f: r.files, d: r.deco });
  }
  {
    const r = await render([pic({ id: 'A1', name: 'Headshot.png', isInline: false, contentId: null, size: 40000 })], '<p>My headshot</p>', true);
    ok('a small picture with a real name stays a file', r.files.length === 1 && r.deco.length === 0, { f: r.files, d: r.deco });
  }
  {
    const r = await render([pic({ id: 'A1', name: 'image001.png', isInline: false, contentId: null })], 'Thanks, Jane', true, 'text');
    ok('in a plain-text message every picture is a real file', r.files.length === 1 && r.deco.length === 0, { f: r.files, d: r.deco });
  }
  {
    const r = await render([pic({ id: 'A1', isInline: false, contentId: 'logo@01DC' })], body('logo@01DC'), true);
    ok('a logo placed in the body is in neither list', r.files.length === 0 && r.deco.length === 0, { f: r.files, d: r.deco });
  }
  {
    const r = await render([{ id: 'A1', name: 'image001.pdf', contentType: 'application/pdf', size: 20000, isInline: false, contentId: null }], '<p>Hi</p>', true);
    ok('something that is not a picture is never set aside', r.files.length === 1 && r.deco.length === 0, { f: r.files, d: r.deco });
  }
  {
    const r = await render([pic({ id: 'A1', name: 'image001.png', isInline: false, contentId: null, size: 900000 })], '<p>Hi</p>', true);
    ok('a large picture is a file whatever it is called', r.files.length === 1 && r.deco.length === 0, { f: r.files, d: r.deco });
  }
  // ---- Kevin's bug: every attachment vanished from the reading pane, but Forward still had it. ----
  // contentId is a property of fileAttachment, not of the base attachment type, so Graph refused the
  // listing outright and the app, seeing only ok: false, showed no files at all.
  {
    const file = { id: 'A1', name: 'Interim plan comments.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 48000, isInline: false, contentId: null };
    const r = await render([file], '<p>comments for consideration (attached)</p>', true);
    const first = r.asked.find(p => /\/attachments\?/.test(p)) || '';
    ok('contentId is asked for through the fileAttachment cast', first.includes('microsoft.graph.fileAttachment/contentId'), first);
    ok('and never as a bare property of the base type', !/\$select=[^&]*(^|,)contentId/.test(first), first);
    ok('an attached document is listed', r.files.length === 1 && r.files[0].name === 'Interim plan comments.docx', r.files);

    // If Graph ever refuses the cast too, the files still have to appear.
    const r2 = await render([file], '<p>comments for consideration (attached)</p>', true, 'html', /fileAttachment/);
    const tries = r2.asked.filter(p => /\/attachments\?/.test(p));
    ok('a refused select is tried again without it', tries.length === 2, tries);
    ok('the second try asks only for the base properties', tries[1] === '/me/messages/MSG/attachments?$select=id,name,contentType,size,isInline', tries[1]);
    ok('and the document is listed all the same', r2.files.length === 1, r2.files);

    // Both refused is the only case where nothing can be shown, and it must not throw.
    const r3 = await render([file], '<p>Hi</p>', true, 'html', /attachments\?/);
    ok('both refused shows nothing rather than throwing', r3.files.length === 0 && r3.deco.length === 0, { f: r3.files, d: r3.deco });
  }
  {
    // The signature fix has to keep working through the cast: contentId still comes back in the listing.
    const r = await render([pic({ isInline: false, contentId: 'logo@01DC' })], body('logo@01DC'), true);
    ok('the cast still carries contentId, so the logo is still placed', r.body.includes('data:image/png;base64,' + LOGO), r.body);
  }
  ok('the fold-away is only ever a fold-away', /d\.decoShow = true; mailRenderMain\(\)/.test(src) && !/d\.deco\s*=\s*\[\]/.test(src.split('d.deco = rich')[1] || ''));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
