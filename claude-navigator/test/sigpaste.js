// Can a signature designed somewhere else actually get into the app?
//
// It could not. The signature editor is a contenteditable box, so markup pasted into it arrives as the
// words of the markup: you end up with a signature that reads "<table cellpadding=0 ...". The only other
// way in was the clipboard watcher behind "Design in Claude", which only fires on a design made in Claude
// right then. A signature from a designer, from another mail app, or from a file had nowhere to go.
//
// So there is now a Paste HTML button, and this test lifts the real sigClean and sigPasteHtml out of
// index.html and drives them in a real browser, because sigClean leans on DOMParser.
// Run it after touching the signature editor:  node test/sigpaste.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const cut = (from, to) => {
  const a = src.indexOf(from);
  if (a < 0) throw new Error('not found: ' + from);
  const b = src.indexOf(to, a);
  if (b < 0) throw new Error('no end for: ' + from);
  return src.slice(a, b);
};

// the real code, exactly as the app runs it
const cleanSrc = cut('  function sigClean(src) {', '\n  // A signature somebody designed elsewhere');
const pasteSrc = cut('  function sigPasteHtml(start) {', '\n  const sigLooksLikeDesign =');

let pass = 0;
const fail = [];
const ok = (what, got, want) => {
  if (got === want) { pass++; return; }
  fail.push(`${what}\n    got:  ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`);
};
const has = (what, hay, needle) => ok(what, String(hay).includes(needle), true);
const hasnt = (what, hay, needle) => ok(what, String(hay).includes(needle), false);

