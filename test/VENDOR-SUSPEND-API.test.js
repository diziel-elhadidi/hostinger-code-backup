'use strict';
// ============================================================================
// P40 · VENDOR-SUSPEND-API + VENDOR-SUSPEND-PERM + VENDOR-SUSPEND-TEST
// التيست بينادي الكود الحقيقي (vendorsuspend.js) — مفيش نسخة من المنطق هنا.
//   node test/VENDOR-SUSPEND-API.test.js
// ============================================================================
const path = require('node:path');
const drill = require('./_drill');
const DIR = drill.mk('vsuspend');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

const D = require('../db');
const VS = require('../vendorsuspend');

// مزود حقيقي في جدول parties (الكود اللي المسارات بتشتغل عليه)
D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,?)").run('SP-T1', 'مزود اختبار', 'مورد');
D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,?)").run('SP-T2', 'مزود تاني', 'مورد');

const ADMIN = { role: 'admin', username: 'qa.admin' };
const SUPPLIER = { role: 'supplier', username: 'qa.sp', party: 'SP-T1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: ADMIN, url: new URL('http://x/api/vendor-admin/suspensions'), res: {}, body: null }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await VS.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  // ١) القايمة فاضية في الأول
  let r = await call({ p: ['vendor-admin', 'suspensions'], method: 'GET' });
  ok('GET القايمة بيرد بـ200 وقايمة فاضية', r.handled && r.c.sent.code === 200 && r.c.sent.payload.rows.length === 0, JSON.stringify(r.c.sent));

  // ٢) VENDOR-SUSPEND-API — إيقاف بسبب
  r = await call({ p: ['vendor-admin', 'suspensions'], method: 'POST', body: { party: 'SP-T1', reason: 'سجل تجاري منتهي' } });
  ok('POST إيقاف بيرد 200 والحالة «موقوف»', r.c.sent && r.c.sent.code === 200 && r.c.sent.payload.status === VS.ACTIVE, JSON.stringify(r.c.sent && r.c.sent.payload));
  ok('سجل الإيقاف فيه السبب ومين عمله', r.c.sent.payload.reason === 'سجل تجاري منتهي' && r.c.sent.payload.by_user === 'qa.admin');

  // ٣) البوابة بتقرا الحالة من الكود الحقيقي
  ok('isSuspended(SP-T1) = true بعد الإيقاف', VS.isSuspended('SP-T1') === true);
  ok('isSuspended(SP-T2) = false — مزود تاني مش متأثر', VS.isSuspended('SP-T2') === false);
  r = await call({ p: ['vendor-admin', 'suspensions', 'check'], method: 'GET', url: new URL('http://x/api/vendor-admin/suspensions/check?party=SP-T1') });
  ok('GET check بيرجّع suspended:true', r.c.sent.code === 200 && r.c.sent.payload.suspended === true, JSON.stringify(r.c.sent.payload));

  // ٤) VENDOR-SUSPEND-PERM — المزود مايوقفش نفسه ولا غيره
  await expectThrow('مزود بيحاول يوقف مزود ⇒ 403', () => call({ p: ['vendor-admin', 'suspensions'], method: 'POST', u: SUPPLIER, body: { party: 'SP-T2', reason: 'محاولة مزود' } }), 403);
  await expectThrow('مزود بيحاول يرفع الإيقاف ⇒ 403', () => call({ p: ['vendor-admin', 'suspensions', 'lift'], method: 'POST', u: SUPPLIER, body: { party: 'SP-T1' } }), 403);
  await expectThrow('مزود بيقرا قايمة الإيقافات ⇒ 403', () => call({ p: ['vendor-admin', 'suspensions'], method: 'GET', u: SUPPLIER }), 403);
  ok('محاولة المزود ما غيّرتش الحالة', VS.isSuspended('SP-T1') === true && VS.isSuspended('SP-T2') === false);

  // ٥) تحقق المدخلات
  await expectThrow('سبب أقل من ٥ حروف ⇒ 400', () => call({ p: ['vendor-admin', 'suspensions'], method: 'POST', body: { party: 'SP-T2', reason: 'خ' } }), 400);
  await expectThrow('مزود مش موجود ⇒ 404', () => call({ p: ['vendor-admin', 'suspensions'], method: 'POST', body: { party: 'SP-NOPE', reason: 'سبب كافي' } }), 404);
  await expectThrow('إيقاف مرتين لنفس المزود ⇒ 400', () => call({ p: ['vendor-admin', 'suspensions'], method: 'POST', body: { party: 'SP-T1', reason: 'سبب كافي' } }), 400);

  // ٦) رفع الإيقاف
  r = await call({ p: ['vendor-admin', 'suspensions', 'lift'], method: 'POST', body: { party: 'SP-T1', reason: 'المستندات اتجددت' } });
  ok('POST رفع الإيقاف بيرد 200', r.c.sent.code === 200);
  ok('isSuspended(SP-T1) = false بعد الرفع', VS.isSuspended('SP-T1') === false);
  const hist = VS.list(false).filter((x) => x.party === 'SP-T1');
  ok('سجل واحد للمزود اتقفل بالرفع مش اتشال', hist.length === 1, 'count=' + hist.length);
  ok('السجل اتحوّل «مرفوع» ومين رفعه وامتى متسجلين', hist[0].status === VS.LIFTED && hist[0].lifted_by === 'qa.admin' && !!hist[0].lifted_at, JSON.stringify(hist[0]));
  ok('سبب الرفع متسجل', hist[0].lift_reason === 'المستندات اتجددت');
  ok('activeOf بترجّع null بعد الرفع', VS.activeOf('SP-T1') === null);
  await expectThrow('رفع إيقاف لمزود مش موقوف ⇒ 404', () => call({ p: ['vendor-admin', 'suspensions', 'lift'], method: 'POST', body: { party: 'SP-T2' } }), 404);

  // ٧) مسار تاني مش بتاعنا مايتخطفش
  const other = await call({ p: ['workshop-quotes'], method: 'GET' });
  ok('route() بترجّع false لمسار مش بتاعها', other.handled === false);

  console.log('RESULT VENDOR-SUSPEND pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
