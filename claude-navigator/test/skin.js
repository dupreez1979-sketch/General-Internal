// Does the skin survive the trip from the window to Claude's page?
//
// It did not, for several releases. The window sent the profile's colours as an object, the bridge in
// preload.js collapsed them to "true", and main.js then decided a boolean was not an object and switched
// the skin off again. Nothing looked broken: no error, no warning, just the ordinary Claude page.
//
// So this test lifts the real bridge out of preload.js and the real skin code out of main.js and checks
// the two ends still agree. Run it after touching either:  node test/skin.js
const fs = require('fs');
const dir = require('path').join(__dirname, '..') + '/';
const pre = fs.readFileSync(dir + 'preload.js', 'utf8');
const mn  = fs.readFileSync(dir + 'main.js', 'utf8');

const cut = (src, from, to) => { const a = src.indexOf(from); if (a < 0) throw new Error('not found: ' + from); const b = src.indexOf(to, a); return src.slice(a, b); };

// the real bridge, exactly as the renderer calls it
const bridgeSrc = cut(pre, 'skinSet: ', 'skinCheck:').replace(/,\s*$/, '').replace(/^skinSet:\s*/, '');
// the real skin code
const skinSrc = cut(mn, 'const SKIN = {', 'const skinKey = new WeakMap()');
// the real line inside the skin-set handler
const handlerSrc = cut(mn, '  skinOn = p && typeof p', '\n  skinAll');

let sent;
const run = new Function('record', `
  const require = () => ({ nativeTheme: { shouldUseDarkColors: false } });
  const ipcRenderer = { invoke: (ch, p) => record(ch, p) };
  ${skinSrc}
  const bridge = ${bridgeSrc};
  return {
    bridge,
    set: p => { ${handlerSrc} return skinOn; },
    css: () => skinCss(),
    hex: skinHex, pct: skinPct,
    get skinOn() { return skinOn; }, set skinOn(v) { skinOn = v; },
  };
`)((ch, p) => { sent = p; });

let pass = 0, fail = 0;
const ok = (name, cond, got) => { if (cond) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name + (got === undefined ? '' : '   got: ' + JSON.stringify(got))); } };

// What the renderer really sends (index.html:22511)
const fromWindow = { tint: '#3D7FD6', accent: '#99351E', accentOn: '#FFFFFF', second: '#1B5A68', side: '14%', bar: '7%' };

run.bridge(fromWindow);
ok('bridge passes an object, not a boolean', sent !== null && typeof sent === 'object', sent);
ok('bridge keeps the tint', sent && sent.tint === '#3D7FD6', sent && sent.tint);
ok('bridge keeps all six keys', sent && Object.keys(sent).length === 6, sent && Object.keys(sent));

const after = run.set(sent);
ok('main accepts it as the skin', after !== null && typeof after === 'object', after);

run.skinOn = sent;
const css = run.css();
ok('stylesheet is built', css.length > 200, css.length);
ok('stylesheet carries the sentinel', css.includes('--nav-skin-live:1!important'));
ok('stylesheet carries the profile tint', css.includes('#3D7FD6'));
ok('stylesheet targets .cds-root', css.includes('.cds-root{'));
ok('every declaration says !important', css.split(';').filter(d => d.includes(':') && !d.includes('!important')).length === 0);
ok('the wash uses the second colour', css.includes('#1B5A68') && css.includes('linear-gradient'));

// Turning it off
run.bridge(false);
ok('off sends null', sent === null, sent);
ok('main switches the skin off', run.set(sent) === null);

// Nothing but a plain colour or percentage reaches Claude's page
ok('a junk colour is refused', run.hex('red; } body { display:none') === '');
ok('a junk percentage is refused', run.pct('14px') === '');
ok('a real colour is kept', run.hex('#AB12EF') === '#AB12EF');

// Prove this test would have caught the bug that shipped
let old;
new Function('record', 'const ipcRenderer = { invoke: (ch, p) => record(ch, p) }; return (on => ipcRenderer.invoke("skin-set", !!on));')(
  (ch, p) => { old = p; })(fromWindow);
const oldReached = (p => (p && typeof p === 'object' ? p : null))(old);
ok('the old bridge really did break it (boolean in, skin off)', old === true && oldReached === null, { old, oldReached });

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
