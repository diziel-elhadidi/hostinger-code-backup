'use strict';
// PARTIAL-PAYMENT-REJECTED — بند 292 (مسار المحاسب والمراجع)
//   قرار محمد ٢٥ ديسمبر ٢٠٢٦: الدفعة الجزئية تتقبل.
//     • اللي اتدفع فعلًا بيتسجل تحصيل على النقلة.
//     • الباقي يفضل مستحق زي ما هو — مش بيتصفّر ومش بيتوزّع.
//     • الدفتر يتوازن: مدين التحصيل = المبلغ المدفوع، والباقي في حساب العميل.
//     • مفيش قاعدة تقسيط أو غرامة جديدة، ومفيش مساس بدفعة كاملة اتسجلت قبل كده.
//   السيناريو: نقلة مستحقها ١٠٠٠ · العميل حوّل ٤٠٠ · الباقي ٦٠٠.
//   node test/paytransfer-partial.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paytransfer-partial-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, c_cur TEXT, delivery_date TEXT, start_date TEXT, offer TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, is_test INTEGER DEFAULT 0);`);
db.prepare("INSERT INTO offers(code,client,is_test) VALUES('OF-1','C-1',0)").run();
for (const c of ['OP-1', 'OP-2', 'OP-3']) db.prepare("INSERT INTO operations(code,status,c_cur,offer,is_test) VALUES(?,'تم التسليم','EGP','OF-1',0)").run(c);
const ledger = []; const audits = [];
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  db, now: () => '2026-12-25T09:00:00Z', audit: (u, a, e, c, d) => audits.push({ u, a, c, d }), bump: () => {},
  tx: (fn) => fn(), insert: (tbl, row) => { ledger.push(Object.assign({ tbl }, row)); return 'LED-' + ledger.length; },
  getSettings: () => ({}), noTest: () => '', hasTestCol: () => true, testFilterOn: () => true, isTestEnv: () => false, TEST_FILTER_SQL: "CAST(ifnull(is_test,'0') AS INTEGER)=0",
});
// المستحق على النقلة من compute (١٠٠٠)
stub('../compute', { computeAll: () => ({ maps: { ops: new Map(['OP-1', 'OP-2', 'OP-3'].map((c) => [c, { code: c, crem: 1000, cinv: 1000, camt: 1000, cst: '' }])) }, R: { operations: [] } }), curOf: (c) => String(c || 'جنيه') });
stub('../extras', {});
stub('../ownerconfirm', () => ({ evaluate: () => ({ needed: false }), isConfirmed: () => false, request: () => {} }));
stub('../moneyroles', { TRANSFER_APPROVE: ['admin', 'accountant'] });

const PT = require('../paytransfer');
PT.ensure();

