'use strict';
// ============================================================================
// 2675 GATE-INSIDE-DB-UPDATE — السحب على النقلات المفتوحة قبل بوابة سعر العميل
//
//   `doAccept` كان بيسحب سعر عرض المورد على النقلات المفتوحة **قبل** أي بوابة.
//   البوابة (`pricegate.acceptBlocked`) بتقيس `offers.price_confirmed_at`.
//
//   القاعدة: القبول نفسه مايتغيّرش (العميل يختار عرضه عادي) —
//   اللي بيتقفل هو **ترحيل الأسعار للنقلات** لحد ما سعر العميل يتأكد كتابةً.
//
// التشغيل: node test/quote-accept-pull-gate-2675.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-pull2675');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const Q = require('../quotes');

(async () => {
  const t = D.now();
  // العمود بيتضاف عند أول استخدام في portal.js:320 — التست بيضمنه قبل الزرع
  try { D.db.exec('ALTER TABLE offers ADD COLUMN price_confirmed_at TEXT'); } catch (e) { }
  try { D.db.exec('ALTER TABLE offers ADD COLUMN price_confirmed_by TEXT'); } catch (e) { }
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run('PT-P1', 'عميل سحب', 'عميل مباشر', 'نشط', 'شركة', t);
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-S1', 'مورد سحب', 'مورد', 'نشط', t);
  const mkOffer = (code, confirmed) => D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,price,price_confirmed_at,market,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(code, t.slice(0, 10), 'PT-P1', 'القاهرة', 'أسيوط', 'مرسل للعميل', 9000, confirmed, 'نعم', t);
  mkOffer('OF-NOCONF', null);
  mkOffer('OF-CONF', t);
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,approval,supplier_snap,calc,qty_plan,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('OP-NOCONF', 'OF-NOCONF', 'جاري التنفيذ', t.slice(0, 10), 'معتمد', 'PT-S1', 'بالنقلة (مبلغ مقطوع)', 1, t);
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,approval,supplier_snap,calc,qty_plan,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('OP-CONF', 'OF-CONF', 'جاري التنفيذ', t.slice(0, 10), 'معتمد', 'PT-S1', 'بالنقلة (مبلغ مقطوع)', 1, t);
  D.bump();

  const SRC = fs.readFileSync(path.join(__dirname, '..', 'quotes.js'), 'utf8');
  const _iGate = SRC.indexOf("require('./pricegate').acceptBlocked(f");
  const _iPull = SRC.indexOf('SELECT * FROM operations WHERE offer=? AND supplier_snap=?');
  ok('البوابة موجودة جوه doAccept وقبل السحب', _iGate > -1 && _iPull > -1 && _iGate < _iPull, { gate: _iGate, pull: _iPull });

  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٤:٠٣م): **UJ-DEP-17 هي القاعدة اللي تكسب** — القبول نفسه يترفض لو سعر
  // العميل مش معتمد. وبوابـة ٢٦٧٥ تفضل شغالة كبوابة مستقلة على **ترحيل أسعار المورد** لو القبول عدّى.
  console.log('== سعر مش معتمد: القبول يترفض (UJ-DEP-17) والسحب مقفول ==');
  const before = D.db.prepare('SELECT s_rate, c_rate FROM operations WHERE code=?').get('OP-NOCONF');
  ok('قبل: النقلة مالهاش أسعار', !before.s_rate && !before.c_rate, JSON.stringify(before));
  // بننده الدالة الداخلية من خلال مسار القبول: نستخدم set/one الحقيقيين عبر quotes.pull? — ننده doAccept مباشرة من الموديول
  const q = { code: 'Q-1', offer: 'OF-NOCONF', supplier: 'PT-S1', price: 5000, trucks: 1, status: 'replied' };
  D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,price,status,trucks,requested_at) VALUES(?,?,?,?,?,?,?)").run('Q-1', 'OF-NOCONF', 'PT-S1', 5000, 'replied', 1, t);
  D.bump();
  let out = null, err = null;
  try { out = Q._doAccept(q, D.getRow('offers', 'OF-NOCONF'), [], 'العميل', 'العميل', null); } catch (e) { err = e; }
  ok('القبول اترفض بكود بوابة السعر (UJ-DEP-17)', !!err && (Number(err.status) === 400 || /سعر العميل/.test(String(err.message))), err && (err.status + ' ' + err.message));
  const after = D.db.prepare('SELECT s_rate, c_rate FROM operations WHERE code=?').get('OP-NOCONF');
  ok('السحب **ما اتمّش**: مفيش أسعار على النقلة', !after.s_rate && !after.c_rate, JSON.stringify(after));
  // القبول اترفض قبل أي كتابة، فمفيش صف ترحيل — الشرط: صفر ترحيل وصفر كتابة أسعار
  const pullAud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='quote_accept_pull' AND code='OP-NOCONF'").get().c;
  ok('ومفيش أي ترحيل اتسجل على النقلة', Number(pullAud) === 0, pullAud);

  console.log('== سعر معتمد + مؤكَّد: القبول يعدّي والسحب يشتغل ==');
  const q2 = { code: 'Q-2', offer: 'OF-CONF', supplier: 'PT-S1', price: 5000, trucks: 1, status: 'replied' };
  D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,price,status,trucks,requested_at) VALUES(?,?,?,?,?,?,?)").run('Q-2', 'OF-CONF', 'PT-S1', 5000, 'replied', 1, t);
  D.bump();
  // موافقة مدير الحساب على سعر العرض (بوابة UJ-DEP-17) قبل القبول
  try { require('../priceapprove').approve('OF-CONF', { username: 'mgr', name: 'مدير الحساب' }, 'موافقة اختبار'); } catch (e) { console.log('  (approve: ' + e.message + ')'); }
  let out2 = null, err2 = null;
  try { out2 = Q._doAccept(q2, D.getRow('offers', 'OF-CONF'), [], 'العميل', 'العميل', null); } catch (e) { err2 = e; }
  ok('القبول عدّى', !err2 && !!out2, err2 && err2.message);
  const done2 = D.db.prepare('SELECT s_rate, c_rate FROM operations WHERE code=?').get('OP-CONF');
  ok('والسحب اتمّ (الأسعار نزلت على النقلة)', !!(done2.s_rate || done2.c_rate), JSON.stringify(done2));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
