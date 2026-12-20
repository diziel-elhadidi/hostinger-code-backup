'use strict';
// ============================================================================
// UJ-AQO-3 — حوافز الملاك · UJ-AQC-6 — تكلفة اكتساب العميل
//   node test/uj-owner-inc-acq.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujoi');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const OI = require('../ownerinc');
const AC = require('../acqcost');
const AA = require('../appapi');
AA.ensureTables();

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });

const M = '2026-12';
// مالك بعربية واحدة و١٢ نقلة مسلّمة في ديسمبر
const O1 = D.insert('parties', { name: 'مالك حوافز', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000701', is_test: 0 }, 'test');
const TR1 = D.insert('trucks', { head_plate: 'س ح ف 7001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: O1, is_test: 0 }, 'test');
// مالك بعربية من غير نقلات
const O2 = D.insert('parties', { name: 'مالك ساكت', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000702', is_test: 0 }, 'test');
D.insert('trucks', { head_plate: 'س ح ف 7002', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: O2, is_test: 0 }, 'test');
const CL = D.insert('parties', { name: 'عميل حوافز', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000703', is_test: 0 }, 'test');
const DR = D.insert('drivers', { name: 'سواق حوافز', phone: '01000000704', status: 'نشط', approval: 'معتمد', license_no: 'L', license_exp: '2030-01-01', national_id: '29001011234567', is_test: 0 }, 'test');
const mkOp = (truck, date, status) => D.insert('operations', { client: CL, truck, driver: DR, start_date: date, delivery_date: status === 'تم التسليم' ? date : null, status, approval: 'معتمد' }, 'test');
for (let i = 1; i <= 12; i++) mkOp(TR1, M + '-' + String(i).padStart(2, '0'), i <= 10 ? 'تم التسليم' : 'جاري التنفيذ'); // ١٠ مسلّمة بس
mkOp(TR1, '2026-11-20', 'تم التسليم'); // شهر تاني — مش بيتحسب

(async () => {
  await t('UJ-AQO-3 في قواعد افتراضية للحوافز (بمستويات)', () => {
    const rs = OI.rules(false);
    ok(rs.length >= 3, 'عدد القواعد: ' + rs.length);
    ok(rs.some((r) => r.kind === 'trips' && Number(r.threshold) === 10), 'قاعدة ١٠ نقلات مش موجودة');
    ok(rs.every((r) => Number(r.amount) >= 0), 'قيمة سالبة');
  });

  await t('UJ-AQO-3 الأساس بيتحسب من النقلات المسلّمة بس', () => {
    const b = OI.basisOf(O1, M);
    ok(b.trips === 10, 'النقلات: ' + b.trips);
    ok(b.trucks === 1, 'العربيات: ' + b.trucks);
  });

  await t('UJ-AQO-3 مالك وصل ١٠ نقلات: حافز المستوى الأول بس', () => {
    const c = OI.computeMonth(M, { dry: true });
    const row = c.owners.find((x) => x.party === O1);
    ok(row, 'المالك مش في النتيجة');
    ok(row.awards.some((a) => a.threshold === 10), 'حافز ١٠ مش محسوب: ' + JSON.stringify(row.awards));
    ok(!row.awards.some((a) => a.threshold === 25), 'حافز ٢٥ اتحسب غلط');
    ok(row.total === 500, 'الإجمالي: ' + row.total);
  });

  await t('UJ-AQO-3 مالك من غير نقلات: مفيش حافز ولا صفوف مخترعة', () => {
    const c = OI.computeMonth(M, { dry: true });
    const row = c.owners.find((x) => x.party === O2);
    ok(row, 'المالك مش في النتيجة');
    ok(row.awards.length === 0 && row.total === 0, 'فيه حافز مش مستحق: ' + JSON.stringify(row));
  });

  await t('UJ-AQO-3 التسجيل مرة واحدة: تشغيل الحساب مرتين مش بيكرر المستحق', () => {
    OI.computeMonth(M);
    const first = OI.awardsOf(O1, M).length;
    OI.computeMonth(M);
    const second = OI.awardsOf(O1, M).length;
    ok(first >= 1, 'مفيش مستحق اتسجل');
    ok(second === first, 'اتكرر: ' + first + ' → ' + second);
  });

  await t('UJ-AQO-3 الحافز «مستحق» بس — مفيش صرف', () => {
    const a = OI.awardsOf(O1, M);
    ok(a.every((x) => x.status === 'مستحق'), 'حالة غريبة: ' + JSON.stringify(a.map((x) => x.status)));
  });

  await t('UJ-AQO-3 إضافة قاعدة جديدة بتغيّر الحساب', () => {
    const r = OI.addRule({ kind: 'trips', threshold: 5, amount: 100, note: 'حافز تشجيعي', by: 'qa', bad });
    ok(r.ok, 'القاعدة ماتضافتش');
    const c = OI.computeMonth(M, { dry: true });
    const row = c.owners.find((x) => x.party === O1);
    ok(row.awards.some((a) => a.threshold === 5), 'القاعدة الجديدة مش محسوبة');
    OI.toggleRule({ id: r.id, active: false, by: 'qa', bad, nf });
    const c2 = OI.computeMonth(M, { dry: true });
    ok(!c2.owners.find((x) => x.party === O1).awards.some((a) => a.threshold === 5), 'القاعدة اتلغت بس لسه محسوبة');
  });

  await t('UJ-AQO-3 قاعدة غلط بتترفض', () => {
    let e1 = null, e2 = null;
    try { OI.addRule({ kind: 'nope', threshold: 1, amount: 1, by: 'qa', bad }); } catch (e) { e1 = e; }
    try { OI.addRule({ kind: 'trips', threshold: 0, amount: 1, by: 'qa', bad }); } catch (e) { e2 = e; }
    ok(e1 && e2, 'التحقق مش شغال');
  });

  // ---------------- AQC-6 ----------------
  const mkClient = (name, source, created) => {
    const c = D.insert('parties', { name, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '010000008' + Math.floor(Math.random() * 90 + 10), acquired_source: source, is_test: 0 }, 'test');
    D.db.prepare('UPDATE parties SET created_at=? WHERE code=?').run(created, c);
    return c;
  };
  mkClient('عميل حملة ١', 'كود حملة', M + '-02T10:00:00');
  mkClient('عميل حملة ٢', 'كود حملة', M + '-09T10:00:00');
  mkClient('عميل ترشيح', 'ترشيح', M + '-11T10:00:00');
  mkClient('عميل قديم', 'كود حملة', '2026-09-01T10:00:00');

  await t('UJ-AQC-6 عملاء الشهر بيتجمعوا بمصدرهم', () => {
    const n = AC.newClients(M);
    ok(n.total === 4, 'إجمالي العملاء: ' + n.total + ' (متوقع ٤: ٣ جداد + عميل الحوافز)');
    ok(n.by_channel['كود حملة'] === 2, 'كود حملة: ' + n.by_channel['كود حملة']);
    ok(n.by_channel['ترشيح'] === 1, 'ترشيح: ' + n.by_channel['ترشيح']);
  });

  await t('UJ-AQC-6 CAC = المصروف ÷ العملاء الجدد لكل قناة', () => {
    AC.addSpend({ channel: 'كود حملة', month: M, amount: 2000, by: 'qa', bad });
    AC.addSpend({ channel: 'ترشيح', month: M, amount: 300, by: 'qa', bad });
    const c = AC.cac(M);
    const camp = c.rows.find((r) => r.channel === 'كود حملة');
    ok(camp && camp.clients === 2 && camp.cac === 1000, 'حملة: ' + JSON.stringify(camp));
    const ref = c.rows.find((r) => r.channel === 'ترشيح');
    ok(ref && ref.cac === 300, 'ترشيح: ' + JSON.stringify(ref));
    ok(c.totals.spend === 2300, 'المصروف الكلي: ' + c.totals.spend);
    ok(c.totals.cac === 575, 'CAC الكلي: ' + c.totals.cac + ' (2300 ÷ 4)');
  });

  await t('UJ-AQC-6 قناة بمصروف ومفيش عملاء: CAC = null مش صفر', () => {
    AC.addSpend({ channel: 'معرض', month: M, amount: 900, by: 'qa', bad });
    const c = AC.cac(M);
    const ex = c.rows.find((r) => r.channel === 'معرض');
    ok(ex && ex.clients === 0 && ex.cac === null, 'معرض: ' + JSON.stringify(ex));
    ok(c.unallocated_spend === 900, 'المصروف من غير عملاء: ' + c.unallocated_spend);
  });

  await t('UJ-AQC-6 شهر من غير أي بيانات: مفيش قسمة على صفر', () => {
    const c = AC.cac('2025-01');
    ok(c.totals.clients === 0 && c.totals.cac === null, 'النتيجة: ' + JSON.stringify(c.totals));
    ok(c.rows.length === 0, 'صفوف مخترعة: ' + JSON.stringify(c.rows));
  });

  await t('UJ-AQC-6 السلسلة الزمنية بترجع الشهور بالترتيب', () => {
    const s = AC.series(3);
    ok(s.length === 3, 'عدد الشهور: ' + s.length);
    ok(s[2].month === new Date().toISOString().slice(0, 7), 'آخر شهر: ' + s[2].month);
    ok(s.every((x) => 'cac' in x && 'spend' in x), 'شكل الصف');
  });

  await t('UJ-AQO-3/AQC-6 الراوت بيرد على التقريرين', async () => {
    const mk = (mod, p, qs, role) => {
      const u = new URL('http://x/api/' + p.join('/') + (qs || ''));
      let out = null, code = 200;
      const ctx = { req: { url: u.pathname + u.search, headers: {} }, res: {}, url: u, p, method: 'GET', u: { id: 1, username: 'qa', role },
        send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
      return { ctx, get: () => ({ code, out }) };
    };
    const a = mk(null, ['owner-inc'], '?month=' + M, 'admin'); await AA.route(a.ctx);
    ok(a.get().code === 200 && Array.isArray(a.get().out.owners), 'حوافز: ' + a.get().code);
    const b = mk(null, ['acq-cost'], '?month=' + M, 'admin'); await AA.route(b.ctx);
    ok(b.get().code === 200 && b.get().out.totals, 'اكتساب: ' + b.get().code);
    const c = mk(null, ['acq-cost'], '?month=' + M, 'driver');
    let denied = null;
    try { await AA.route(c.ctx); } catch (e) { denied = e; }
    ok(denied && denied.status === 403, 'السواق شاف التكلفة (code ' + c.get().code + ')');
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
