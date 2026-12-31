'use strict';
// ============================================================================
// P40 · VENDOR-DOC-EXPIRY-AUTO-SUSPEND — API + PERM + NOTIF + الجوب + TEST
// التيست بينادي الكود الحقيقي (vendordocs.js + vendorsuspend.js) — مفيش نسخة من المنطق هنا.
//   node test/VENDOR-DOC-EXPIRY-AUTO-SUSPEND.test.js
// ============================================================================
const path = require('node:path');
const drill = require('./_drill');
const DIR = drill.mk('vdocs');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

const D = require('../db');
const VD = require('../vendordocs');
const VS = require('../vendorsuspend');

const day = (n) => { const t = new Date(Date.parse(String(D.now()).slice(0, 10) + 'T00:00:00Z') + n * 86400000); return t.toISOString().slice(0, 10); };
for (const c of ['SP-D1', 'SP-D2', 'SP-D3', 'SP-D4']) D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,?)").run(c, 'مزود ' + c, 'مورد');
for (const [u, c] of [['spd1', 'SP-D1'], ['spd2', 'SP-D2'], ['spd3', 'SP-D3']]) D.db.prepare("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)").run(u, 'portal', c, 1, 'مزود ' + c);

const staff = { id: 1, role: 'data', username: 'qa.data' };
const admin = { id: 2, role: 'admin', username: 'qa.admin' };
const sp1 = { id: 5, role: 'portal', party: 'SP-D1', username: 'spd1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: staff, res: {}, body: null, url: new URL('http://x/api/vendor-admin/docs') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await VD.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}
const notifCount = (u) => D.db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id=(SELECT id FROM users WHERE username=?)').get(u).c;

(async () => {
  // PERM
  await expectThrow('المزود مايعدّلش تاريخ مستنده بنفسه ⇒ 403', () => call({ p: ['vendor-admin', 'docs', 'expiry'], method: 'POST', u: sp1, body: { party: 'SP-D1', doc: 'السجل التجاري', expires_at: day(60) } }), 403);
  await expectThrow('تاريخ غلط ⇒ 400', () => call({ p: ['vendor-admin', 'docs', 'expiry'], method: 'POST', body: { party: 'SP-D1', doc: 'السجل التجاري', expires_at: '31-12-2026' } }), 400);
  await expectThrow('مزود مش موجود ⇒ 404', () => call({ p: ['vendor-admin', 'docs', 'expiry'], method: 'POST', body: { party: 'SP-NOPE', doc: 'السجل التجاري', expires_at: day(10) } }), 404);

  // API: تسجيل تواريخ
  let r = await call({ p: ['vendor-admin', 'docs', 'expiry'], method: 'POST', body: { party: 'SP-D1', doc: 'السجل التجاري', expires_at: day(-1) } });
  ok('تسجيل تاريخ منتهي ⇒ 200 وحالته «منتهي»', r.c.sent.code === 200 && r.c.sent.payload.status === VD.EXPIRED, JSON.stringify(r.c.sent.payload));
  await call({ p: ['vendor-admin', 'docs', 'expiry'], method: 'POST', body: { party: 'SP-D2', doc: 'السجل التجاري', expires_at: day(5) } });
  await call({ p: ['vendor-admin', 'docs', 'expiry'], method: 'POST', body: { party: 'SP-D3', doc: 'السجل التجاري', expires_at: day(20) } });
  await call({ p: ['vendor-admin', 'docs', 'expiry'], method: 'POST', body: { party: 'SP-D4', doc: 'السجل التجاري', expires_at: day(60) } });

  const l2 = VD.list('SP-D2')[0];
  ok('حالة «قرب يخلص» لباقي ٥ أيام', l2.status === VD.SOON && l2.days_left === 5, JSON.stringify(l2));
  ok('حالة «ساري» لباقي ٦٠ يوم', VD.list('SP-D4')[0].status === VD.OK, JSON.stringify(VD.list('SP-D4')[0]));

  // الجوب
  const n2before = notifCount('spd2'), n3before = notifCount('spd3');
  const s1 = VD.sweep();
  ok('الجوب وقّف المزود اللي مستنده منتهي', VS.isSuspended('SP-D1') === true && s1.suspended === 1, JSON.stringify(s1));
  ok('سبب الإيقاف بيسمّي المستند وتاريخه', /السجل التجاري/.test(String((VS.activeOf('SP-D1') || {}).reason || '')), (VS.activeOf('SP-D1') || {}).reason);
  ok('إشعار الإيقاف وصل للمزود', /مستند/.test(String((D.db.prepare('SELECT title FROM notifications WHERE user_id=(SELECT id FROM users WHERE username=?) ORDER BY id DESC LIMIT 1').get('spd1') || {}).title || '')));
  ok('تنبيه ٧ أيام اتبعت لصاحب الـ٥ أيام', s1.warned7 === 1 && notifCount('spd2') === n2before + 1, JSON.stringify(s1));
  ok('تنبيه ٣٠ يوم اتبعت لصاحب الـ٢٠ يوم', s1.warned30 === 1 && notifCount('spd3') === n3before + 1, JSON.stringify(s1));
  ok('مزود سليم (٦٠ يوم) مااتوقفش', VS.isSuspended('SP-D4') === false);

  // idempotent
  const n2mid = notifCount('spd2'), n3mid = notifCount('spd3');
  const s2 = VD.sweep();
  ok('تشغيل تاني: مفيش إيقاف مكرر', s2.suspended === 0 && s2.already === 1, JSON.stringify(s2));
  ok('تشغيل تاني: مفيش تنبيه مكرر', notifCount('spd2') === n2mid && notifCount('spd3') === n3mid);

  // قراءة الشاشة/الـAPI
  r = await call({ p: ['vendor-admin', 'docs'], method: 'GET', url: new URL('http://x/api/vendor-admin/docs?party=SP-D1') });
  ok('الموظف بيقرا مستندات أي مزود', r.c.sent.code === 200 && r.c.sent.payload.docs.length === 1 && r.c.sent.payload.docs[0].status === VD.EXPIRED);
  r = await call({ p: ['vendor-admin', 'docs'], method: 'GET', u: sp1, url: new URL('http://x/api/vendor-admin/docs?party=SP-D1') });
  ok('المزود بيقرا مستنداته', r.c.sent.code === 200);
  await expectThrow('المزود مايقراش مستندات مزود تاني ⇒ 403', () => call({ p: ['vendor-admin', 'docs'], method: 'GET', u: sp1, url: new URL('http://x/api/vendor-admin/docs?party=SP-D2') }), 403);
  await expectThrow('جوب يدوي من المزود ⇒ 403', () => call({ p: ['vendor-admin', 'docs', 'sweep'], method: 'POST', u: sp1 }), 403);

  // تسجيل تاريخ جديد بيفتح نافذة تنبيه جديدة (مش بيفضل صامت)
  await call({ p: ['vendor-admin', 'docs', 'expiry'], method: 'POST', body: { party: 'SP-D1', doc: 'السجل التجاري', expires_at: day(5) } });
  const s3 = VD.sweep();
  ok('بعد تجديد المستند: الجوب بيعيد التنبيه من جديد', s3.warned7 >= 1, JSON.stringify(s3));

  console.log('RESULT VENDOR-DOC-EXPIRY pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
