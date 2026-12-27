'use strict';
// test/wallet-http.test.js — مسارات المحفظة: الملكية والاعتماد
//   node test/wallet-http.test.js
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec(`
CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, type TEXT);
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE gl_accounts (code TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'asset', sort INTEGER NOT NULL DEFAULT 100, created_at TEXT);
CREATE TABLE gl_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT UNIQUE, entry_date TEXT NOT NULL, memo TEXT, ref TEXT,
  source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'draft', reversal_of INTEGER, period TEXT,
  currency TEXT, total REAL NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT, posted_by TEXT, posted_at TEXT, approved_by TEXT, approved_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE gl_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0,
  account_code TEXT NOT NULL, party_code TEXT, op_code TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, note TEXT);
INSERT INTO gl_accounts(code,name,type,sort,created_at) VALUES
 ('1010','النقدية — كاش','asset',1010,'t'),('1020','النقدية — تحويل بنكي','asset',1020,'t'),
 ('1030','النقدية — إنستاباي','asset',1030,'t'),('1040','النقدية — شيك','asset',1040,'t'),
 ('1050','النقدية — محفظة إلكترونية','asset',1050,'t'),
 ('1100','العملاء','asset',1100,'t'),('1110','الموردين','liability',1110,'t'),('1130','مديونية عربيات','asset',1130,'t'),
 ('1210','وقود مدفوع مقدمًا','asset',1210,'t'),
 ('2110','أرصدة أطراف مقدمة — المحفظة الأم','liability',2110,'t'),('2111','أرصدة مقدمة — وقود','liability',2111,'t'),
 ('2112','أرصدة مقدمة — رسوم طريق','liability',2112,'t'),('2113','أرصدة مقدمة — خدمات ديزل','liability',2113,'t'),
 ('3000','إيرادات النقل','income',3000,'t'),('4000','تكلفة النقل','expense',4000,'t');
INSERT INTO parties(code,name,type) VALUES('CLI9','عميل تجريبي','عميل'),('OWN1','مالك تجريبي','مالك فرد');
`);
let T = '2026-12-27T10:00:00';
const stub = { db, now: () => T,
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (x) {} throw e; } },
  audit: () => {}, bump: () => {} };

// حقن قاعدة مؤقتة في الوحدتين بدل require('./db') الحقيقي
const Module = require('module');
const origLoad = Module._load;
Module._load = function (request, parent) {
  if (request === './db') return stub;
  return origLoad.apply(this, arguments);
};
const W = require('../wallet');
const H = require('../wallet-http');
W.use(stub, require('./_wallet-gl-fake')(db)); W.ensure();
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('CASH', 'cash', 'خزينة', 'EGP', '1010', 10, T);
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('BANK-NBE', 'bank', 'بنك مصر', 'EGP', '1020', 20, T);

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };
const money = (m) => W.r2(m / W.MINOR);
function mkErr(status) { return (msg) => { const e = new Error(msg || String(status)); e.status = status; e.code = 'HTTP_' + status; throw e; }; }
async function call(path, method, user, body) {
  const [pp, qs] = String(path).split('?');
  const p = pp.split('/').filter(Boolean);
  let out = null;
  const send = (res, status, b) => { out = { status, body: b }; return true; };
  const ctx = { req: { url: '/api/' + path }, res: {}, p, method, u: user, send,
    readBody: async () => body || {}, bad: mkErr(400), forbid: mkErr(403), nf: mkErr(404) };
  const r = H.route(ctx);
  if (r && typeof r.then === 'function') await r;
  return out;
}
const CLIENT = { id: 2, role: 'portal', party: 'CLI9', username: 'cli9' };
const OWNER = { id: 3, role: 'portal', party: 'OWN1', username: 'own1' };
const FINU = { id: 1, role: 'accountant', username: 'acc' };
const OPS = { id: 4, role: 'operations', username: 'ops' };

