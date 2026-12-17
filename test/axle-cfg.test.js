'use strict';
// بند 38: جدول الحمولات القانونية — مفيش محور حده صفر، والحفظ بيرفض الصفر والفاضي
require('./_harness').prepare('axlecfg');
const D = require('../db');
const A = require('../axleload');
A.ensure();
const admin = { username: 'qa-axle', role: 'admin', id: 951 };
const sales = { username: 'qa-sales', role: 'sales', id: 952 };
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };
const ctx = (body, u, code) => {
  const c = { p: code ? ['axle-configs', code] : ['axle-configs'], method: code ? 'POST' : 'GET', u, req: { url: 'http://x/api/axle-configs' }, res: {},
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    readBody: async () => body };
  c.send = (res, st, obj) => { c.sent = { st, obj }; };
  return c;
};
async function call(body, u, code) {
  const c = ctx(body, u, code);
  try { await A.route(c); return c.sent || { st: 200, obj: null }; } catch (e) { return { st: e.status || 500, obj: { error: e.message } }; }
}
(async () => {
  const all = A.all();
  ok(all.length >= 13, 'جدول الحمولات فيه ' + all.length + ' تكوين', all.length);
  ok(all.every((r) => Array.isArray(r.axles) && r.axles.length > 0 && r.axles.every((x) => Number(x) > 0)), 'كل تكوين كل محاوره أرقام أكبر من صفر', all.filter((r) => (r.axles || []).some((x) => !(Number(x) > 0))).map((r) => r.code));
  ok(all.every((r) => Number(r.printed_tons) > 0), 'كل تكوين حده المطبوع أكبر من صفر', all.filter((r) => !(Number(r.printed_tons) > 0)).map((r) => r.code));

  let r = await call({ axles: [7, 13, 13, 0], printed_tons: 46 }, admin, 'A04');
  ok(r.st === 400 && /صفر/.test(r.obj.error), 'محور صفر → الحفظ مرفوض برسالة واضحة', r);
  r = await call({ axles: [7, 13, 13, ''], printed_tons: 46 }, admin, 'A04');
  ok(r.st === 400, 'محور فاضي → الحفظ مرفوض', r);
  r = await call({ axles: [7, 13, 13, 13], printed_tons: 0 }, admin, 'A04');
  ok(r.st === 400 && /الحد المطبوع/.test(r.obj.error), 'حد مطبوع صفر → الحفظ مرفوض', r);
  r = await call({ axles: [7, 13, 13, 13], printed_tons: 46 }, sales, 'A04');
  ok(r.st === 403, 'غير الإدارة ما يقدرش يعدّل الجدول', r);

  const before = D.db.prepare('SELECT axles_json, printed_tons FROM axle_configs WHERE code=?').get('A04');
  r = await call({ axles: [7, 13, 13, 13], printed_tons: 46 }, admin, 'A04');
  const after = D.db.prepare('SELECT axles_json, printed_tons, axle_sum FROM axle_configs WHERE code=?').get('A04');
  ok(r.st === 200 && JSON.parse(after.axles_json).join(',') === '7,13,13,13' && +after.printed_tons === 46 && +after.axle_sum === 46, 'حفظ سليم بقيم حقيقية نافذ', { r, before, after });
  // الجدول كله لسه سليم بعد الحفظ
  ok(A.all().every((x) => (x.axles || []).every((v) => Number(v) > 0)), 'مفيش صفر تسلل للجدول بعد الحفظ', null);
  console.log(fails ? 'FAILED ' + fails : 'OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ ' + (e && e.stack || e)); process.exit(1); });
