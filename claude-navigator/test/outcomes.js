// What does check_outcome tell a chat, and what must it never tell one?
//
// The connector keeps two records of a hand-over. The content is sealed to Kevin's Mac, so the server cannot
// read it. Beside it sits a small unsealed record: the reference, the kinds, the states, the date, and now the
// organisation. That second record is why Duet can say what is waiting while the Mac is asleep, and the reason
// it is safe to hold is that it carries no subject and no names. This test holds that line.
//
// The handler is lifted out of connector/index.ts with a regex, never retyped, so the test cannot pass against
// a copy that no longer ships.
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'connector', 'index.ts'), 'utf8');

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

// The handler, with its TypeScript annotations stripped so Node can run it. Only the type syntax goes; every
// statement is the shipped one.
let body = cut('if (p.name === "check_outcome") {', '// A routine reporting in.')
  .replace(/:\s*Record<string,\s*string\[\]>/g, '').replace(/:\s*Record<string,\s*string>/g, '')
  .replace(/\(o:\s*any\)/g, '(o)').replace(/as Record<string, string\[\]>/g, '')
  .replace(/const (\w+):\s*string\[\]\s*=/g, 'const $1 =');

const KINDS = ['emails', 'meetings', 'changes', 'actions', 'documents'];
let answered = null;
const run = (rows, args) => {
  answered = null;
  const fn = new Function('p', 'a', 'sHash', 'db', 'ok', 'KINDS', `
    return (async () => { ${body} })();`);
  return fn({ name: 'check_outcome' }, args, 'h',
    async () => ({ json: async () => rows }),
    (r) => { answered = r; return r; },
    KINDS);
};
const textOf = () => answered.content[0].text;

const row = (ref, profile, state, at) => ({ ref, profile, state, created_at: at || '2026-12-20T09:12:30.000Z' });

(async () => {
  // ----- The thing Duet could not do: what is waiting, by organisation, with the Mac asleep -----
  const rows = [
    row('e38258170b', 'Monkey Baa', { emails: ['waiting'] }, '2026-12-26T22:05:00.000Z'),
    row('85100102c5', 'Monkey Baa', { emails: ['opened'] }, '2026-12-16T01:30:00.000Z'),
    row('aa11bb22cc', 'NCTI', { meetings: ['waiting'], emails: ['done'] }, '2026-12-24T03:00:00.000Z'),
  ];

  await run(rows, {});
  let t = textOf();
  ok(/Reference e38258170b, for Monkey Baa, handed over 2026-12-26 22:05 UTC/.test(t), 'the organisation and the date are named');
  ok(/- Email 1: waiting in the app/.test(t), 'the kind and the state come through');
  ok(/Reference aa11bb22cc, for NCTI/.test(t), 'a second organisation is named as its own');
  ok(/do not guess at the contents/.test(t), 'the chat is told not to invent what an item says');

  // Waiting only.
  await run(rows, { waiting_only: true });
  t = textOf();
  ok(/e38258170b/.test(t) && /aa11bb22cc/.test(t), 'both hand-overs with something waiting are kept');
  ok(!/85100102c5/.test(t), 'one with nothing waiting is left out');

  // One organisation. Kevin keeps them apart, so this is the check that matters most here.
  await run(rows, { profile: 'Monkey Baa' });
  t = textOf();
  ok(/e38258170b/.test(t) && /85100102c5/.test(t), 'both Monkey Baa hand-overs are there');
  ok(!/NCTI/.test(t) && !/aa11bb22cc/.test(t), 'NCTI never appears in a Monkey Baa answer');

  await run(rows, { profile: 'ncti', waiting_only: true });
  t = textOf();
  ok(/aa11bb22cc/.test(t), 'the organisation is matched whatever the capitals');
  ok(!/Monkey Baa/.test(t) && !/e38258170b/.test(t), 'Monkey Baa never appears in an NCTI answer');

  // An older hand-over, from before the organisation was recorded, must not be swept into one.
  await run([row('0123456789', null, { emails: ['waiting'] })], { profile: 'Monkey Baa' });
  ok(/Nothing has been handed over for Monkey Baa/.test(textOf()), 'a hand-over with no organisation is not claimed by one');
  await run([row('0123456789', null, { emails: ['waiting'] })], {});
  ok(/Reference 0123456789, handed over/.test(textOf()), 'but it still shows with no organisation when none is asked for');

  // ----- Nothing to say, said usefully -----
  await run([], { waiting_only: true, profile: 'NCTI' });
  ok(/Nothing is waiting for him in NCTI/.test(textOf()), 'an empty waiting list names the organisation');
  await run([], {});
  ok(/Nothing has been handed over in the last week/.test(textOf()), 'the plain empty answer is unchanged');
  await run([], { ref: '1234567890' });
  ok(/Nothing is recorded for reference 1234567890/.test(textOf()), 'a missing reference answers as before');

  // ----- The line this record exists behind -----
  // A subject or an address must never be in the answer, because neither is ever in the record. If a future
  // change starts storing them, this fails.
  const sneaky = Object.assign(row('ffeeddccbb', 'Monkey Baa', { emails: ['waiting'] }),
    { subject: 'Board papers for Thursday', to: 'someone@example.com', summary: 'the reply to Jana' });
  await run([sneaky], {});
  t = textOf() + JSON.stringify(answered.structuredContent);
  ok(!/Board papers/.test(t), 'a subject on the row is never passed on');
  ok(!/example\.com/.test(t), 'an address on the row is never passed on');
  ok(!/Jana/.test(t), 'a summary on the row is never passed on');

  // ----- The query asks for no more than those five columns -----
  const q = cut('const got = await (await db(`cos_outcomes', '`)).json()');
  ok(/select=ref,state,profile,created_at,updated_at/.test(q), 'the query selects only the unsealed columns');
  ok(!/select=\*/.test(q), 'it never selects everything');

  // ----- The write side: only a profile his Mac already knows is kept -----
  const write = cut('const onProfile = names.find', 'await db("cos_outcomes"');
  ok(/names\.find\(x => x\.toLowerCase\(\) === String\(a\.for_account \|\| ""\)/.test(write),
    'the organisation is matched against the ones his Mac sent, not taken on trust');
  ok(/\|\| ""/.test(write), 'an unknown organisation falls back to none rather than being invented');
  ok(/profile: onProfile \|\| null/.test(src), 'and none is stored as null, not as an empty name');

  // The content still goes up sealed. This is the whole basis of the answer above.
  ok(/const sealed = await seal\(box\[0\]\.pub, JSON\.stringify\(\{ at: Date\.now\(\), ref, summary:/.test(src),
    'the subject and the people are still sealed to his Mac');

  // ----- House rules -----
  ok(!/\u2014/.test(body), 'no em dashes in the handler');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
