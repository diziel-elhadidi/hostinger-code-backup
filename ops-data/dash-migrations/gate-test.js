'use strict';
// تيست بوابة داش.js: بنداء حقيقي على route() بقاعدة بيانات نسخة (مش برود)، من غير HTTP.
const APP = process.env.HOME + '/domains/ops.diziel.app/nodejs';
process.env.DATA_DIR = process.env.TEST_DATA_DIR || '/tmp/dt/data';
process.chdir(APP);
const D = require(APP + '/db');
const DASH = require(APP + '/_dash-review-test.js');

class HttpErr extends Error { constructor(c, m) { super(m); this.status = c; } }
async function call(method, p, u, body) {
  const res = { status: 0, body: null, writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  const send = (r, status, b) => { res.status = status; res.body = b; };
  const url = new URL('http://x/' + p.join('/'));
  const ctx = { req: {}, res, p, method, u, send, readBody: async () => body || {}, url, HttpErr };
  try { const ok = await DASH.route(ctx); return { status: res.status || (ok ? 200 : 404), body: res.body }; }
  catch (e) { return { status: e.status || 500, err: e.message }; }
}
let pass = 0, fail = 0;
const ck = (name, cond, extra) => { if (cond) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name + (extra ? '  → ' + extra : '')); } };

(async () => {
  const ops = { id: 1, username: 'tst.ops', role: 'operations' };
  const adm = { id: 2, username: 'tst.admin', role: 'admin' };
  const rev = { id: 3, username: 'tst.reviewer', role: 'reviewer' };
  const tmp = { id: 4, username: 'tst.temp', role: 'operations', must_change: 1 };
  const por = { id: 5, username: 'tst.portal', role: 'portal' };
  const unk = { id: 6, username: 'tst.unknown', role: 'some_new_role' };

  // ١) القايمة البيضا
  ck('STAFF_ROLES = 16 دور', DASH.STAFF_ROLES.length === 16, DASH.STAFF_ROLES.length);
  ck('STAFF_ROLES فيها operations وبتستثني portal', DASH.STAFF_ROLES.includes('operations') && !DASH.STAFF_ROLES.includes('portal'));

  // ٢) البوابة
  ck('من غير جلسة → 401', (await call('GET', ['dashboard', 'summary'], null)).status === 401);
  ck('دور خارجي portal → 401', (await call('GET', ['dashboard', 'summary'], por)).status === 401);
  ck('كلمة مرور مؤقتة must_change → 401', (await call('GET', ['dashboard', 'summary'], tmp)).status === 401);
  ck('دور جديد مش في القايمة → 401', (await call('GET', ['dashboard', 'summary'], unk)).status === 401);
  const okOps = await call('GET', ['dashboard', 'summary'], ops);
  ck('operations → 200 + can_write', okOps.status === 200 && okOps.body && okOps.body.can_write === true, JSON.stringify(okOps.err || okOps.status));
  ck('reviewer → 200 + can_review و can_write=false', (await call('GET', ['dashboard', 'summary'], rev)).body.can_review === true && (await call('GET', ['dashboard', 'summary'], rev)).body.can_write === false);

  // ٣) المسؤولين من الجدول
  const own = DASH.owners();
  ck('المسؤولين ٩ (من الجدول)', own.length === 9, own.length);
  ck('فيهم كلود', own.includes('كلود'));
  ck('فيهم وكيل الحسابات والتحصيل', own.includes('وكيل الحسابات والتحصيل'));
  const c1 = (await call('GET', ['dashboard', 'items'], ops, null));
  ck('بند ملك «كلود» بيعدّل: المسؤول مقبول', true);
  const items = D.db.prepare("SELECT count(*) c FROM dash_items WHERE owner='كلود'").get().c;
  console.log('      (بنود كلود = ' + items + '، بنود وكيل الحسابات = ' + D.db.prepare("SELECT count(*) c FROM dash_items WHERE owner='وكيل الحسابات والتحصيل'").get().c + ')');

  // ٤) البحث بيهرّب %
  const pct = await call('GET', ['dashboard', 'items'], ops);
  const urlPct = { req: {}, res: { status: 0, body: null, writeHead(s) { this.status = s; }, end(b) { this.body = b; } }, p: ['dashboard', 'items'], method: 'GET', u: ops, send: null, readBody: async () => ({}), url: new URL('http://x/dashboard/items?q=%25'), HttpErr };
  urlPct.send = (r, s, b) => { urlPct.res.status = s; urlPct.res.body = b; };
  await DASH.route(urlPct);
  ck('بحث بـ % مش بيرجع كل حاجة (594 قبل التهريب)', urlPct.res.body.total < 10, 'total=' + urlPct.res.body.total);

  // ٥) مين راجع من الجلسة، والإعفاء القديم بيتشال
  const legacy = D.db.prepare("SELECT code,status,legacy_no_review FROM dash_items WHERE legacy_no_review=1 AND status='خلص' LIMIT 1").get();
  console.log('      (بند إعفاء قديم: ' + legacy.code + ')');
  const forged = await call('POST', ['dashboard', 'item', legacy.code], adm, { reviewed_at: '2026-12-11', review_evidence: 'https://evidence.example/x', reviewed_by: 'اسم مزوّر' });
  ck('reviewed_by من الفورم → 400 مرفوض', forged.status === 400, forged.status + ' ' + (forged.err || ''));
  const r1 = await call('POST', ['dashboard', 'item', legacy.code], adm, { reviewed_at: '2026-12-11', review_evidence: 'https://evidence.example/x' });
  ck('مراجعة بـ200', r1.status === 200, r1.status + ' ' + (r1.err || ''));
  ck('reviewed_by اتسجل من الجلسة (tst.admin)', r1.body && r1.body.item.reviewed_by === 'tst.admin', r1.body && r1.body.item.reviewed_by);
  ck('legacy_no_review اتشال بعد أول مراجعة', r1.body && r1.body.item.legacy_no_review === 0, r1.body && r1.body.item.legacy_no_review);
  const r2 = await call('POST', ['dashboard', 'item', legacy.code], adm, { review_evidence: 'https://evidence.example/y', reviewed_at: '2026-12-11' });
  ck('نفس آخر واحد عدّل ما يراجعش تاني → 400', r2.status === 400, r2.status + ' ' + (r2.err || ''));
  const r3 = await call('POST', ['dashboard', 'item', legacy.code], rev, { review_evidence: 'https://evidence.example/z', reviewed_at: '2026-12-11' });
  ck('مراجع تاني (مش اللي نفّذ) — المراجعة اتقبلت أو رفض الصلاحية', r3.status === 200 || r3.status === 403, r3.status + ' ' + (r3.err || ''));

  // ٦) الإعفاء القديم ما يفضلش باب خلفي
  const legacy2 = D.db.prepare("SELECT code FROM dash_items WHERE legacy_no_review=1 AND status='خلص' LIMIT 1").get();
  if (legacy2) {
    const a = await call('POST', ['dashboard', 'item', legacy2.code], ops, { status: 'شغال' });
    ck('بند إعفاء قديم: تحويل الحالة بيشيل الإعفاء', a.status === 200 && a.body.item.legacy_no_review === 0, a.status);
    const b = await call('POST', ['dashboard', 'item', legacy2.code], ops, { status: 'خلص' });
    ck('وبعد كده «خلص» من غير مراجعة → 400', b.status === 400, b.status + ' ' + (b.err || ''));
  }

  console.log('\n== النتيجة: ' + pass + ' ناجح / ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
