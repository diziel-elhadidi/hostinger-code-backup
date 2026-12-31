// HEALTH-ORPHANS-DETAILS — أمر main ٢٨ ديسمبر: الرد المختصر لـhealth كان بيوري «orphans 5/6» كرقم مجمّع بس،
// والرقم اللي بيفرق في الفلوس (`orphan_offer_clients` — عروض عميلها مش موجود في parties) مكانش بيظهر خالص.
// التست بيثبت: التفاصيل التلاتة بقت في الرد العادي (من غير ?full=1).
const H = require('./_evharness').boot('ujv-health-orphans-details');
let _checks = 0;   // ZERO-CHECKS: assert بيرمي على الفشل بس، مش بيعدّ — فالعدّاد هنا وبيتبلّغ للهارنس
(function () { const A = require('assert'); for (const k of ['ok', 'strictEqual', 'deepStrictEqual', 'notStrictEqual', 'throws', 'match']) { const f = A[k]; if (typeof f !== 'function') continue; A[k] = function () { _checks++; return f.apply(A, arguments); }; } })();
const D = H.D, assert = require('assert');
const path = require('node:path');
const HEALTH = require('../health');
// بيانات: مستخدم بطرف مش موجود · عرض بعميل مش موجود
H.ins('parties', { code: 'CL-OK', name: 'عميل موجود', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
H.ins('users', { username: 'u_orphan_h', name: 'مستخدم يتيم', party: 'CL-GHOST', role: 'staff', active: 1, pass: 'x', is_test: 0 });
H.ins('offers', { code: 'OF-GHOST', client: 'CL-GHOST', client_name: 'مش موجود', status: 'جديد', date: '2026-12-20', from_place: 'ا', to_place: 'ب', price: 1000, tons: 10, is_test: 0 });
D.bump();
let captured = null;
const ctx = {
  D, PUB: path.join(__dirname, '..', 'public'), appDir: path.join(__dirname, '..'),
  req: { method: 'GET' }, url: new URL('http://x/api/health'), staffOf: () => false,
  send: (res, code, body) => { captured = { code, body }; }
};
HEALTH.serve(ctx);
assert.ok(captured, 'الرد اتبعت');
const body = captured.body;
assert.ok(body.orphans, 'الرد فيه تفاصيل orphans (مستوى الرد، مش جوّه checks)');
const o = body.orphans;
assert.strictEqual(typeof o.orphan_party_codes, 'number', 'orphan_party_codes رقم في الرد — الفعلي ' + typeof o.orphan_party_codes);
assert.strictEqual(typeof o.accounts, 'number', 'accounts رقم في الرد — الفعلي ' + typeof o.accounts);
assert.strictEqual(typeof o.orphan_offer_clients, 'number', 'orphan_offer_clients رقم في الرد (كان بيتشال) — الفعلي ' + typeof o.orphan_offer_clients);
assert.ok(o.orphan_party_codes >= 1, 'المستخدم اليتيم محسوب — الفعلي ' + o.orphan_party_codes);
assert.ok(o.orphan_offer_clients >= 1, 'العرض اللي عميله مش موجود محسوب — الفعلي ' + o.orphan_offer_clients);
assert.strictEqual(o.status, 'warn', 'الحالة warn لما فيه أورفانز — الفعلي ' + o.status);
console.log('HEALTH-ORPHANS-DETAILS PASS ' + JSON.stringify({ orphan_party_codes: o.orphan_party_codes, accounts: o.accounts, orphan_offer_clients: o.orphan_offer_clients, status: o.status, http: captured.code }));
H.done(null, { pass: _checks, fail: 0 });
