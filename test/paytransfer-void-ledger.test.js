'use strict';
// ١ يناير ٢٠٢٧ — عيب فلوس (مراجعة كلود): `client_transfers.ledger_code` كان مخزّن ومحدش بيستخدمه،
//   ومفيش أي مسار «إلغاء تحويل مؤكد». يعني تحويل اتأكد غلط يفضل محسوب تحصيل للأبد.
// التيست بيثبت: التحويل المؤكد ⇒ إلغاؤه ⇒ القيد بيتلغي، رصيد الطرف على الدفتر يرجع بالظبط زي قبل التحويل،
//   المبلغ المحجوز على رقم التحصيل بيترجع، وإلغاء تحويل مش مؤكد/مش مربوط/قيده متمسوح بيترفض.
// قاعدة حقيقية (sqlite) + stubs للوحدات اللي بتحسب المستحق — نفس أسلوب test/paytransfer-partial.
// node test/paytransfer-void-ledger.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paytransfer-void-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, c_cur TEXT, delivery_date TEXT, start_date TEXT, offer TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, type TEXT, party TEXT, operation TEXT, net REAL, currency TEXT, void TEXT, notes TEXT, review TEXT, source_ref TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE client_transfers (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, party TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP',
  channel TEXT NOT NULL, ref_no TEXT NOT NULL, transfer_ref TEXT NOT NULL, status TEXT NOT NULL, note TEXT,
  receipt_name TEXT, receipt_mime TEXT, receipt_size INTEGER, receipt_stored TEXT,
  created_by TEXT, created_at TEXT NOT NULL, decided_by TEXT, decided_at TEXT, decision_note TEXT, ledger_code TEXT);
