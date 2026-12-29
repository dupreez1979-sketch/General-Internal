// Does the diary come up at once, and is what it shows ever a lie?
//
// The diary was read from Microsoft on every launch, so it came up blank and stayed blank until the slowest
// account answered. Keeping the last read fixes that, and introduces a worse failure if it is done carelessly:
// a diary that is missing a meeting looks exactly like a diary with nothing on. So the rules this test holds
// are that the cache is kept whole or not at all, is used only for the range it was actually read for, and
// never claims to be a finished read.
//
// The two functions are lifted out of index.html with a regex, never retyped.
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('FAIL: ' + m); } };
const eq = (a, b, m) => ok(a === b, `${m}\n  got:    ${JSON.stringify(a)}\n  wanted: ${JSON.stringify(b)}`);

function cut(from, to) {
  const i = src.indexOf(from);
  if (i < 0) throw new Error('not found: ' + from.slice(0, 60));
  const j = src.indexOf(to, i + from.length);
  if (j < 0) throw new Error('end not found after: ' + from.slice(0, 60));
  return src.slice(i, j);
}

const body = cut('  const CAL_CACHE =', '\n  const calTz =');
ok(/function calCacheSave/.test(body) && /function calCacheUse/.test(body), 'both halves were lifted');

const KEY = '1000|2000';
const inst = (accId, title) => ({ key: 'g:' + title, uid: 'u', start: 1, end: 2, g: { acc: accId, id: title }, ev: { title } });

// A store and a calG, built fresh for each case.
const build = (stored, calG) => {
  const store = { v: stored };
  let painted = 0;
  const ls = { get: () => store.v, set: (k, v) => { store.v = v; } };
  const fns = new Function('ls', 'calG', 'calRender', `${body} return { calCacheSave, calCacheUse, CAL_CACHE_MAX };`)(
    ls, calG, () => { painted++; });
  return { ...fns, store, calG, paints: () => painted };
};
const fresh = (over = {}) => Object.assign({
  accounts: [{ id: 'a1' }, { id: 'a2' }], inst: [], key: KEY, at: Date.now() - 60e3, err: '', cachedAt: 0, loading: false,
}, over);

// ---- a whole read is kept and comes back ----
{
  const g = fresh({ inst: [inst('a1', 'Board'), inst('a2', 'Finance')] });
  const t = build(null, g);
  t.calCacheSave();
  ok(t.store.v && t.store.v.length > 10, 'a finished read is kept');

  const g2 = fresh({ inst: [], at: 0 });
  const t2 = build(t.store.v, g2);
  eq(t2.calCacheUse(KEY), true, 'and is used on the next launch');
  eq(g2.inst.length, 2, 'with both meetings on it');
  eq(g2.inst[0].ev.title, 'Board', 'in the order they were read');
  eq(t2.paints(), 1, 'and the diary is painted once, straight away');
}

// ---- what must never be kept ----
{
  const partial = fresh({ inst: [inst('a1', 'Board')], err: 'kevin@example: the request timed out' });
  const t = build(null, partial);
  t.calCacheSave();
  ok(!t.store.v, 'a read where an account failed is never kept, because it is missing meetings');

  const never = fresh({ inst: [inst('a1', 'Board')], at: 0 });
  const t2 = build(null, never);
  t2.calCacheSave();
  ok(!t2.store.v, 'and neither is a read that never finished');

  const nokey = fresh({ inst: [inst('a1', 'Board')], key: '' });
  const t3 = build(null, nokey);
  t3.calCacheSave();
  ok(!t3.store.v, 'and neither is one with no range of its own');
}

