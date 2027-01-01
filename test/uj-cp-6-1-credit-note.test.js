'use strict';
// ============================================================================
// test/uj-cp-6-1-credit-note.test.js — UJ-CP-6.1 إشعار دائن للعميل
//   مستند مرقّم (CN-YYYY-NNNN): بيصدر، بيتقرا، بيتلغي بالبطلان (مش الحذف)، والقيد في الدفتر
//   مشتق منه ومرجعه رقم الإشعار، والضريبة بتخصم من المستحق. وبيانات التيست مابتدخلش.
//   الدليل: على release 5cb92cf480 مفيش creditnotes.js ولا قيود إشعار دائن.
//   node test/uj-cp-6-1-credit-note.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
let TESTENV = false;
const D = {
  db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getRow: () => null,
  getSettings: () => ({}), tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
  TEST_FILTER_SQL: "CAST(ifnull(is_test,'0') AS INTEGER)=0", isTestEnv: () => TESTENV, testFilterOn: () => true, hasTestCol: () => true, noTest: () => '',
  // RAW-INSERT-USES-SAME-FLAG (١ يناير ٢٠٢٧): creditnotes بقى بيوسم بـD.isTestStamp() — نفس قاعدة D.insert
  // (علامة صاحب العملية، وإلا البيئة). الـstub لازم يوفّرها، وإلا الوسم بيرجع ٠ بصمت.
  isTestStamp: () => (TESTENV ? 1 : 0),
};
const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('../db', D);
const MEV = { rows: [], record: (o) => MEV.rows.push(o) };
stub('../moneyevents', MEV);
stub('../compute', {
  BASE: 'جنيه', curOf: (c) => c || 'جنيه', N: (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v,
  round2: (v) => Math.round((+v) * 100) / 100, blank: (v) => v == null || v === '', todayISO: () => '2026-12-22',
  // UJ-CP-6.1: compute بيدخل الإشعارات الدائنة في عرض الدفتر (creditNoteLedgerRows) — الموك بيعمل نفس الشي من الجدول
  computeAll: () => ({ R: { operations: [], offers: [], custody: [], tax_payments: [], expenses: [], parties: [], ledger: (() => { try { return db.prepare("SELECT code, party, currency, issue_date, subtotal, vat_amount, total FROM credit_notes WHERE COALESCE(status,'')<>'ملغاة' AND (" + (TESTENV ? '1=1' : "CAST(ifnull(is_test,'0') AS INTEGER)=0") + ") ").all().map((n) => ({ code: n.code, date: n.issue_date, type: 'فاتورة عميل', party: n.party, operation: null, net: -n.subtotal, vat: -n.vat_amount, total: -n.total, cur: n.currency || 'جنيه', payment: 0, review: 'معتمد', _void: false, void: null, _credit_note: n.code })); } catch (e) { return []; } })() }, maps: { par: new Map([['CL-1', { name: 'شركة النور' }]]), ops: new Map() }, today: '2026-12-22', S: { vat_rate: 14, wht_client_rate: 1, wht_supplier_rate: 1 } }),
  dropTest: (r) => r,
});

let CN, J, T;
try { CN = require(process.env.CREDITNOTES_JS || '../creditnotes'); } catch (e) { console.log('✗ تحميل creditnotes فشل: ' + e.message); process.exit(1); }
try { J = require(process.env.JOURNAL_JS || '../journal'); } catch (e) { console.log('✗ تحميل journal فشل: ' + e.message); process.exit(1); }
try { T = require(process.env.TAX_JS || '../tax'); } catch (e) { console.log('✗ تحميل tax فشل: ' + e.message); process.exit(1); }

db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT)");
db.prepare("INSERT INTO parties(code,name) VALUES('CL-1','شركة النور')").run();
CN.ensure();

const u = { username: 'acc1', role: 'accountant' };

// ١) الإصدار: ترقيم + حساب الضريبة
const n1 = CN.create({ party: 'CL-1', subtotal: 1000, vat_rate: 14, issue_date: '2026-12-20', reason: 'خصم كمية ناقصة', invoice_no: 'INV-9' }, u);
ok(/^CN-2026-0001$/.test(n1.code), '١) رقم الإشعار CN-2026-0001', n1.code);
ok(n1.subtotal === 1000 && n1.vat_amount === 140 && n1.total === 1140, '١) ١٠٠٠ + ١٤٪ = ١١٤٠', JSON.stringify({ s: n1.subtotal, v: n1.vat_amount, t: n1.total }));
ok(n1.party_name === 'شركة النور' && n1.status === 'صادرة', '١) اسم العميل والحالة');
ok(MEV.rows.some((r) => r.kind === 'credit_note' && r.amount === 1140 && r.ref === n1.code), '١) حدث فلوس credit_note متسجل بنفس المرجع');

const n2 = CN.create({ party: 'CL-1', subtotal: 500, vat_rate: 0, issue_date: '2026-12-21' }, u);
ok(n2.code === 'CN-2026-0002' && n2.total === 500, '١) الترقيم بيكمل والضريبة صفر مسموحة', JSON.stringify({ c: n2.code, t: n2.total }));

// ٢) القراءة والقوايم
{ const l = CN.list({});
  ok(l.count === 2 && l.totals.total === 1640, '٢) القايمة فيها ٢ وإجمالي ١٦٤٠', JSON.stringify(l.totals));
  ok(CN.list({ party: 'CL-1', from: '2026-12-21' }).count === 1, '٢) فلتر طرف وفترة');
  ok(CN.view(n1.code).invoice_no === 'INV-9', '٢) مرجع الفاتورة الأصلية محفوظ'); }

