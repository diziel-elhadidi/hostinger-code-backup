'use strict';
// ============================================================================
// UJ-MK-08 — لوحة المبيعات
//   node test/uj-mk08-sales-board.test.js
//
// اللي بيثبته:
//   ١) المسار GET /api/kpi/sales بيرجّع لوحة المبيعات (إجمالي + لكل موظف) وتقرير ٣ شهور.
//   ٢) الأرقام: إيراد وهامش ونصيب كل موظف من الإيراد — من النقلات المنفّذة بس (المفتوحة والملغاة لأ).
//   ٣) المسار محمي بأدوار الإدارة/الماليات/المبيعات.
//   ٤) الشاشة موجودة ومتركّبة: تاب «المبيعات» في kpiview.js + راوتر app.js + تحميل الملف.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => ok(String(a) === String(b), (m || '') + ' — متوقع ' + b + ' · طلع ' + a);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk08-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, start_date TEXT, delivery_date TEXT, on_time TEXT,
  truck TEXT, client TEXT, client_name TEXT, sales_emp_name TEXT, from_place TEXT, to_place TEXT, c_amt REAL, s_payable REAL, margin REAL,
  weight_diff REAL, qty REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE trucks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, tons REAL, base_place TEXT, work_areas TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE shortages (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, operation TEXT, status TEXT, c_amount REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, title TEXT, status TEXT, assignee TEXT, assignee_name TEXT, due TEXT, done_at TEXT);
