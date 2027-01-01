'use strict';
/* اختبار المناقصات (WP-55) — بيشتغل من غير سيرفر: قاعدة SQLite حقيقية في مجلد مؤقت، وحارس البيئة بيتحقن بديل
   عشان الملف يشتغل من أي مكان. node test/tenders.test.cjs
   الهدف: كيان مناقصة مستقل، بنود تسعير ومجاميعها، مراجعة، تقديم، نتيجة (فوز/خسارة بسبب)، تحويل لعقد وطلبات،
   تنبيه مواعيد من غير تكرار، وحدود الصلاحيات. */
const fs = require('node:fs'); const path = require('node:path');
process.env.DATA_DIR = process.env.DATA_DIR || ('/dev/shm/tenders-test-' + process.pid);
try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch (e) { }
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
const egPath = require.resolve('../envguard');
// ١ يناير ٢٠٢٧: الـmock كان ناقص دوال الحارس (drillActive · isDrillDir · envOfPath · envOfCode · stampOf
//   · testAllowOn · assertNotProdWrite) — وdb.js بيسأل عليها قبل ما يكتب. النتيجة كانت إن `parties`
//   بتترجع كود من غير ما الصف يتكتب، فالتحويل بيقع بـ«العميل المسجّل مش موجود في الأطراف».
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, children: [], paths: [], exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => ({ ok: true }), assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', copyCheck: () => true, check: () => ({ ok: true }) } };
const D = require('../db');
const M = require('../meta');
const T = require('../tenders');

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('ok   - ' + msg); } else { fail++; console.log('FAIL - ' + msg); } }
function eq(a, b, msg) { ok(String(a) === String(b), msg + ' (' + a + ' = ' + b + ')'); }

function ctx(u, method, p, body) {
  const o = { req: {}, res: {}, url: new URL('http://x/api/' + p.join('/')), p, method, u, out: null };
  o.send = (res, code, data) => { o.out = { code, data }; return true; };
  o.readBody = async () => body || {};
  o.bad = (m) => { const e = new Error(m); e.status = 400; return e; };
  o.forbid = (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; };
  o.nf = (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; };
  return o;
}
const ADMIN = { id: 1, username: 'admin', name: 'مدير', role: 'admin' };
const SALES = { id: 2, username: 'sales1', name: 'سيلز', role: 'sales' };
const REV = { id: 3, username: 'rev1', name: 'مراجع', role: 'reviewer' };

