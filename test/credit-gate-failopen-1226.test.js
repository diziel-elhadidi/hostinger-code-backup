'use strict';
// CREDIT-GATE-FAILOPEN (٢٦ ديسمبر ٢٠٢٦): المسار العام في server.js (creditGate) كان بيعدّي الطلب
// في السكوت لو حساب الحد الائتماني وقع: `catch (e) { ev = null; }` وبعدها `if (!ev) return;`.
// يعني بوابة فلوس تفشل مفتوحة. المطلوب: ٤٠٩ CREDIT_GATE_UNREADABLE، ووضع off بس هو اللي بيعدّي.
//   node test/credit-gate-failopen-1226.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('creditfailopen-');
const D = require('../db');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + JSON.stringify(e) : '')); } };

const S = require('../server');
const CG = require('../credit-gate');
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const u = { username: 'cg_t', role: 'operations' };
const out = { client: 'C-1', pay_terms: 'credit' };

const realEval = CG.evaluate;
const realMode = CG.mode;

// ١) الحساب وقع ⇒ ٤٠٩ (مش عدّي بالسكوت)
let threw = null;
try { S.creditGate(u, out, {}, bad); } catch (e) { threw = e; }
ok('الحساب وقع ⇒ ٤٠٩ CREDIT_GATE_UNREADABLE', !!threw && Number(threw.status) === 409 && threw.code === 'CREDIT_GATE_UNREADABLE', threw && { status: threw.status, code: threw.code, msg: threw.message });
ok('الرسالة بتقول إن الطلب متوقف', !!threw && /متوقف/.test(String(threw.message || '')), threw && threw.message);

// ٢) وضع off ⇒ بيعدّي (الاستثناء الوحيد)
CG.mode = () => 'off';
let threw2 = null;
try { S.creditGate(u, out, {}, bad); } catch (e) { threw2 = e; }
ok('وضع off ⇒ بيعدّي', threw2 === null, threw2 && threw2.message);

// ٣) الحساب شغال وداخل الحد ⇒ بيعدّي
CG.mode = () => 'block';
CG.evaluate = () => ({ ok: true, over: false, limit: 100000, after: 5000, open: 0, info: true });
let threw3 = null;
try { S.creditGate(u, out, {}, bad); } catch (e) { threw3 = e; }
ok('داخل الحد ⇒ بيعدّي', threw3 === null, threw3 && threw3.message);

// ٤) فوق الحد ⇒ ٤٠٩ (السلوك القديم ما اتغيّرش)
CG.evaluate = () => ({ ok: false, over: true, limit: 0, after: 5000, open: 0, msg: 'فوق الحد' });
let threw4 = null;
try { S.creditGate(u, out, {}, bad); } catch (e) { threw4 = e; }
ok('فوق الحد ⇒ ٤٠٩', !!threw4 && Number(threw4.status) === 409, threw4 && { status: threw4.status, code: threw4.code });

CG.evaluate = realEval; CG.mode = realMode;
console.log(pass + ' نجح / ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