`);
db.prepare("INSERT INTO offers(code,client,is_test) VALUES('OF-1','C-1',0)").run();
for (const c of ['OP-1', 'OP-2', 'OP-3']) db.prepare("INSERT INTO operations(code,status,c_cur,offer,is_test) VALUES(?,'تم التسليم','EGP','OF-1',0)").run(c);
const audits = []; let seq = 0;
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  db, now: () => '2027-01-01T05:00:00Z', audit: (u, a, e, c, d) => audits.push({ u, a, e, c, d }), bump: () => {},
  tx: (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  insert: (tbl, row) => { const code = 'LED-' + (++seq); db.prepare('INSERT INTO ledger(code,date,type,party,operation,net,currency,void,notes,review,source_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(code, row.date || '2027-01-01', row.type, row.party, row.operation || null, row.net, row.currency, null, row.notes || null, row.review || 'معتمد', row.source_ref || null); return code; },
  getSettings: () => ({}), noTest: () => '', hasTestCol: () => true, testFilterOn: () => true, isTestEnv: () => false, TEST_FILTER_SQL: "CAST(ifnull(is_test,'0') AS INTEGER)=0",
});
stub('../compute', { computeAll: () => ({ maps: { ops: new Map(['OP-1', 'OP-2', 'OP-3'].map((c) => [c, { code: c, crem: 1000, cinv: 1000, camt: 1000, cst: '' }])) }, R: { operations: [] } }), curOf: (c) => String(c || 'EGP') });
stub('../extras', {});
stub('../ownerconfirm', () => ({ evaluate: () => ({ needed: false }), isConfirmed: () => false, request: () => {} }));
stub('../moneyroles', { TRANSFER_APPROVE: ['admin', 'accountant'], APPROVE: ['admin', 'accountant'], TRANSFER_SEE: ['admin', 'accountant'], VOID: ['admin', 'accountant'] });

const PT = require('../paytransfer');
PT.ensure();

const PENDING = 'مستني تأكيد التحويل';
const mk = (amount, op, extra) => {
  const e = extra || {};
  return Number(db.prepare('INSERT INTO client_transfers(operation,party,amount,cur,channel,ref_no,transfer_ref,status,created_by,created_at,pay_number_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(op || 'OP-1', 'C-1', amount, 'EGP', 'تحويل بنكي', 'REF-' + amount, 'TR-' + amount, PENDING, 'client', '2027-01-01T04:00:00Z', e.pay_number_id == null ? null : e.pay_number_id).lastInsertRowid);
};
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
const acc = { username: 'acc1', name: 'محاسب', role: 'accountant' };
// رصيد الطرف على الدفتر = مجموع التحصيلات المعتمدة غير الملغية (نفس قاعدة الكشف)
const balance = () => Math.round((db.prepare("SELECT COALESCE(SUM(net),0) s FROM ledger WHERE party='C-1' AND type='تحصيل من عميل' AND COALESCE(review,'')='معتمد' AND COALESCE(void,'')<>'نعم'").get().s || 0) * 100) / 100;
const led = (code) => db.prepare('SELECT * FROM ledger WHERE code=?').get(code);
const voidMarks = (n) => (String(n || '').match(/— ملغى: /g) || []).length;

// رقم تحصيل عليه استخدام محجوز
db.prepare("INSERT INTO pay_transfer_accounts(channel,active,used_today,used_today_date,used_month,used_month_key) VALUES('تحويل بنكي',1,1000,'2027-01-01',1000,'2027-01')").run();

// ===== ١) تحويل مؤكد = قيد حي =====
console.log('== ١) التحويل المؤكد ==');
const base = balance();
const id1 = mk(1000, 'OP-1', { pay_number_id: 1 });
const c1 = PT.confirm(acc, id1, {}, bad, nf, () => {});
const row1 = db.prepare('SELECT * FROM client_transfers WHERE id=?').get(id1);
ok(row1.status === 'مدفوع', 'التحويل بقى «مدفوع»', row1.status);
ok(!!row1.ledger_code && !!led(row1.ledger_code), 'والتأكيد كتب قيد ومربوط بكوده', row1.ledger_code);
ok(balance() === base + 1000, 'رصيد الطرف زاد ١٠٠٠ على الدفتر', base + ' → ' + balance());
ok(Number(db.prepare('SELECT used_today u FROM pay_transfer_accounts WHERE id=1').get().u) === 1000, 'الرقم محجوز بـ١٠٠٠');

// ===== ٢) إلغاء التحويل المؤكد =====
console.log('== ٢) الإلغاء بيرجّع كل حاجة ==');
const v1 = PT.voidTransfer(acc, id1, { reason: 'تحويل اتحوّل على العميل الغلط' }, bad, nf);
ok(v1 && v1.ok === true && v1.status === 'ملغى', 'الإلغاء نجح والحالة «ملغى»', JSON.stringify(v1));
const row1b = db.prepare('SELECT * FROM client_transfers WHERE id=?').get(id1);
ok(row1b.status === 'ملغى', 'الحالة في القاعدة «ملغى»', row1b.status);
ok(/^إلغاء: /.test(String(row1b.decision_note || '')), 'سبب الإلغاء متسجل على التحويل', row1b.decision_note);
const l1 = led(row1.ledger_code);
ok(String(l1.void || '').trim() === 'نعم', 'القيد بقى void=«نعم»', 'void=' + l1.void);
ok(/— ملغى: /.test(String(l1.notes || '')) && /الغلط/.test(String(l1.notes || '')), 'وسبب الإلغاء اتكتب على القيد', String(l1.notes));
ok(balance() === base, 'رصيد الطرف رجع بالظبط زي قبل التحويل', base + ' → ' + balance());
ok(Number(db.prepare('SELECT used_today u FROM pay_transfer_accounts WHERE id=1').get().u) === 0, 'المبلغ المحجوز على الرقم اتحرر (٠)');
ok(audits.some((a) => a.a === 'client_transfer_void' && String(a.d.ledger || '') === String(row1.ledger_code)), 'سطر تدقيق فيه كود القيد');

// ===== ٣) إلغاء مرتين =====
console.log('== ٣) إعادة الإلغاء = لا أثر تاني ==');
const notes1 = String(led(row1.ledger_code).notes || '');
let t = null; try { PT.voidTransfer(acc, id1, { reason: 'محاولة تانية' }, bad, nf); } catch (e) { t = e; }
ok(!!t && /ملغي بالفعل/.test(t.message), 'إلغاء تاني بيترفض', t && t.message);
ok(String(led(row1.ledger_code).notes || '') === notes1 && voidMarks(led(row1.ledger_code).notes) === 1, 'ملاحظات القيد ما اتكررتش');

// ===== ٤) تحويل لسه معلّق =====
console.log('== ٤) المعلّق مش بيتلغي من هنا ==');
const id2 = mk(700, 'OP-2');
t = null; try { PT.voidTransfer(acc, id2, { reason: 'إلغاء تحويل معلق' }, bad, nf); } catch (e) { t = e; }
ok(!!t && /المؤكد بس/.test(t.message), 'التحويل المعلّق بيترفض (الرفض مساره)', t && t.message);
ok(db.prepare('SELECT status FROM client_transfers WHERE id=?').get(id2).status === PENDING, 'وحالته ما اتغيرتش');

// ===== ٥) تحويل مؤكد بلا ربط بقيد =====
console.log('== ٥) مفيش قيد = توقف ==');
const id3 = mk(300, 'OP-3');
db.prepare("UPDATE client_transfers SET status='مدفوع', ledger_code=NULL WHERE id=?").run(id3);
t = null; try { PT.voidTransfer(acc, id3, { reason: 'تحويل من غير قيد' }, bad, nf); } catch (e) { t = e; }
ok(!!t && /مش مربوط بقيد/.test(t.message), 'التحويل غير المربوط بيترفض', t && t.message);
ok(db.prepare('SELECT status FROM client_transfers WHERE id=?').get(id3).status === 'مدفوع', 'وحالته فضلت «مدفوع»');

// ===== ٦) القيد متمسوح =====
console.log('== ٦) القيد المفقود = توقف ==');
const id4 = mk(400, 'OP-1');
db.prepare("UPDATE client_transfers SET status='مدفوع', ledger_code='LG-GONE' WHERE id=?").run(id4);
t = null; try { PT.voidTransfer(acc, id4, { reason: 'قيد مش موجود خالص' }, bad, nf); } catch (e) { t = e; }
ok(!!t && /مش موجود/.test(t.message), 'الإلغاء اترفض لأن القيد مش موجود', t && t.message);
ok(db.prepare('SELECT status FROM client_transfers WHERE id=?').get(id4).status === 'مدفوع', 'والتحويل فضل مدفوع');

console.log('\nالنتيجة: ' + ((fails === 0) ? 'كل الفحوص ناجحة' : fails + ' فشل'));
process.exit(fails ? 1 : 0);
