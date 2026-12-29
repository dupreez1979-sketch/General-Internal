// Do a staff member's instructions really land in their Claude Project's Instructions box?
//
// They did not always. The app typed into the FIRST text box in Claude's dialog. On a dialog shaped with
// another box before it (a description, a search) the instructions went into that one, Save was pressed,
// and the app recorded the staff member as set up while the Instructions box was still empty. Four staff
// ended up on projects with blank instructions and the app never said a word.
//
// So the box is now found by what it is called, and the instructions are read back out of the project
// after Save. This test lifts INSTR_FIND, FILL_INSTRUCTIONS and SAVE_INSTRUCTIONS out of index.html and
// runs them in a real browser against both dialog shapes, because they are page scripts and need a DOM.
// Run it after touching the Claude Project setup:  node test/instrbox.js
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

// the real code, exactly as the app injects it
const findSrc = cut('  const INSTR_FIND = `', '\n  // The instructions go into the project');
const fillSrc = cut('  const FILL_INSTRUCTIONS = text => `', '\n  // Presses Save in that same box');
const saveSrc = cut('  const SAVE_INSTRUCTIONS = text => `', '\n  // One staff member');
const pushSrc = cut('  function cosInstrPush(n, quiet) {', '\n  // Every staff member whose instructions are behind');

let pass = 0;
const fail = [];
const ok = (what, got, want) => {
  if (got === want) { pass++; return; }
  fail.push(`${what}\n    got:  ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`);
};

const WANT = 'You are the Board Secretary at NCTI.\n\nYour role: keeps the board papers straight.';