// A real NCTI signature, shortened: the shapes that have to survive.
const SIG = '<table cellpadding="0" cellspacing="0" border="0" role="presentation"'
  + ' style="border-collapse:collapse;width:520px;font-family:Arial,Helvetica,sans-serif;color:#073B4C">'
  + '<tr><td width="130" height="6" bgcolor="#EF476F" style="font-size:0;line-height:0">&nbsp;</td></tr>'
  + '<tr><td><img src="https://example.supabase.co/storage/v1/object/public/brand/logo.png" width="150"'
  + ' height="98" alt="National Children&rsquo;s Theatre Initiative" style="display:block;border:0">'
  + '<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:18px"><b>Kevin du Preez</b></p>'
  + '<a href="mailto:someone@example.com" style="font-family:Arial,Helvetica,sans-serif">someone@example.com</a>'
  + '<a href="tel:+61400000000">+61 400 000 000</a>'
  + '<a href="https://example.com/">example.com</a></td></tr></table>';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<!doctype html><title>t</title><body></body>');

  // sigClean and sigPasteHtml, with the two things they reach for stubbed: the dialog maker and toast.
  await page.evaluate(([cleanSrc, pasteSrc]) => {
    window.toasts = [];
    window.toast = m => { window.toasts.push(String(m)); };
    window.mailDlg = (cls, html) => {
      const d = document.createElement('dialog');
      d.className = 'mail-sigdlg cal-evdlg ' + cls;
      d.innerHTML = html;
      document.body.appendChild(d);
      d.addEventListener('close', () => d.remove());
      d.showModal();
      window.dlg = d;
      return d;
    };
    // eslint-disable-next-line no-new-func
    new Function(`${cleanSrc}\n${pasteSrc}\nwindow.sigClean = sigClean; window.sigPasteHtml = sigPasteHtml;`)();
  }, [cleanSrc, pasteSrc]);

  // ---- sigClean keeps what an email needs ----
  const kept = await page.evaluate(s => window.sigClean(s), SIG);
  has('keeps the table', kept, '<table');
  has('keeps the inline font on the table', kept, 'font-family:Arial,Helvetica,sans-serif');
  has('keeps the hosted logo', kept, 'https://example.supabase.co/storage/v1/object/public/brand/logo.png');
  has('keeps the alt text', kept, 'alt="National Children');
  has('keeps bgcolor', kept, 'bgcolor="#EF476F"');
  has('keeps a mailto link', kept, 'href="mailto:someone@example.com"');
  has('keeps a tel link', kept, 'href="tel:+61400000000"');
  has('keeps an https link', kept, 'href="https://example.com/"');
  has('keeps the font on a link', kept, '<a href="mailto:someone@example.com" style="font-family:Arial');

  // ---- sigClean takes out what must never reach a mailbox ----
  const nasty = await page.evaluate(() => window.sigClean(
    '<p onclick="steal()" onmouseover="x()">Hi</p><script>bad()</' + 'script>'
    + '<style>p{color:red}</style><iframe src="https://evil.test"></iframe><form><input name="pw"></form>'
    + '<a href="javascript:bad()">go</a><img src="http://insecure.test/a.png"><svg><circle/></svg>'));
  hasnt('drops script', nasty, 'bad()');
  hasnt('drops style', nasty, '<style');
  hasnt('drops iframe', nasty, '<iframe');
  hasnt('drops form', nasty, '<form');
  hasnt('drops input', nasty, '<input');
  hasnt('drops svg', nasty, '<svg');
  hasnt('drops an onclick handler', nasty, 'onclick');
  hasnt('drops an onmouseover handler', nasty, 'onmouseover');
  hasnt('drops a javascript: link', nasty, 'javascript:');
  has('keeps the words around them', nasty, 'Hi');
  // sigClean's allowlist takes http as well as https, so a plain http picture is kept. Worth knowing:
  // many mail clients will not load one, so a signature wants https. That is a matter for whoever pastes
  // it, not for the cleaner, which is only here to stop things that run.
  has('keeps a plain http picture address', nasty, 'http://insecure.test');

  // ---- a fenced code block, the way Claude hands HTML over ----
  const fenced = await page.evaluate(s => window.sigClean('Here you go:\n```html\n' + s + '\n```\n'), SIG);
  has('unwraps a ```html fence', fenced, '<table');
  hasnt('leaves no backticks behind', fenced, '```');

  // ---- the dialog: Use This returns the cleaned markup ----
  const used = await page.evaluate(s => {
    const p = window.sigPasteHtml('');
    window.dlg.querySelector('textarea').value = s;
    window.dlg.querySelector('[data-x="yes"]').click();
    return p;
  }, SIG);
  has('Use This gives back the signature', used, '<table');
  has('Use This cleans on the way through', used, 'font-family:Arial,Helvetica,sans-serif');
  ok('Use This closes the dialog', await page.evaluate(() => !!document.querySelector('dialog')), false);

  // ---- Cancel changes nothing ----
  const cancelled = await page.evaluate(() => {
    const p = window.sigPasteHtml('<p>before</p>');
    window.dlg.querySelector('textarea').value = '<p>after</p>';
    window.dlg.querySelector('[data-x="no"]').click();
    return p;
  });
  ok('Cancel gives back nothing', cancelled, null);

  // ---- closing the dialog another way is also nothing, and only answers once ----
  const escaped = await page.evaluate(() => {
    const p = window.sigPasteHtml('<p>before</p>');
    window.dlg.close();
    return p;
  });
  ok('closing it gives back nothing', escaped, null);

  // ---- an empty box, or words with no markup, is refused rather than wiping the signature ----
  const refused = await page.evaluate(() => {
    window.toasts = [];
    const p = window.sigPasteHtml('<p>before</p>');
    window.dlg.querySelector('textarea').value = '   ';
    window.dlg.querySelector('[data-x="yes"]').click();
    const stillOpen = !!document.querySelector('dialog');
    window.dlg.querySelector('[data-x="no"]').click();
    return p.then(v => ({ v, stillOpen, said: window.toasts.join('|') }));
  });
  ok('an empty box is refused', refused.v, null);
  ok('an empty box leaves the dialog open', refused.stillOpen, true);
  has('an empty box says so', refused.said, 'did not look like a signature');

  // ---- the box opens on the signature that is there, so it can be read and changed ----
  const prefilled = await page.evaluate(s => {
    window.sigPasteHtml(s);
    const v = window.dlg.querySelector('textarea').value;
    window.dlg.close();
    return v;
  }, SIG);
  ok('the box opens on the current signature', prefilled, SIG);

  await browser.close();

  // ---- the button and the handler are really wired into the dialog ----
  has('the dialog has a Paste HTML button', src, 'data-x="html"');
  has('the button says what it does', src, 'Paste HTML…</button>');
  has('the handler runs sigPasteHtml', src, 'const got = await sigPasteHtml(cur.html);');
  has('the handler leaves the signature alone on Cancel', src, 'if (got === null) return;');
  has('the handler saves what comes back', src, "cur.html = got; sigSync(a.id, pid); paint();");
  has('the textarea has somewhere to be styled', src, 'dialog.sigsrc .sig-src');

  console.log(`${pass} passed, ${fail.length} failed`);
  if (fail.length) { console.log('\n' + fail.join('\n\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
