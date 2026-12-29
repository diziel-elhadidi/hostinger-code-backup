'use strict';
// FX-CENTER-VIEWS-MISSING — بند 37 (مسار المحاسب والمراجع)
//   العيب: مركز العملات بيقرا من v_fin_by_currency وv_ledger_unified، والتعريفين في schema.sql
//   بس. الإقلاع بينفّذ schemaboot بـ{schema:false} (أعمدة بس)، فقاعدة موجودة عمرها ما خدت الـviews
//   ⇒ كل مسارات /api/fin/currency بترمي no such table.
//   الاختبار: (١) العَرَض موجود قبل الإصلاح، (٢) ensure() بينشئ العرضين، (٣) أرقام حقيقية من الدفتر
//   عبر fxcenter.build، (٤) التعريف في fxcenter.js مطابق للي في schema.sql (مفيش نسختين متفرقتين).
//   node test/fxcenter-views.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fxcenter-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, type TEXT, party TEXT, net REAL, currency TEXT, void TEXT, review TEXT, is_test INTEGER DEFAULT 0, fx_rate REAL, fx_rate_date TEXT);
CREATE TABLE fx_rates (id INTEGER PRIMARY KEY AUTOINCREMENT, currency TEXT, rate_date TEXT, rate_to_egp REAL, is_test INTEGER DEFAULT 0, note TEXT);
`);

// العَرَض: من غير الـviews أي قراءة بترمي no such table
let symptom = null;
try { db.prepare('SELECT currency_code FROM v_fin_by_currency').all(); } catch (e) { symptom = e.message; }
ok(/no such table|no such view/i.test(String(symptom || '')), 'FX-CENTER-VIEWS-MISSING: قبل الإصلاح القراءة بترمي no such table (ده عين العيب)', String(symptom));

// بديل db لـfxcenter
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', { db, getSettings: () => ({}), setSetting: () => {}, noTest: () => '', audit: () => {}, now: () => '2026-12-25T00:00:00Z' });
const FX = require('../fxcenter');

const e1 = FX.ensure();
eq(e1.created.length, 2, 'FX-CENTER-VIEWS-MISSING: ensure() أنشأ العرضين');
ok(FX.viewsExist(), 'FX-CENTER-VIEWS-MISSING: العرضين موجودين في sqlite_master بعد ensure()');
const e2 = FX.ensure();
ok(e2.already === true && e2.created.length === 0, 'FX-CENTER-VIEWS-MISSING: ensure() آمن لو اتنادى تاني (IF NOT EXISTS)');

// التعريف في الكود مطابق للي في schema.sql (كلمة بكلمة بعد تنسيق المسافات)
const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
for (const ddl of FX.VIEW_DDL) {
  const name = /CREATE VIEW IF NOT EXISTS (\w+)/.exec(ddl)[1];
  const i = SCHEMA.indexOf('CREATE VIEW IF NOT EXISTS ' + name);
  ok(i > 0, 'FX-CENTER-VIEWS-MISSING: ' + name + ' موجود في schema.sql');
  if (i > 0) {
    const fromSchema = SCHEMA.slice(i, i + ddl.length + 200);
    ok(norm(fromSchema).startsWith(norm(ddl)), 'FX-CENTER-VIEWS-MISSING: تعريف ' + name + ' في fxcenter.js مطابق لـschema.sql (مفيش نسختين متفرقتين)');
  }
}

// بيانات حقيقية: ١٠٠٠ جنيه + ١٠٠ دولار بسعر ٥٠ + ٢٠٠ دولار من غير سعر
const ins = db.prepare('INSERT INTO ledger(code,date,type,party,net,currency,void,review,is_test) VALUES(?,?,?,?,?,?,?,?,0)');
ins.run('L1', '2026-12-10', 'تحصيل من عميل', 'C-1', 1000, 'جنيه', '', 'معتمد');
ins.run('L2', '2026-12-11', 'تحصيل من عميل', 'C-2', 100, 'USD', '', 'معتمد');
ins.run('L3', '2026-12-12', 'تحصيل من عميل', 'C-3', 200, 'EUR', '', 'معتمد');   // يورو من غير أي سعر
db.prepare('INSERT INTO fx_rates(currency,rate_date,rate_to_egp,is_test) VALUES(?,?,?,0)').run('USD', '2026-12-01', 50);

const out = FX.build({ url: '/api/fin/currency?test=0' }, 0);
ok(out.centers.length === 3, 'FX-CENTER-VIEWS-MISSING: تلات مراكز (جنيه + دولار + يورو) من العرض', JSON.stringify(out.centers));
const egp = out.centers.find((c) => c.currency_code === 'جنيه');
const usd = out.centers.find((c) => c.currency_code === 'USD');
eq(egp.total_egp, 1000, 'FX-CENTER-VIEWS-MISSING: إجمالي الجنيه = ١٠٠٠');
same(egp.fx_status, 'مكتمل', 'FX-CENTER-VIEWS-MISSING: الجنيه دايماً مكتمل');
eq(usd.n_live, 1, 'FX-CENTER-VIEWS-MISSING: صف دولار واحد');
eq(usd.n_uncovered, 0, 'FX-CENTER-VIEWS-MISSING: الدولار مغطى بسعر');
eq(usd.total_egp, 5000, 'FX-CENTER-VIEWS-MISSING: المحوَّل للجنيه = ١٠٠×٥٠');
same(usd.fx_status, 'مكتمل', 'FX-CENTER-VIEWS-MISSING: الدولار «مكتمل»');
ok(usd.included_in_unified === true, 'FX-CENTER-VIEWS-MISSING: الدولار داخل في الرقم الموحَّد');
const eur = out.centers.find((c) => c.currency_code === 'EUR');
eq(eur.n_uncovered, 1, 'FX-CENTER-VIEWS-MISSING: اليورو صف من غير سعر (مش صفر — «ناقص»)');
same(eur.fx_status, 'ناقص', 'FX-CENTER-VIEWS-MISSING: حالة اليورو «ناقص»');
ok(eur.included_in_unified === false, 'FX-CENTER-VIEWS-MISSING: العملة الناقصة مش داخلة في الرقم الموحَّد');
ok(out.unified.complete === false && /ناقص/.test(String(out.unified.warning || '')), 'FX-CENTER-VIEWS-MISSING: الرقم الموحَّد بيعلن إنه ناقص');
eq(out.details.total, 3, 'FX-CENTER-VIEWS-MISSING: تفاصيل الدفتر بترجع الصفوف التلاتة');
ok(out.meta.kind === 'حركة دفتر — لا صافي ربح', 'FX-CENTER-VIEWS-MISSING: نوع الرقم لسه «حركة دفتر»');

console.log(fails ? `\n${fails} فشل` : '\nFX-CENTER-VIEWS-MISSING: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
