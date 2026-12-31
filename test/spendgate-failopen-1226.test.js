'use strict';
// SPENDGATE-FAILOPEN (٢٦ ديسمبر ٢٠٢٦): حارس صرف صاحب العربية في spendgate.js كان بيفشل مفتوح:
//   (١) موديول ownerlock ناقص ⇒ { skipped: true } ⇒ الصرف بيعدّي.
//   (٢) guardPayout رجّع falsy ⇒ `|| { ok: true }` ⇒ الصرف بيعدّي.
// الاتنين بقوا رفض ٤٠٩ (OWNERLOCK_UNREADABLE / OWNERLOCK_NOT_OK) — مش ٤٠٠، ومش skip.
// الحكم: التيست ده بيفشل على faf21856 (skip + ok:true) وبيعدّي على الفرع.
//   node test/spendgate-failopen-1226.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('spendfailopen-');
const Module = require('module');
require('../db');
const SG = require('../spendgate');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + JSON.stringify(e) : '')); } };
// bad اللي المسارات بتمرّره بيعمل ٤٠٠ (server.js) — الموديول لازم يفرض ٤٠٩ بنفسه
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const args = () => ({ entity: 'operations', code: 'OP-1', amount: 5000, cur: 'EGP', requester: { username: 'r1' }, party: 'P-1', operation: 'OP-1', user: { username: 'u1' }, bad: bad, payout: true, alreadyPaid: 0 });

// (١) ownerlock مش موجود ⇒ رفض ٤٠٩، مش skip
const origLoad = Module._load;
let r1 = null, e1 = null;
try {
  Module._load = function (req) { if (String(req).indexOf('ownerlock') >= 0) throw new Error('simulated: ownerlock missing'); return origLoad.apply(this, arguments); };
  r1 = SG.check(args());
} catch (e) { e1 = e; } finally { Module._load = origLoad; }
ok('ownerlock ناقص ⇒ ٤٠٩ (مش skipped)', !!(e1 && e1.status === 409) && !(r1 && r1.skipped === true), { status: e1 && e1.status, code: e1 && e1.code, res: r1 });

// (٢) guardPayout رجّع falsy ⇒ رفض ٤٠٩، مش ok:true
const OL = require('../ownerlock');
const realGuard = OL.guardPayout;
let r2 = null, e2 = null;
try { OL.guardPayout = () => null; r2 = SG.check(args()); } catch (e) { e2 = e; } finally { OL.guardPayout = realGuard; }
ok('guardPayout رجّع falsy ⇒ ٤٠٩', !!(e2 && e2.status === 409), { status: e2 && e2.status, code: e2 && e2.code, res: r2 });

// (٣) الحارس رجّع ok:true ⇒ الصرف بيعدّي (السلوك السليم ما اتغيّرش)
let r3 = null, e3 = null;
try { OL.guardPayout = () => ({ ok: true }); r3 = SG.check(args()); } catch (e) { e3 = e; } finally { OL.guardPayout = realGuard; }
ok('الحارس تمام ⇒ مفيش رفض', e3 === null, e3 && e3.message);

console.log(pass + ' نجح / ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
