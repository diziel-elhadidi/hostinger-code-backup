'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// test/roadexp.test.cjs — مصاريف الطريق: UJ-EXP-03 · 03-1 · 06 · 10 · ORDER-14 · DRIVER-12
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.ROADEXPTEST_DIR || path.join(__dirname, '..', '.testdata-roadexp');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test',
    stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const M = require('../meta');
const RE = require('../roadexp');

const results = [];
function ok(name, cond, extra) { results.push({ name, pass: !!cond }); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra || ''))); }
function set(k, v) { D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)); }

const U = {
  ops: { username: 'ops1', role: 'operations', name: 'تشغيل', id: 21 },
  acc: { username: 'acc1', role: 'accountant', name: 'محاسب', id: 22 },
  sales: { username: 'sales1', role: 'sales', name: 'مبيعات', id: 23 },
};

function seed() {
  const t = D.now();
  D.db.prepare("INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)").run('PT-1', 'عميل', 'عميل مباشر', 'نشط', t);
  D.db.prepare("INSERT INTO trucks(code,head_plate,status,created_at) VALUES(?,?,?,?)").run('TR-1', '١٢٣', 'في عملية', t);
  D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,status,created_at) VALUES(?,?,?,?,?,?,?)").run('OF-1', D.now().slice(0, 10), 'PT-1', 'القاهرة', 'أسيوط', 'تم الاتفاق', t);
  D.db.prepare("INSERT INTO operations(code,status,offer,truck,start_date,created_at) VALUES(?,?,?,?,?,?)").run('OP-1', 'تم التحميل', 'OF-1', 'TR-1', D.now().slice(0, 10), t);
  D.db.prepare("CREATE TABLE IF NOT EXISTS request_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, offer_code TEXT, kind TEXT, bearer TEXT, amount REAL, created_at TEXT)").run();
  D.db.prepare("INSERT INTO request_expenses(offer_code,kind,bearer,amount,created_at) VALUES(?,?,?,?,?)").run('OF-1', 'مصروف طريق', 'customer', 2500, t);
  D.db.prepare("CREATE TABLE IF NOT EXISTS fuel_fills(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, truck TEXT NOT NULL, liters REAL NOT NULL, price REAL NOT NULL, total REAL NOT NULL, odometer REAL, created_at TEXT)").run();
  const m = D.now().slice(0, 7);
  D.db.prepare("INSERT INTO fuel_fills(code,date,truck,liters,price,total,odometer,created_at) VALUES(?,?,?,?,?,?,?,?)").run('FF-1', m + '-02', 'TR-1', 300, 13, 3900, 100000, t);
  D.db.prepare("INSERT INTO fuel_fills(code,date,truck,liters,price,total,odometer,created_at) VALUES(?,?,?,?,?,?,?,?)").run('FF-2', m + '-20', 'TR-1', 250, 13, 3250, 101000, t);
}

function addExp(o) {
  const row = Object.assign({ date: D.now().slice(0, 10), category: 'كارتة الطريق', amount: 100, requested_by: 'ops1', status: 'بانتظار الاعتماد', operation: 'OP-1', truck: 'TR-1', bearer: 'على العميل', details: 'كارتة طريق أسيوط' }, o);
  RE.validateNew(row, U.ops);
  const code = D.insert('expenses', row, 'ops1');
  return code;
}