// ---- what must never be used ----
{
  const g = fresh({ inst: [inst('a1', 'Board')] });
  const t = build(null, g); t.calCacheSave();
  const saved = t.store.v;

  const other = fresh({ inst: [], at: 0 });
  const t2 = build(saved, other);
  eq(t2.calCacheUse('9000|9999'), false, 'a cache read for another range is not used');
  eq(other.inst.length, 0, 'and nothing is put on the diary');
  eq(t2.paints(), 0, 'and nothing is painted');

  const old = JSON.parse(saved); old.at = Date.now() - 20 * 864e5;
  const t3 = build(JSON.stringify(old), fresh({ inst: [], at: 0 }));
  eq(t3.calCacheUse(KEY), false, 'a cache from three weeks ago is not used');

  for (const [why, v] of [['nothing stored', null], ['an empty string', ''], ['rubbish', '{oh dear'],
    ['the wrong version', '{"v":2,"key":"1000|2000","at":' + (Date.now() - 60e3) + ',"inst":[{}]}'],
    ['no meetings in it', '{"v":1,"key":"1000|2000","at":' + (Date.now() - 60e3) + ',"inst":[]}']]) {
    const t4 = build(v, fresh({ inst: [], at: 0 }));
    eq(t4.calCacheUse(KEY), false, `${why} is handled without throwing`);
  }
}

// ---- an account signed out of ----
{
  const g = fresh({ inst: [inst('a1', 'Board'), inst('a2', 'Finance')] });
  const t = build(null, g); t.calCacheSave();

  const gone = fresh({ accounts: [{ id: 'a1' }], inst: [], at: 0 });
  const t2 = build(t.store.v, gone);
  eq(t2.calCacheUse(KEY), true, 'the rest of the cache is still used');
  eq(gone.inst.length, 1, 'but a removed account\u2019s meetings are dropped');
  eq(gone.inst[0].ev.title, 'Board', 'and the remaining one is the right one');

  const allGone = fresh({ accounts: [{ id: 'zz' }], inst: [], at: 0 });
  const t3 = build(t.store.v, allGone);
  eq(t3.calCacheUse(KEY), false, 'and with every account gone the cache is not used at all');
  eq(allGone.inst.length, 0, 'leaving the diary empty rather than wrong');
}

// ---- the invariant that keeps reminders and refreshes honest ----
// calG.at means "a real read finished". Reminders fire from it and the ten-minute refresh keys off it,
// so a cache that set it would fire reminders for yesterday's diary and suppress the live read.
{
  const g = fresh({ inst: [inst('a1', 'Board')] });
  const t = build(null, g); t.calCacheSave();

  const g2 = fresh({ inst: [], at: 0, key: '' });
  const t2 = build(t.store.v, g2);
  t2.calCacheUse(KEY);
  eq(g2.at, 0, 'using the cache does not claim a read finished');
  eq(g2.key, '', 'and does not claim the range has been read, which would skip the live read');
  ok(g2.cachedAt > 0, 'it records when the cache was read instead');
}

// ---- too big to keep whole ----
{
  const many = []; for (let i = 0; i < 40000; i++) many.push(inst('a1', 'Meeting number ' + i));
  const g = fresh({ inst: many });
  const t = build('something was here', g);
  t.calCacheSave();
  ok(JSON.stringify({ v: 1, key: KEY, at: g.at, inst: many }).length > t.CAL_CACHE_MAX, 'the case really is over the limit');
  eq(t.store.v, '', 'an oversized diary is not kept in part, it is not kept at all');
  const t2 = build(t.store.v, fresh({ inst: [], at: 0 }));
  eq(t2.calCacheUse(KEY), false, 'so the next launch simply has no cache');
}

// ---- the wiring ----
{
  ok(/if \(!calG\.at && !calG\.inst\.length\) calCacheUse\(key\);/.test(src),
    'the cache is only used when nothing has been read yet, so it never overwrites live meetings');
  ok(/calG\.inst = out; calG\.key = key; calG\.at = Date\.now\(\); calG\.cachedAt = 0;/.test(src),
    'a finished read clears the "from cache" mark');
  ok(/calG\.loading = false;\n    calCacheSave\(\);/.test(src), 'and is kept once the read is over');
  ok(/const busy = Object\.values\(calUi\.loading\)\.some\(Boolean\) \|\| calG\.loading;/.test(src),
    'the header now counts the Microsoft read as busy, which it never did before');
  ok(/const lastAt = Math\.max\(0, calG\.at \|\| 0, \.\.\.Object\.values\(calUi\.fetchedAt\)\);/.test(src),
    'and "Updated" counts the Microsoft read too');
  ok(/calG\.cachedAt \? `Last read \$\{/.test(src),
    'and while showing a cache it says it is reading again, rather than passing it off as current');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