const PENDING = 'مستني تأكيد التحويل';
const mk = (amount, op) => db.prepare('INSERT INTO client_transfers(operation,party,amount,cur,channel,ref_no,transfer_ref,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
  .run(op || 'OP-1', 'C-1', amount, 'EGP', 'تحويل بنكي', 'REF-' + amount, 'TR-' + amount, PENDING, 'client', '2026-12-25T08:00:00Z').lastInsertRowid;

const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
const acc = { username: 'acc1', name: 'محاسب', role: 'accountant' };

// ١) الدفعة الجزئية: ٤٠٠ من ١٠٠٠
const id1 = mk(400);
let r1 = null, err1 = null;
try { r1 = PT.confirm(acc, id1, {}, bad, nf, forbid); } catch (e) { err1 = e; }
ok(err1 === null, 'PARTIAL-PAYMENT-REJECTED: الدفعة الجزئية اتقبلت (مش مرفوضة)', err1 && err1.message);
if (r1) {
  ok(r1.ok === true, 'PARTIAL-PAYMENT-REJECTED: التأكيد رجع ok');
  ok(r1.partial === true, 'PARTIAL-PAYMENT-REJECTED: التحويل متعلّم «جزئي»');
  eq(r1.due, 1000, 'PARTIAL-PAYMENT-REJECTED: المستحق على النقلة = ١٠٠٠');
  eq(r1.paid, 400, 'PARTIAL-PAYMENT-REJECTED: المدفوع فعلًا = ٤٠٠');
  eq(r1.remaining, 600, 'PARTIAL-PAYMENT-REJECTED: الباقي = ٦٠٠ (مش بيتصفّر ومش بيتوزّع)');
}
const led = ledger.find((l) => l.tbl === 'ledger');
ok(!!led, 'PARTIAL-PAYMENT-REJECTED: اتسجل قيد تحصيل في الدفتر');
if (led) {
  eq(led.net, 400, 'PARTIAL-PAYMENT-REJECTED: قيد الدفتر = المبلغ المدفوع (٤٠٠) مش المستحق (١٠٠٠)');
  ok(/دفعة جزئية/.test(String(led.notes || '')) && /600/.test(String(led.notes || '')), 'PARTIAL-PAYMENT-REJECTED: القيد مكتوب عليه إنه جزئي والمتبقي ٦٠٠', String(led.notes || '').slice(0, 80));
}
const a1 = audits.find((a) => a.a === 'client_transfer_confirm');
ok(a1 && a1.d.partial === true && a1.d.remaining === 600, 'PARTIAL-PAYMENT-REJECTED: التدقيق مسجل جزئي + المتبقي');
const row1 = db.prepare('SELECT * FROM client_transfers WHERE id=?').get(id1);
ok(row1.status === 'مدفوع' && row1.ledger_code === 'LED-1', 'PARTIAL-PAYMENT-REJECTED: التحويل بقى مدفوع ومربوط بالقيد');

// ٢) دفعة كاملة لسه شغالة زي الأول
const id2 = mk(1000, 'OP-2');
let r2 = null;
try { r2 = PT.confirm(acc, id2, {}, bad, nf, forbid); } catch (e) { r2 = null; }
ok(r2 && r2.ok === true && r2.partial === false && r2.remaining === 0, 'PARTIAL-PAYMENT-REJECTED: الدفعة الكاملة ما اتغيرتش (partial=false · الباقي صفر)');

// ٣) الزيادة عن المستحق لسه مرفوضة (القرار عن الجزئي بس)
const id3 = mk(1200, 'OP-3');
let err3 = null;
try { PT.confirm(acc, id3, {}, bad, nf, forbid); } catch (e) { err3 = e; }
ok(err3 && /أكبر من المستحق/.test(String(err3.message || '')), 'PARTIAL-PAYMENT-REJECTED: الزيادة عن المستحق مرفوضة برسالة واضحة', err3 && err3.message);

// ٤) مفيش مساس بتحويل اتقرر قبل كده
let err4 = null;
try { PT.confirm(acc, id1, {}, bad, nf, forbid); } catch (e) { err4 = e; }
// ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): نص الرسالة اتغيّر مع التحويل («فيه» ← «يوجد» في الملف). التيست بيدوّر على نص الرسالة، فاتحدّث للنص الحالي. اتصحّحت الصياغة المكسورة «تم البت يوجد بالفعل» لـ«تم البتّ فيه بالفعل» (قرار محمد: «فيه» جوه الجملة مش «يوجد»).
ok(err4 && /تم البتّ فيه بالفعل/.test(String(err4.message || '')), 'PARTIAL-PAYMENT-REJECTED: تحويل اتقرر قبل كده مايتعدلش');

// ٥) الدفتر متوازن: مجموع اللي اتسجل = ٤٠٠ + ١٠٠٠ (مفيش مبلغ وهمي)
eq(ledger.filter((l) => l.tbl === 'ledger').reduce((s, l) => s + Number(l.net || 0), 0), 1400, 'PARTIAL-PAYMENT-REJECTED: إجمالي القيود = ٤٠٠ + ١٠٠٠ (مفيش تصفير للباقي ولا مضاعفة)');

console.log(fails ? `\n${fails} فشل` : '\nPARTIAL-PAYMENT-REJECTED: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
