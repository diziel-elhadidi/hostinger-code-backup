'use strict';
// CREDIT-NOTES-SILENT-SKIP — بند 73 (مسار المحاسب والمراجع)
//   العيب: creditnotes.js مكتوب بالكامل (مستند مرقّم + إلغاء بسبب + قيد مشتق) بس **مالوش أي require**
//   في التطبيق، وجدول credit_notes مش موجود على برود (ensure() عمرها ما اتنادت) — فشاشة
//   /api/credit-notes في public/app.js كانت بترجع مسار مش موجود، والإشعارات بتتخطى في صمت.
//   الاختبار: ensure() بتعمل الجدول، والمسار مركّب فعليًا (caproom → creditnotes)، والدورة كاملة:
//   إصدار → قراءة → إلغاء، مع الأدوار.
//   node test/creditnotes-wired.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const ROOT = path.join(__dirname, '..');
const CAPROOM = fs.readFileSync(path.join(ROOT, 'caproom.js'), 'utf8');
const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/require\('\.\/creditnotes'\)\.route\(ctx\)/.test(CAPROOM), 'CREDIT-NOTES-SILENT-SKIP: المسار مركّب في سلسلة التوجيه (caproom → creditnotes)');
ok(/require\('\.\/creditnotes'\)\.ensure\(\)/.test(SERVER), 'CREDIT-NOTES-SILENT-SKIP: ensure() بتتنادى عند الإقلاع (الجدول على أي قاعدة)');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'creditnotes-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec('CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, is_test INTEGER DEFAULT 0);');
db.prepare("INSERT INTO parties(code,name,is_test) VALUES('C-1','شركة أ',0)").run();

const audits = [];
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  db, now: () => '2026-12-25T09:00:00Z', audit: (u, a, e, c, d) => audits.push({ u, a, c, d }),
  bump: () => {}, tx: (fn) => fn(), isTestEnv: () => false, testFilterOn: () => true,
  hasTestCol: () => true, TEST_FILTER_SQL: "CAST(ifnull(is_test,'0') AS INTEGER)=0", noTest: () => ' AND CAST(ifnull(is_test,0) AS INTEGER)=0 ', getSettings: () => ({}), setSetting: () => {},
});
const CN = require('../creditnotes');

// الجدول مش موجود قبل ensure (نفس عين العيب على برود)
let before = null;
try { db.prepare('SELECT COUNT(*) c FROM credit_notes').get(); } catch (e) { before = e.message; }
ok(/no such table/i.test(String(before || '')), 'CREDIT-NOTES-SILENT-SKIP: الجدول مش موجود قبل ensure() (ده اللي كان بيبلع الإشعارات)', String(before));
CN.ensure();
ok(!!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='credit_notes'").get(), 'CREDIT-NOTES-SILENT-SKIP: ensure() عملت جدول credit_notes');

const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
const call = async (u, p, method, body) => {
  let sent = null;
  const ctx = { req: {}, res: {}, p, method, u, url: new URL('http://x/api/' + p.join('/') + '?party=&from=&to='), send: (res, code, b) => { sent = b; return true; }, readBody: async () => (body || {}), forbid, bad, nf };
  const handled = await CN.route(ctx);
  return { handled, sent };
};

(async () => {
  // مسار تاني مبيتخطفش
  const other = await call({ role: 'accountant', username: 'acc' }, ['not-credit'], 'GET');
  ok(other.handled === false, 'CREDIT-NOTES-SILENT-SKIP: المسار بيرجّع false لغير مساراته');

  // الدور: السواق ممنوع
  let thrown = null;
  try { await call({ role: 'driver', username: 'drv' }, ['credit-notes'], 'GET'); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 403, 'CREDIT-NOTES-SILENT-SKIP: السواق مايشوفش إشعارات الدائن (403)');

  // إصدار إشعار: ١٠٠٠ + ضريبة ١٤٪
  const made = await call({ role: 'accountant', username: 'acc1' }, ['credit-notes'], 'POST', { party: 'C-1', subtotal: 1000, vat_rate: 14, reason: 'فرق تحميل', issue_date: '2026-12-24' });
  ok(made.handled === true && made.sent && made.sent.code, 'CREDIT-NOTES-SILENT-SKIP: إصدار إشعار من المسار نجح');
  same(made.sent.code, 'CN-2026-0001', 'CREDIT-NOTES-SILENT-SKIP: المستند مرقّم CN-YYYY-NNNN');
  eq(made.sent.vat_amount, 140, 'CREDIT-NOTES-SILENT-SKIP: الضريبة ١٤٪ = ١٤٠');
  eq(made.sent.total, 1140, 'CREDIT-NOTES-SILENT-SKIP: الإجمالي = ١١٤٠');
  same(made.sent.party_name, 'شركة أ', 'CREDIT-NOTES-SILENT-SKIP: اسم العميل اتقرا من سجل الأطراف');
  same(made.sent.status, 'صادرة', 'CREDIT-NOTES-SILENT-SKIP: الحالة «صادرة»');
  ok(audits.some((a) => a.a === 'credit_note_create' && a.c === 'CN-2026-0001'), 'CREDIT-NOTES-SILENT-SKIP: الإصدار اتسجل في التدقيق');

  // القايمة
  const list = await call({ role: 'accountant', username: 'acc1' }, ['credit-notes'], 'GET');
  eq(list.sent.count, 1, 'CREDIT-NOTES-SILENT-SKIP: الإشعار ظاهر في القايمة');
  eq(list.sent.totals.total, 1140, 'CREDIT-NOTES-SILENT-SKIP: إجمالي القايمة = ١١٤٠');

  // مبيعات بتقرا ومابتكتبش
  thrown = null;
  try { await call({ role: 'sales', username: 's1' }, ['credit-notes'], 'POST', { party: 'C-1', subtotal: 500 }); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 403, 'CREDIT-NOTES-SILENT-SKIP: المبيعات تقرا وماتصدرش (403)');

  // إلغاء بسبب: قصير = 400 · صحيح = ملغاة
  thrown = null;
  try { await call({ role: 'accountant', username: 'acc1' }, ['credit-notes', 'CN-2026-0001', 'void'], 'POST', { reason: 'لا' }); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 400, 'CREDIT-NOTES-SILENT-SKIP: إلغاء بلا سبب مرفوض');
  const vd = await call({ role: 'accountant', username: 'acc1' }, ['credit-notes', 'CN-2026-0001', 'void'], 'POST', { reason: 'إشعار مكرر' });
  same(vd.sent.status, 'ملغاة', 'CREDIT-NOTES-SILENT-SKIP: الإلغاء بسبب بيحط الحالة «ملغاة» (مفيش حذف)');
  ok(audits.some((a) => a.a === 'credit_note_void'), 'CREDIT-NOTES-SILENT-SKIP: الإلغاء اتسجل في التدقيق');

  console.log(fails ? `\n${fails} فشل` : '\nCREDIT-NOTES-SILENT-SKIP: كل الفحوص نجحت');
  process.exit(fails ? 1 : 0);
})();