// Claude's own dialog, in the shapes the app has to cope with.
const SHAPES = {
  // One box, named only by the heading above it. This is the shape the old code was written against.
  classic: `<div role="dialog"><h2>Instructions</h2><div><textarea id="ta"></textarea></div>
    <button>Cancel</button><button>Save</button></div>`,
  // A description box FIRST, then the real one. The old code typed into the description.
  twoBoxes: `<div role="dialog"><h2>Edit project</h2>
    <div><label for="d">Describe your project, goals, subject, etc.</label><textarea id="d"></textarea></div>
    <div><textarea id="ta" aria-label="Project instructions"></textarea></div>
    <button>Cancel</button><button>Save</button></div>`,
  // Two boxes and nothing says which is which. Nothing may be typed into either.
  blind: `<div role="dialog"><h2>Edit project</h2><textarea id="a"></textarea><textarea id="b"></textarea>
    <button>Cancel</button><button>Save</button></div>`,
  // A rich box rather than a textarea, named by its own label.
  rich: `<div role="dialog"><h2>Project details</h2>
    <div><h3>Instructions</h3><div id="ta" contenteditable="true" style="min-height:40px;width:300px"></div></div>
    <button>Cancel</button><button>Save</button></div>`,
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<!doctype html><title>t</title><body></body>');

  await page.evaluate(([f, g, h]) => {
    const mk = new Function(f + '\n' + g + '\n' + h + '\nreturn { FILL_INSTRUCTIONS, SAVE_INSTRUCTIONS };');
    Object.assign(window, mk());
    // The page as Claude would have it, plus what Save does to it.
    window.put = (html, opts) => {
      const o = opts || {};
      document.body.innerHTML = html + (o.after || '');
      const b = [...document.querySelectorAll('button')].find(e => /^save/i.test(e.textContent.trim()));
      if (b && !o.deadSave) b.addEventListener('click', () => {
        const kept = o.keep === false ? '' : (document.querySelector('#ta') || {}).value
          || ((document.querySelector('#ta') || {}).innerText || '');
        document.querySelector('[role="dialog"]').remove();
        const back = document.createElement('div');
        back.innerHTML = `<h3>Instructions</h3><textarea id="back" aria-label="Project instructions"></textarea>`;
        document.body.append(back);
        document.querySelector('#back').value = kept;
      });
    };
    window.val = sel => { const e = document.querySelector(sel); return e ? (e.tagName === 'TEXTAREA' ? e.value : e.innerText) : null; };
  }, [findSrc, fillSrc, saveSrc]);

  const run = async (which, text) => {
    const script = await page.evaluate(([w, t]) => (w === 'fill' ? window.FILL_INSTRUCTIONS(t) : window.SAVE_INSTRUCTIONS(t)), [which, text]);
    return page.evaluate(script);
  };
  const setup = (html, opts) => page.evaluate(([h, o]) => window.put(h, o), [html, opts || {}]);
  const val = sel => page.evaluate(s => window.val(s), sel);

  // ----- Finding the box -----

  await setup(SHAPES.classic);
  ok('classic dialog: the instructions go in', await run('fill', WANT), 'filled');
  ok('classic dialog: and they are the instructions', await val('#ta'), WANT);

  await setup(SHAPES.twoBoxes);
  ok('two boxes: the instructions go in', await run('fill', WANT), 'filled');
  ok('two boxes: into the one that says instructions', await val('#ta'), WANT);
  ok('two boxes: the description box is left alone', await val('#d'), '');

  await setup(SHAPES.rich);
  ok('a rich box: the instructions go in', await run('fill', WANT), 'filled');
  // A rich box keeps its own idea of line breaks, so compare the way the app itself does, with the spacing folded.
  const flat = x => String(x).replace(/\s+/g, ' ').trim();
  ok('a rich box: and they are the instructions', flat(await val('#ta')), flat(WANT));

  // The one that was the bug. Two boxes, nothing names either: refuse, do not guess.
  await setup(SHAPES.blind);
  ok('nothing names the box: nothing is typed', await run('fill', WANT), 'nobox');
  ok('nothing names the box: the first box is still empty', await val('#a'), '');
  ok('nothing names the box: the second one too', await val('#b'), '');

  // ----- What is already in the box -----

  await setup(SHAPES.classic);
  await page.evaluate(() => { document.querySelector('#ta').value = 'You are the Board Secretary at NCTI.\n\nAlways cc me on board papers.'; });
  ok('an older version of ours: replaced', await run('fill', WANT), 'filled');
  const merged = await val('#ta');
  ok('his own line: kept underneath', merged.includes('Always cc me on board papers.'), true);
  ok('his own line: and ours is on top', merged.indexOf(WANT), 0);

  await setup(SHAPES.classic);
  await page.evaluate(t => { document.querySelector('#ta').value = t; }, WANT);
  ok('already the latest: nothing to change', await run('fill', WANT), 'same');

  // ----- Save, and reading it back -----

  await setup(SHAPES.classic);
  await run('fill', WANT);
  ok('saved and read back out of the project', await run('save', WANT), 'saved');
  ok('read back: it is what we put in', await val('#back'), WANT);

  // Save pressed, box closed, and the instructions are not in there. This is the case that used to be
  // recorded as done.
  await setup(SHAPES.classic, { keep: false });
  await run('fill', WANT);
  ok('save swallowed them: said so, not claimed', await run('save', WANT), 'notsaved');

  // A Save that does nothing: the dialog never closes, so nothing is claimed either way.
  await setup(SHAPES.classic, { deadSave: true });
  await run('fill', WANT);
  ok('save did nothing: not claimed', await run('save', WANT), 'unchecked');

  await setup('<div role="dialog"><h2>Instructions</h2><textarea id="ta"></textarea><button>Cancel</button></div>');
  await run('fill', WANT);
  ok('no Save button: said so', await run('save', WANT), 'none');

  await browser.close();

  // ----- Wired up that way in the app, not just available -----

  ok('the push builds its save script from the same text', /SAVE_INSTRUCTIONS\(want\)/.test(pushSrc), true);
  ok('the push says so when the box was not found', /r === 'nobox'/.test(pushSrc), true);
  ok('the push handles a save that did not stay', /sv === 'notsaved'/.test(pushSrc), true);
  ok('the push handles a save it could not read back', /sv === 'unchecked'/.test(pushSrc), true);
  // mark() is called in two places only: when they were already the latest, and when they were read back
  // out of the project. Every other way out of the push leaves the staff member unmarked.
  ok('done is recorded in two places only', (pushSrc.match(/mark\(\)/g) || []).length, 2);
  for (const bad of ['notsaved', 'unchecked']) {
    const line = pushSrc.split('\n').find(l => l.includes(`sv === '${bad}'`)) || '';
    ok(`a ${bad} save does not record done`, line.includes('mark()'), false);
  }
  ok('nothing still reaches for the first box in the dialog',
    /\[role="dialog"\]'\)\.querySelector|querySelector\('\[role="dialog"\] textarea'\)/.test(fillSrc + saveSrc), false);
  ok('no em dash got in', /\u2014/.test(findSrc + fillSrc + saveSrc + pushSrc), false);

  console.log(`${pass} passed, ${fail.length} failed`);
  if (fail.length) { console.log('\n' + fail.join('\n\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