(async () => {
  ok(H.partyTypeOf(CLIENT) === 'client' && H.partyTypeOf(OWNER) === 'owner', 'نوع الطرف بيتقرا من نوع الحساب (عميل · مالك)');

  // شحن للعميل عشان يبقى فيه رصيد
  W.topup({ party_type: 'client', party_code: 'CLI9', amount_minor: 300000, method_code: 'CASH', created_by: 'acc', source_id: 'FT-1' });

  // ---- قراءة الطرف لمحفظته ----
  let r = await call('wallet', 'GET', CLIENT);
  ok(r.status === 200 && r.body.main_total === 3000, 'العميل بيشوف رصيده (٣٠٠٠)');
  ok(r.body.channels.length === 4 && r.body.methods.length === 6, 'القنوات ووسائل الدفع بتيجي كبيانات');
  const seeded = r.body.methods.map((m) => m.code).sort().join(',');
  ok(seeded === 'BANK,BANK-NBE,CASH,CHEQUE,EWALLET,INSTAPAY', 'الوسائل اللي البوابة شايفاها: ٥ مزروعة + بنك مصر (' + seeded + ')');
  ok(r.body.methods.every((m) => !!m.gl_code), 'كل وسيلة معروضة على البوابة ليها حساب دليل — مفيش صف ناقص');

  // ---- منع القراءة عبر الأطراف ----
  const cliAcct = W.partyAccount('client', 'CLI9', 'main', null, 'EGP');
  let denied = null;
  try { await call('wallet/statement?account_id=' + cliAcct.id, 'GET', OWNER); } catch (e) { denied = e; }
  ok(denied && denied.status === 403, 'مالك تاني ما يقدرش يفتح كشف محفظة العميل (403)');

  // ---- الموظف بيشوف الكل ----
  r = await call('wallet?party=CLI9', 'GET', OPS);
  ok(r.status === 200 && r.body.main_total === 3000, 'الموظف بيقرا محفظة أي طرف (?party=)');

  // ---- طلب شحن من الطرف ----
  r = await call('wallet/orders', 'POST', CLIENT, { kind: 'topup', amount: 500, method_code: 'BANK-NBE', method_ref: 'TRX-9' });
  ok(r.status === 200 && r.body.status === 'pending' && r.body.balance === 3000, 'طلب شحن ٥٠٠ ⇒ معلّق والرصيد ما اتحركش');
  const orderNo = r.body.order_no;

  // ---- صاحب المحفظة مايعتمدش لنفسه ----
  let noPerm = null;
  try { await call('wallet/orders/' + orderNo + '/approve', 'POST', CLIENT, {}); } catch (e) { noPerm = e; }
  ok(noPerm && noPerm.status === 403, 'العميل ما يقدرش يعتمد طلبه (403)');

  // ---- المالية تعتمد ----
  r = await call('wallet/orders/' + orderNo + '/approve', 'POST', FINU, {});
  ok(r.status === 200 && r.body.status === 'posted' && r.body.balance === 3500, 'المالية اعتمدت ⇒ الرصيد ٣٥٠٠');

  // ---- طلب سحب بدون مرجع فاتورة ----
  let noInv = null;
  try { await call('wallet/orders', 'POST', CLIENT, { kind: 'payment', amount: 100 }); } catch (e) { noInv = e; }
  ok(noInv && noInv.status === 400 && /فاتورة/.test(noInv.message), 'سحب بدون مرجع فاتورة مرفوض برسالة');

  // ---- قائمة الطلبات للمالية ----
  r = await call('wallet/orders', 'GET', FINU);
  ok(r.status === 200 && Array.isArray(r.body.orders), 'المالية بتشوف الطلبات المعلّقة');

  // ---- تحويل المالك على عربية ----
  W.topup({ party_type: 'owner', party_code: 'OWN1', amount_minor: 200000, method_code: 'CASH', created_by: 'acc', source_id: 'FT-2' });
  r = await call('wallet/transfer', 'POST', OWNER, { to_channel: 'fuel', to_truck: 'T554', amount: 500 });
  ok(r.status === 200 && r.body.amount === 500, 'المالك حوّل ٥٠٠ لعربية T554');
  const truckAcct = W.fuelAccount('T554', 'OWN1', 'EGP');
  ok(money(W.balance(truckAcct)) === 500, 'رصيد محفظة العربية ٥٠٠ بعد التحويل');

  // ---- كشف ----
  r = await call('wallet/statement?account_id=' + cliAcct.id, 'GET', CLIENT);
  ok(r.status === 200 && r.body.lines.length === 2 && r.body.closing === 3500, 'كشف العميل: سطرين ورصيد ٣٥٠٠');

  // ---- مسار مش بتاعنا ----
  const notMine = H.route({ req: { url: '/api/foo' }, res: {}, p: ['foo'], method: 'GET', u: CLIENT, send: () => true });
  ok(notMine === false, 'أي مسار مش /wallet بيرجع false (server.js يكمل عادي)');

  console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'OK ' + pass + '/' + pass));
  process.exit(fail ? 1 : 0);
})();