`);
// 2026-12-21: kpi.js بيقرا offers/parties/employees كمان — كانت ناقصة من الفيكستور فالمسار كان بيرجع 500
db.exec("CREATE TABLE IF NOT EXISTS offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, from_place TEXT, to_place TEXT)");
db.exec("CREATE TABLE IF NOT EXISTS parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, sales_emp TEXT)");
db.exec("CREATE TABLE IF NOT EXISTS employees (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT)");
for (const c of ["load_weight REAL", "unload_weight REAL", "offer TEXT", "agreed_price REAL", "samt REAL"]) { try { db.exec("ALTER TABLE operations ADD COLUMN " + c); } catch (e) { /* موجود */ } }
const ins = db.prepare('INSERT INTO operations(code,status,start_date,delivery_date,on_time,truck,client,client_name,sales_emp_name,from_place,to_place,c_amt,s_payable,margin,weight_diff,qty,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)');
ins.run('OP-1', 'تم التسليم', '2026-12-01', '2026-12-02', 'نعم', 'T-1', 'C-1', 'شركة أ', 'أحمد', 'القاهرة', 'الإسكندرية', 10000, 8000, 2000, 0, 20);
ins.run('OP-2', 'مقفلة مالياً', '2026-12-03', '2026-12-05', 'لا', 'T-1', 'C-2', 'شركة ب', 'أحمد', 'القاهرة', 'أسيوط', 5000, 5000, 0, 100, 30);
ins.run('OP-3', 'تم التسليم', '2026-12-10', '2026-12-10', 'نعم', 'T-2', 'C-1', 'شركة أ', 'سارة', 'طنطا', 'المنصورة', 2000, 1000, 1000, 0, 10);
ins.run('OP-4', 'جاري التنفيذ', '2026-12-15', '', '', 'T-2', 'C-1', 'شركة أ', 'سارة', 'القاهرة', 'أسوان', 9000, 9000, 0, 0, 0);
ins.run('OP-5', 'ملغاة', '2026-12-16', '2026-12-16', '', 'T-3', 'C-2', 'شركة ب', 'أحمد', 'القاهرة', 'قنا', 7000, 7000, 0, 0, 0);
db.prepare('INSERT INTO trucks(code,status,tons,base_place,work_areas,is_test) VALUES(?,?,?,?,?,0)').run('T-1', 'في عملية', 40, 'القاهرة', 'القاهرة');
db.prepare('INSERT INTO trucks(code,status,tons,base_place,work_areas,is_test) VALUES(?,?,?,?,?,0)').run('T-2', 'متاحة', 40, 'طنطا', 'الغربية');

// 2026-12-21: الإيراد والتكلفة في kpi.js بقوا من agreed_price/samt (أعمدة حقيقية) مش c_amt/s_payable
db.exec("UPDATE operations SET agreed_price=c_amt, samt=s_payable");
const settings = {};
const K = require('../kpi').setDb({ db, getSettings: () => Object.assign({}, settings), setSetting: (k, v) => { settings[k] = v; }, noTest: () => '' });

async function call(role, qs) {
  let out = null, code = 200;
  const u = new URL('http://x/api/kpi/sales' + (qs || ''));
  const ctx = {
    req: { url: u.pathname + u.search, headers: {} }, res: {}, url: u, p: ['kpi', 'sales'], method: 'GET', u: { id: 1, username: 'qa', role },
    send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}),
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m || 'ممنوع'), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'مش موجود'), { status: 404 }),
  };
  try { const handled = await K.route(ctx); if (handled === false) { code = 404; out = { error: 'not handled' }; } } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
}

(async () => {
  await t('UJ-MK-08 المسار بيرجّع لوحة المبيعات + تقرير لكل موظف', async () => {
    const r = await call('admin', '?month=2026-12');
    eq(r.code, 200, 'كود الرد');
    ok(r.out.board && r.out.per_employee, 'الرد لازم يكون فيه board وper_employee');
    eq(r.out.board.month, '2026-12', 'الشهر');
  });

  await t('UJ-MK-08 الأرقام: النقلات المنفّذة بس (المفتوحة والملغاة مش داخلة)', async () => {
    const r = await call('executive', '?month=2026-12');
    const b = r.out.board;
    eq(b.totals.ops, 3, 'عدد النقلات');
    eq(b.totals.revenue, 17000, 'الإيراد');
    eq(b.totals.margin, 3000, 'الهامش');
    eq(b.totals.employees, 2, 'عدد الموظفين');
    const ah = b.rows.find((x) => x.name === 'أحمد');
    const sa = b.rows.find((x) => x.name === 'سارة');
    eq(ah.ops, 2, 'نقلات أحمد');
    eq(ah.revenue, 15000, 'إيراد أحمد');
    eq(ah.clients, 2, 'عملاء أحمد');
    eq(sa.ops, 1, 'نقلات سارة');
    eq(sa.revenue, 2000, 'إيراد سارة');
    eq(ah.share_pct, 88.2, 'نصيب أحمد من الإيراد');
    eq(sa.share_pct, 11.8, 'نصيب سارة من الإيراد');
    eq(b.rows[0].name, 'أحمد', 'الترتيب بالإيراد (الأعلى الأول)');
  });

  await t('UJ-MK-08 تقرير ٣ شهور لكل موظف + الفرق عن الشهر السابق', async () => {
    const r = await call('sales_mgr', '?month=2026-12');
    const pe = r.out.per_employee;
    eq(pe.months.length, 3, 'عدد الشهور');
    eq(pe.months[2], '2026-12', 'آخر شهر = الشهر المطلوب');
    const ah = pe.rows.find((x) => x.name === 'أحمد');
    eq(ah.current.revenue, 15000, 'إيراد الشهر الحالي');
    ok(ah.delta_pct === null, 'مفيش شهر سابق ⇒ الفرق null مش رقم مخترع');
    ok(ah.top_client && ah.top_client.name, 'أفضل عميل لازم يظهر');
  });

  await t('UJ-MK-08 المسار محمي: السواق مش بيشوف المبيعات', async () => {
    const r = await call('driver', '?month=2026-12');
    eq(r.code, 403, 'السواق لازم يترفض');
  });

  await t('UJ-MK-08 الشاشة موجودة: تاب «المبيعات» بيقرا نفس المسار', () => {
    const view = fs.readFileSync(path.join(ROOT, 'public', 'kpiview.js'), 'utf8');
    ok(view.indexOf('kpi/sales') > 0, 'الشاشة مش بتقرا مسار المبيعات');
    ok(view.indexOf('لوحة المبيعات') > 0, 'عنوان «لوحة المبيعات» مش في الشاشة');
    ok(/sales\(body/.test(view), 'تاب المبيعات مش موجود في الشاشة');
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(app.indexOf("['kpi', 'المؤشرات والتقارير']") > 0, 'الشاشة مش في القايمة');
    ok(app.indexOf('window.pageKpi') > 0, 'الراوتر مش بينادي شاشة المؤشرات');
    const idx = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
    ok(idx.indexOf('/kpiview.js') > 0, 'ملف الشاشة مش متحمّل');
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    ok(/EXT_KPI = optReq\('\.\/kpi\.js'\)/.test(srv), 'السيرفر مش واصل مسار /api/kpi');
  });

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-MK-08: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