// ٣) القيد في الدفتر مشتق من المستند ومرجعه رقمه
{ const all = J.build({});
  const e = all.filter((x) => x.kind === J.KIND.cn);
  ok(e.length === 2, '٣) قيد لكل إشعار', String(e.length));
  const e1 = e.find((x) => x.ref === n1.code);
  ok(!!e1 && e1.date === '2026-12-20', '٣) القيد بتاريخ الإشعار ومربوط برقمه', e1 && e1.date);
  const deb = e1.lines.reduce((a, l) => a + l.debit, 0), cre = e1.lines.reduce((a, l) => a + l.credit, 0);
  ok(deb === 1140 && cre === 1140, '٣) القيد متوازن ١١٤٠', JSON.stringify({ deb, cre }));
  ok(e1.lines.some((l) => l.account === J.ACC.rev && l.debit === 1000) && e1.lines.some((l) => l.account === J.ACC.vat && l.debit === 140) && e1.lines.some((l) => String(l.account).indexOf('العملاء') === 0 && l.credit === 1140), '٣) إيراد + ضريبة مدين / عميل دائن', JSON.stringify(e1.lines)); }

// ٤) الضريبة بتخصم من المستحق
// ٤) الضريبة بتخصم من المستحق — الفحص على القيمة والمرجع والطرف، مش على الوسم
{ const a = T.account(null);
  const cnRows = a.items.filter((x) => x.ref === n1.code);
  ok(cnRows.length === 1 && cnRows[0].vat === -140 && cnRows[0].party === 'CL-1', '٤) ضريبة سالبة ١٤٠ في حساب الضريبة', JSON.stringify(cnRows.map((x) => ({ ref: x.ref, vat: x.vat, party: x.party }))));
  ok(a.totals.vat === -140, '٤) إجمالي ضريبة الفترة اتخصم', String(a.totals.vat));
  const srcC = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
  const srcJ = fs.readFileSync(path.join(__dirname, '..', 'journal.js'), 'utf8');
  ok(/function creditNoteLedgerRows\(/.test(srcC) && /_credit_note: n\.code/.test(srcC), '٤) compute.js بيدخل الإشعارات في عرض الدفتر بوسم _credit_note');
  ok(/if \(r\._credit_note\) continue;/.test(srcJ), '٤) journal.js بيتخطى السطور دي — مفيش حساب مرتين'); }

// ٥) الإلغاء = بطلان بسبب، والقيد بيسقط
{ let thrown = null; try { CN.voidNote(n1.code, { reason: 'اتعمل بالغلط' }, u); } catch (e) { thrown = e; }
  ok(!thrown, '٥) الإلغاء نجح', thrown && thrown.message);
  ok(CN.view(n1.code).status === 'ملغاة' && CN.view(n1.code).void_reason === 'اتعمل بالغلط', '٥) الحالة والسبب متسجلين');
  ok(MEV.rows.some((r) => r.kind === 'credit_note_void' && r.ref === n1.code), '٥) حدث الإلغاء متسجل');
  const e = J.build({}).filter((x) => x.kind === J.KIND.cn);
  ok(e.length === 1 && e[0].ref === n2.code, '٥) قيد الإشعار الملغى خرج من الدفتر', JSON.stringify(e.map((x) => x.ref)));
  const a = T.account(null);
  ok(a.totals.vat === 0, '٥) الضريبة السالبة اختفت مع الإلغاء', String(a.totals.vat));
  ok(CN.view(n1.code) !== null, '٥) المستند لسه موجود (بطلان مش حذف)'); }

// ٦) التحقق من المدخلات
{ const bad = (inp, label) => { let t2 = null; try { CN.create(inp, u); } catch (e) { t2 = e; } ok(!!t2 && t2.status === 400, label, t2 && t2.message); };
  bad({ party: '', subtotal: 100 }, '٦) من غير عميل بيترفض');
  bad({ party: 'CL-1', subtotal: 0 }, '٦) مبلغ صفر بيترفض');
  bad({ party: 'CL-1', subtotal: 100, vat_rate: 120 }, '٦) نسبة ضريبة غلط بترفض');
  let t3 = null; try { CN.voidNote('CN-NOPE', { reason: 'سبب' }, u); } catch (e) { t3 = e; }
  ok(!!t3 && t3.status === 404, '٦) إشعار مش موجود = 404'); }

// ٧) بيانات الاختبار مابتدخلش الدفتر ولا الضريبة
{ TESTENV = true; const nt = CN.create({ party: 'CL-1', subtotal: 900, vat_rate: 14, issue_date: '2026-12-22' }, u); TESTENV = false;
  ok(nt.is_test === 1, '٧) إشعار بيئة التيست متوسم');
  ok(!J.build({}).some((x) => x.ref === nt.code), '٧) مش في الدفتر');
  ok(!T.account(null).items.some((x) => x.ref === nt.code), '٧) مش في حساب الضريبة'); }

// ٨) الراوت والصلاحيات
{ const src = fs.readFileSync(process.env.CREDITNOTES_JS || path.join(__dirname, '..', 'creditnotes.js'), 'utf8');
  ok(/p\[0\] !== 'credit-notes'/.test(src), '٨) راوت /api/credit-notes موجود');
  ok(/TEST_FILTER_SQL/.test(src), '٨) القراءات بتفلتر بمفتاح TEST_FILTER_SQL');
  const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/credit-notes' \? EXT_CN/.test(srv), '٨) الراوت موزّع في server.js'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
