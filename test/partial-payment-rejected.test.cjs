'use strict';
// test/partial-payment-rejected.test.cjs — بند PARTIAL-PAYMENT-REJECTED (بند ٢٩٢) — كوميت f34f888.
// القرار: الدفعة الجزئية تتقبل (المدفوع يتسجل تحصيل، الباقي يفضل مستحق)، والزيادة عن المستحق تفضل مرفوضة.
// التيست بيقيس الحدود التلاتة: ٤٠٠ من ١٠٠٠ (جزئي) · ١٠٠٠ بالظبط (كامل) · ١١٠٠ (زيادة).
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-partial-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec("CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, c_cur TEXT, delivery_date TEXT, start_date TEXT, offer TEXT, is_test INTEGER DEFAULT 0); CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, is_test INTEGER DEFAULT 0);");
db.prepare("INSERT INTO offers(code,client,is_test) VALUES('OF-1','C-1',0)").run();
for (const c of ['OP-1', 'OP-2', 'OP-3']) db.prepare("INSERT INTO operations(code,status,c_cur,offer,is_test) VALUES(?,'تم التسليم','EGP','OF-1',0)").run(c);
const ledger = []; const audits = [];
const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('../db', { db, now: () => '2026-12-25T09:00:00Z', audit: (u, a, e, c, d) => audits.push({ u, a, c, d }), bump: () => {}, tx: (fn) => fn(), insert: (tbl, row) => { ledger.push(Object.assign({ tbl }, row)); return 'LED-' + ledger.length; }, getSettings: () => ({}), noTest: () => '', hasTestCol: () => true, testFilterOn: () => true, isTestEnv: () => false, TEST_FILTER_SQL: "CAST(ifnull(is_test,'0') AS INTEGER)=0" });
stub('../compute', { computeAll: () => ({ maps: { ops: new Map(['OP-1', 'OP-2', 'OP-3'].map((c) => [c, { code: c, crem: 1000, cinv: 1000, camt: 1000, cst: '' }])) }, R: { operations: [] } }), curOf: (c) => String(c || 'جنيه') });
stub('../extras', {});
stub('../ownerconfirm', () => ({ evaluate: () => ({ needed: false }), isConfirmed: () => false, request: () => {} }));
stub('../moneyroles', { TRANSFER_APPROVE: ['admin', 'accountant'] });
const PT = require('../paytransfer'); PT.ensure();
const mk = (amount, op) => db.prepare('INSERT INTO client_transfers(operation,party,amount,cur,channel,ref_no,transfer_ref,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(op, 'C-1', amount, 'EGP', 'تحويل بنكي', 'REF-' + amount + op, 'TR-' + amount + op, 'مستني تأكيد التحويل', 'client', '2026-12-25T08:00:00Z').lastInsertRowid;
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
const acc = { username: 'acc1', name: 'محاسب', role: 'accountant' };

// ١) جزئي: ٤٠٠ من ١٠٠٠
let r1 = null, e1 = null;
try { r1 = PT.confirm(acc, mk(400, 'OP-1'), {}, bad, nf, forbid); } catch (e) { e1 = e; }
ok(e1 === null, 'الدفعة الجزئية ٤٠٠ من ١٠٠٠ اتقبلت', e1 && e1.message);
ok(r1 && r1.partial === true, 'التحويل متعلّم «جزئي»', r1 && r1.partial);
ok(r1 && Number(r1.remaining) === 600, 'الباقي = ٦٠٠ (مش صفر)', r1 && r1.remaining);
ok(r1 && Number(r1.due) === 1000 && Number(r1.paid) === 400, 'المستحق ١٠٠٠ والمدفوع ٤٠٠', r1 && [r1.due, r1.paid]);
const led1 = ledger[ledger.length - 1] || {};
ok(Number(led1.net) === 400, 'قيد الدفتر = المبلغ المدفوع (٤٠٠) مش المستحق (١٠٠٠)', led1.net);
ok(String(led1.notes || '').includes('جزئية') && String(led1.notes || '').includes('600'), 'القيد مكتوب عليه «دفعة جزئية — المتبقي ٦٠٠»', led1.notes);
const a1 = audits[audits.length - 1] || {};
ok(a1.d && a1.d.partial === true && Number(a1.d.due) === 1000 && Number(a1.d.remaining) === 600, 'التدقيق فيه partial · due · remaining', a1.d);

// ٢) كامل: ١٠٠٠ بالظبط
let r2 = null, e2 = null;
try { r2 = PT.confirm(acc, mk(1000, 'OP-2'), {}, bad, nf, forbid); } catch (e) { e2 = e; }
ok(e2 === null, 'الدفعة الكاملة ١٠٠٠ اتقبلت', e2 && e2.message);
ok(r2 && r2.partial === false && Number(r2.remaining) === 0, 'الكاملة مش جزئية والباقي صفر', r2 && [r2.partial, r2.remaining]);

// ٣) زيادة: ١١٠٠ — لسه مرفوضة
let r3 = null, e3 = null;
try { r3 = PT.confirm(acc, mk(1100, 'OP-3'), {}, bad, nf, forbid); } catch (e) { e3 = e; }
ok(e3 !== null, 'الزيادة عن المستحق (١١٠٠) مرفوضة زي الأول', e3 && e3.message);
ok(e3 && /أكبر من المستحق/.test(String(e3.message)), 'رسالة الرفض بتقول إن المبلغ أكبر من المستحق', e3 && e3.message);

console.log('\n' + pass + ' ok · ' + fail + ' bad');
process.exit(fail ? 1 : 0);