(async () => {
  // 1) الكيان موجود ومستقل
  ok(!!M.entities.tenders, 'كيان tenders موجود في meta.js');
  eq(M.entities.tenders.prefix, 'TN', 'بادئة الترقيم TN');
  ok(!M.entities.tenders.fields.some((f) => f.k === 'lead'), 'مفيش ربط إجباري بالـlead (كيان مستقل)');
  ok(M.ATTACH_ENTITIES.includes('tenders'), 'المناقصة بتقبل مستندات');

  // 2) إنشاء مناقصة + بنود
  const code = D.insert('tenders', { title: 'نقل أسمنت — ٣ مسارات', issuer: 'كليوباترا', deadline: '2026-12-30', status: 'جديدة', estimated_value: 500000 }, 'admin');
  ok(/^TN-\d+$/.test(code), 'كود المناقصة اتولد: ' + code);
  let c = ctx(ADMIN, 'POST', ['tenders', code, 'items'], { from_place: 'العاشر', to_place: 'الإسكندرية', tons: 30, trips: 10, unit_price: 9000, cost_price: 7500 });
  await T.route(c);
  eq(c.out && c.out.data.totals.price_total, 90000, 'إجمالي البند الأول = 9000×10');
  c = ctx(ADMIN, 'POST', ['tenders', code, 'items'], { from_place: 'العاشر', to_place: 'السويس', tons: 30, trips: 5, unit_price: 7000, cost_price: 6000 });
  await T.route(c);
  eq(c.out.data.totals.price_total, 125000, 'مجاميع البنود = 90000 + 35000');
  eq(c.out.data.totals.cost_total, 105000, 'تكلفة البنود = 75000 + 30000');
  eq(c.out.data.totals.margin_value, 20000, 'الهامش = 20000');
  eq(D.getRow('tenders', code).status, 'قيد التسعير', 'الحالة اتغيرت لقيد التسعير أول بند');

  // 3) المراجعة
  c = ctx(ADMIN, 'POST', ['tenders', code, 'review'], { action: 'request', note: 'راجعوا الهامش' }); await T.route(c);
  eq(D.getRow('tenders', code).status, 'قيد المراجعة', 'طلب المراجعة');
  c = ctx(ADMIN, 'POST', ['tenders', code, 'review'], { action: 'approve', note: 'مقبول' }); await T.route(c);
  eq(D.getRow('tenders', code).status, 'جاهزة للتقديم', 'اعتماد التسعير = جاهزة للتقديم');

  // 4) التقديم
  c = ctx(ADMIN, 'POST', ['tenders', code, 'submit'], { by: 'محمد', at: '2026-12-28', ref: 'RC-1', method: 'يدوي (مظروف)' }); await T.route(c);
  eq(D.getRow('tenders', code).status, 'تم التقديم', 'تسجيل التقديم');
  eq(D.getRow('tenders', code).submitted_by, 'محمد', 'اسم اللي قدّم متسجل');

  // 5) الخسارة بسبب
  let bad = null; try { await T.route(ctx(ADMIN, 'POST', ['tenders', code, 'result'], { result: 'lose' })); } catch (e) { bad = e; }
  ok(bad && /سبب الخسارة/.test(bad.message), 'خسارة من غير سبب = مرفوضة');
  c = ctx(ADMIN, 'POST', ['tenders', code, 'result'], { result: 'lose', lose_reason: 'السعر أعلى', lost_to: 'النقل السريع' }); await T.route(c);
  eq(D.getRow('tenders', code).status, 'خاسرة', 'خسارة بسبب مسجل');
  eq(D.getRow('tenders', code).lose_reason, 'السعر أعلى', 'السبب محفوظ');
  // 6) الفوز والتحويل لعقد وطلبات (UJ-TN-7/8)
  const client = D.insert('parties', { name: 'كليوباترا جروب', type: 'عميل مباشر', phone: '01000000011' }, 'admin');
  const code2 = D.insert('tenders', { title: 'مناقصة فايزة', issuer: 'كليوباترا جروب', issuer_party: client, deadline: '2026-12-30', status: 'جديدة' }, 'admin');
  c = ctx(ADMIN, 'POST', ['tenders', code2, 'items'], { from_place: 'العاشر', to_place: 'الإسكندرية', tons: 30, trips: 4, unit_price: 9500, cost_price: 8000 }); await T.route(c);
  c = ctx(ADMIN, 'POST', ['tenders', code2, 'review'], { action: 'request' }); await T.route(c);
  c = ctx(ADMIN, 'POST', ['tenders', code2, 'review'], { action: 'approve', note: 'الهامش مقبول' }); await T.route(c);
  c = ctx(ADMIN, 'POST', ['tenders', code2, 'submit'], { by: 'سيلز', at: '2026-12-28', ref: 'RC-2' }); await T.route(c);
  let before = null; try { await T.route(ctx(ADMIN, 'POST', ['tenders', code2, 'convert'], {})); } catch (e) { before = e; }
  ok(before && /بعد الفوز/.test(before.message), 'التحويل قبل الفوز مرفوض برسالة واضحة');
  const ids = T.items(code2).map((x) => ({ id: x.id, price: x.unit_price }));
  c = ctx(ADMIN, 'POST', ['tenders', code2, 'result'], { result: 'win', award_value: 38000, items: ids }); await T.route(c);
  eq(D.getRow('tenders', code2).status, 'فايزة', 'الفوز متسجل');
  c = ctx(ADMIN, 'POST', ['tenders', code2, 'convert'], {}); await T.route(c);
  const conv = c.out.data;
  ok(/^OC-\d{4}-\d{4}$/.test(String(conv.contract)), 'عقد مفتوح اتولد: ' + conv.contract);
  eq(conv.offers.length, 1, 'طلب واحد لكل بند فايز');
  const oc = D.db.prepare('SELECT * FROM open_contracts WHERE code=?').get(conv.contract);
  eq(oc.client, client, 'العقد على عميل المناقصة');
  const off = D.db.prepare('SELECT * FROM offers WHERE code=?').get(conv.offers[0]);
  eq(off.open_contract, conv.contract, 'الطلب مربوط بالعقد المفتوح');
  eq(off.price, 9500, 'سعر الطلب = سعر البند');
  eq(off.trucks_needed, 4, 'عدد النقلات = عدد الشاحنات المطلوبة');
  c = ctx(ADMIN, 'POST', ['tenders', code2, 'convert'], {}); await T.route(c);
  ok(c.out.data.already === true, 'التحويل تاني بيرجع نفس العقد من غير تكرار');

  // 7) لوحة المناقصات (UJ-TN-10)
  c = ctx(ADMIN, 'GET', ['tenders', 'board']); await T.route(c);
  const b = c.out.data;
  ok(b.counts.total >= 2, 'اللوحة بتعد كل المناقصات');
  eq(b.counts.won, 1, 'عدد الفايزة');
  eq(b.counts.lost, 1, 'عدد الخاسرة');
  eq(b.win_rate, 50, 'نسبة الفوز 50%');

  // 8) تنبيه الموعد من غير تكرار (UJ-TN-2)
  const K = require('../compute');
  const d3 = new Date(K.todayISO() + 'T00:00:00Z'); d3.setUTCDate(d3.getUTCDate() + 3);
  const code3 = D.insert('tenders', { title: 'تنبيه ٣ أيام', issuer: 'جهة', deadline: d3.toISOString().slice(0, 10), status: 'جديدة' }, 'admin');
  const due = T.dueList(30).map((x) => x.code);
  ok(due.includes(code3), 'المناقصة داخلة في قايمة المواعيد القريبة');
  eq(T.remindOnce(), 1, 'تنبيه واحد اتبعت');
  eq(T.remindOnce(), 0, 'نفس التنبيه ما اتبعتش تاني');
  const ev = D.db.prepare('SELECT * FROM tender_events WHERE tender=? AND kind LIKE ?').all(code3, 'remind:%');
  eq(ev.length, 1, 'التنبيه مسجل في سجل المناقصة');

  // 9) الصلاحيات
  let forb = null; try { await T.route(ctx(REV, 'POST', ['tenders', code2, 'items'], { from_place: 'أ', to_place: 'ب' })); } catch (e) { forb = e; }
  ok(forb && forb.status === 403, 'المراجع المستقل ما يعدلش بنود (403)');
  forb = null; try { await T.route(ctx(SALES, 'POST', ['tenders', code2, 'convert'], {})); } catch (e) { forb = e; }
  ok(forb && forb.status === 403, 'السيلز ما يحولش لعقد (403)');
  c = ctx(REV, 'GET', ['tenders', 'board']); const rv = await T.route(c);
  ok(rv === true && c.out.code === 200, 'المراجع المستقل يقرأ اللوحة (200)');

  console.log('\n— نتيجة الاختبار: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('TEST CRASH', e); process.exit(1); });