(async () => {
  console.log('== البنود والتصنيفات ==');
  seed();
  const cats = (D.getSettings().lists || {}).expense_categories || [];
  ok('بنود مصاريف الطريق موجودة في قايمة المصروفات', ['كارتة الطريق', 'بوابات', 'موازين', 'نثريات'].every((c) => cats.includes(c)), cats.join(' · '));
  const f = M.entities.expenses.fields.map((x) => x.k);
  ok('المصروف بقى فيه حقل «النقلة»', f.includes('operation'));
  ok('المصروف بقى فيه حقل «مين يتحمل»', f.includes('bearer'));
  ok('قايمة «مين يتحمل» فيها العميل والشركة والمورد', (M.DEFAULT_LISTS.expense_bearers || []).length === 3);

  console.log('== ربط المصروف بالنقلة (UJ-EXP-03-1) ==');
  addExp({ amount: 450 });
  addExp({ amount: 120, category: 'بوابات', details: 'بوابة أسيوط' });
  const tr = RE.tripExpenses('OP-1');
  ok('كشف النقلة بيرجّع مصاريفها', tr && tr.expenses.length === 2, tr && String(tr.expenses.length));
  ok('إجمالي المسجّل صح', tr.totals.all === 570, String(tr.totals.all));
  ok('كل المصاريف لسه «بانتظار الاعتماد» (مفيش صرف تلقائي)', tr.totals.pending === 570 && tr.totals.approved === 0, JSON.stringify(tr.totals));
  ok('التقسيم «مين يتحمل» موجود', tr.by_bearer['على العميل'].total === 570, JSON.stringify(tr.by_bearer));
  ok('مصاريف الطلب المرتبطة ظاهرة في الكشف', tr.totals.order === 2500 && tr.order_expenses.length === 1);
  ok('مصاريف التصنيفات ظاهرة', tr.by_category['كارتة الطريق'] === 450 && tr.by_category['بوابات'] === 120);

  console.log('== سقف النثريات (UJ-EXP-06) ==');
  set('petty_cash_daily_cap', 300);
  let threw = null; try { RE.validateNew({ date: D.now().slice(0, 10), category: 'نثريات', amount: 100, requested_by: 'ops1' }, U.ops); } catch (e) { threw = e.message; }
  ok('نثريات ١٠٠ ج تحت السقف عدّت', !threw, threw);
  addExp({ category: 'نثريات', amount: 150, details: 'مصاريف صغيرة' });
  threw = null; try { RE.validateNew({ date: D.now().slice(0, 10), category: 'نثريات', amount: 200, requested_by: 'ops1' }, U.ops); } catch (e) { threw = e.message; }
  ok('فوق السقف اليومي مرفوض برسالة واضحة', !!threw && /سقف النثريات/.test(threw), threw);
  threw = null; try { RE.validateNew({ date: D.now().slice(0, 10), category: 'نثريات', amount: 250, requested_by: 'sales1' }, U.sales); } catch (e) { threw = e.message; }
  ok('السقف لكل شخص لوحده (شخص تاني عنده رصيد)', !threw, threw);
  threw = null; try { RE.validateNew({ date: D.now().slice(0, 10), category: 'كارتة الطريق', amount: 5000, requested_by: 'ops1' }, U.ops); } catch (e) { threw = e.message; }
  ok('السقف على النثريات بس مش على مصاريف الطريق', !threw, threw);

  console.log('== كشف مصاريف العربية (UJ-EXP-10) ==');
  const st = RE.truckStatement('TR-1', 3);
  const cur = st.months[0];
  ok('الكشف بيرجّع ٣ شهور', st.months.length === 3);
  ok('سولار الشهر الحالي متجمّع', cur.fuel.egp === 7150 && cur.fuel.liters === 550, JSON.stringify(cur.fuel));
  ok('الكيلومترات ولتر/١٠٠كم محسوبين', cur.fuel.km === 1000 && cur.fuel.l_per_100 === 55, JSON.stringify(cur.fuel));
  ok('مصاريف العربية داخلة في الكشف', cur.expenses.total >= 570, JSON.stringify(cur.expenses));
  ok('الإجمالي = سولار + مصاريف', cur.all_in === Math.round((cur.fuel.egp + cur.expenses.total) * 100) / 100);
  ok('الفرق عن الشهر السابق محسوب', cur.diff_all != null);

  console.log('== الصلاحيات ==');
  const mk = (code, dflt) => (m) => { const e = new Error(m || dflt); e.status = code; throw e; };
  async function callRoute(p, method, u) {
    const res = { status: null, payload: null };
    const send = (r, code, payload) => { res.status = code; res.payload = payload; };
    const req = { url: '/api/' + p.join('/'), method, headers: {} };
    const url = new URL('http://x/' + p.join('/'));
    try { const handled = await RE.route({ req, res, url, p, method, u, send, readBody: async () => ({}), bad: mk(400, 'bad'), nf: mk(404, 'nf'), forbid: mk(403, 'forbid') }); return { handled, status: res.status, payload: res.payload, error: null }; }
    catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
  }
  let r = await callRoute(['operations', 'OP-1', 'expenses'], 'GET', U.ops);
  ok('التشغيل بيشوف كشف مصاريف النقلة', r.status === 200 && r.payload && r.payload.totals.all === RE.tripExpenses('OP-1').totals.all, 'status=' + r.status);
  r = await callRoute(['operations', 'OP-1', 'expenses'], 'GET', U.sales);
  ok('المبيعات ميشوفوش كشف المصاريف (403)', r.status === 403, 'status=' + r.status);
  r = await callRoute(['trucks', 'TR-1', 'expenses'], 'GET', U.acc);
  ok('المحاسب بيشوف كشف مصاريف العربية', r.status === 200 && r.payload && r.payload.months.length === 6, 'status=' + r.status);

  const pass = results.filter((x) => x.pass).length, fail = results.length - pass;
  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
