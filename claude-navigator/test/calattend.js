// Adding people to a meeting that already exists has to actually add them.
//
// A designed invitation is made in two steps on purpose: the meeting goes up without the people, the picture is put
// on it, and only then are the people added, so each of them gets one invitation and it is the finished one. On an
// edit the second step was missing: first.attendees was deleted, so Graph kept the old list, and last.attendees was
// only ever set for a brand new meeting. Anybody typed into Invite was dropped without a word, the button still said
// Send and the toast still said "Meeting changed".
//
// The save handler cannot be lifted out of index.html: it lives inside calGEdit and leans on the dialog, calG and
// mailApi. So this reads the real source and asserts the shape that makes the two steps work, which is enough to
// stop the same line going missing again. The counting behind the toast IS lifted and run.
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const has = (what, ok) => { if (ok) { pass++; console.log('PASS ', what); } else { fail++; console.log('FAIL ', what); } };

// --- the two steps ---------------------------------------------------------------------------------------------
const cut = (from, to) => {
  const a = src.indexOf(from);
  if (a < 0) throw new Error(`could not find: ${from}`);
  const b = src.indexOf(to, a);
  if (b < 0) throw new Error(`could not find: ${to}`);
  return src.slice(a, b);
};
const designed = cut('      const designed = !!kit && f(\'designed\').checked', '      else if (inst) r = await mailApi(accId');

has('the first request still goes up without the people', /attendees: \[\]/.test(designed));
has('an edit still keeps the old list on that first request', /if \(inst\) \{ delete first\.attendees;/.test(designed));
has('the people go on in a request of their own, afterwards', /const last = \{ attendees: body\.attendees \};/.test(designed));
has('that request is no longer only for a new meeting', !/if \(!inst\) last\.attendees/.test(designed));
has('the last request is still sent', /if \(Object\.keys\(last\)\.length\) \{ const r2 = await mailApi\(A, \{ method: 'PATCH'/.test(designed));
// Graph tells only the attendees that changed when a request carries attendees alone, which is why the body is put
// on separately and only for a new meeting. If that ever changes, everybody already on the meeting is re-invited.
has('on an edit nothing else rides along with the people', /if \(online && !inst\) \{/.test(designed));
has('the plain path still sends the people with everything else', /else if \(inst\) r = await mailApi\(accId, \{ method: 'PATCH', path: `\/me\/events\/\$\{ev\.id\}`, body \}\)/.test(src));

// --- what the toast says ---------------------------------------------------------------------------------------
const countSrc = cut('      const had = new Set(', '      chime(\'made\')');
const count = new Function('ev', 'people', `${countSrc}\n return { had: [...had], added };`);

const at = (...xs) => ({ attendees: xs.map(a => ({ emailAddress: { address: a } })) });
const to = (...xs) => xs.map(a => ({ emailAddress: { address: a } }));

has('nobody added, nobody counted', count(at('a@x.com'), to('a@x.com')).added === 0);
has('one new person counts once', count(at('a@x.com'), to('a@x.com', 'b@x.com')).added === 1);
has('two new people count twice', count(at(), to('a@x.com', 'b@x.com')).added === 2);
has('a different capitalisation is the same person', count(at('A@X.com'), to('a@x.com')).added === 0);
has('a bad address is never counted as told', count(at(), [{ bad: 'not an address', emailAddress: {} }]).added === 0);
has('a new meeting has nobody on it already', count(null, to('a@x.com')).added === 1);
has('an attendee with no address does not break it', count({ attendees: [{}] }, to('a@x.com')).added === 1);
has('taking somebody off adds nobody', count(at('a@x.com', 'b@x.com'), to('a@x.com')).added === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
