'use strict';
// ============================================================================
// test/uj-install-invoice.test.js — UJ-INSTALL-LEDGER (قرار محمد ٢٢ ديسمبر — الخيار ب)
//   فاتورة واحدة بالإجمالي وقت التعاقد + قيد لكل سداد. الإلغاء/التعديل = إشعار دائن/مدين.
//   السيناريو المطلوب: خطة ٣٠٠٠ على ٣ أقساط → فاتورة ٣٠٠٠ واحدة · سداد ١٠٠٠ → قيد ١٠٠٠ ·
//   سداد ١٠٠٠ → قيد ١٠٠٠ · مجموع القيود ٢٠٠٠ · الفاتورة + الالتزام المتبقي ١٠٠٠ = ٣٠٠٠.
//   node test/uj-install-invoice.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT, type TEXT)");
db.exec("INSERT INTO parties(code,name,type) VALUES('CL-1','شركة النور','عميل')");
let SETTINGS = {};   // الافتراضي: مفيش إعداد محفوظ → لازم يبقى invoice_on_contract
const D = {
  db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {},
  getSettings: () => SETTINGS, getRow: () => null,
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);
stub('../compute', {
  BASE: 'جنيه', curOf: (c) => c || 'جنيه',
  N: (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v,
  round2: (v) => Math.round((+v) * 100) / 100,
  blank: (v) => v == null || v === '',
  computeAll: () => ({ R: { operations: [], offers: [], custody: [], ledger: [], tax_payments: [], expenses: [], parties: [] }, maps: { par: new Map([['CL-1', { name: 'شركة النور' }]]), ops: new Map() }, today: '2026-12-22' }),
  dropTest: (r) => r,
});

let J, IN;
try { J = require(process.env.JOURNAL_JS || '../journal'); } catch (e) { console.log('✗ تحميل journal فشل: ' + e.message); process.exit(1); }
try { IN = require(process.env.INSTALLMENTS_JS || '../installments'); } catch (e) { console.log('✗ تحميل installments فشل: ' + e.message); process.exit(1); }

ok(typeof IN.ensureContractInvoice === 'function', '٠) ensureContractInvoice موجودة (على الكود القديم مش موجودة)');
ok(typeof IN.cancelPlan === 'function', '٠) cancelPlan موجودة');
if (typeof IN.ensureContractInvoice !== 'function' || typeof IN.cancelPlan !== 'function') { console.log('\nFAILED: ' + fails); process.exit(1); }

const u = { username: 'elhadidi', role: 'admin' };
const plan = IN.createPlan({ party: 'CL-1', total: 3000, count: 3, start_date: '2027-01-01', provider: 'شركة التقسيط الوطنية' }, u);
const code = plan.code;
const c1 = IN.contract(code, u);
ok(c1.invoice && c1.invoice.total === 3000, '١) عقد الالتزام أصدر فاتورة واحدة بالإجمالي ٣٠٠٠', JSON.stringify(c1.invoice && { t: c1.invoice.total, k: c1.invoice.kind }));
ok(IN.view(code).party === 'CL-1', '١) الفاتورة على العميل CL-1', IN.view(code).party);
{ const invs = IN.invoicesOf(code);
  ok(invs.length === 1 && invs[0].kind === 'فاتورة', '١) فاتورة واحدة بس في السجل', String(invs.length));
  const pr = db.prepare('SELECT provider FROM installment_invoices WHERE plan=?').get(code);
  ok(pr && /شركة التقسيط الوطنية/.test(String(pr.provider)), '١) الفاتورة مربوطة بالشركة الوسيطة', pr && pr.provider); }

// ٢) توليد العقد تاني مايكررش الفاتورة
{ const again = IN.contract(code, u);
  ok(IN.invoicesOf(code).length === 1, '٢) إعادة توليد العقد ماعملتش فاتورة تانية', String(IN.invoicesOf(code).length));
  ok(again.invoice && again.invoice.total === 3000, '٢) نفس الفاتورة رجعت (نفس contract_ref)', again.invoice && again.invoice.contract_ref); }

// ٣) سدادين ١٠٠٠ + ١٠٠٠ → قيد لكل سداد، ومجموع القيود ٢٠٠٠
{ IN.pay(code, 1, { amount: 1000, ref: 'RCP-1' }, u);
  IN.pay(code, 2, { amount: 1000, ref: 'RCP-2' }, u);
  const v = IN.view(code);
  ok(v.paid === 2000 && v.left === 1000, '٣) المدفوع ٢٠٠٠ والمتبقي ١٠٠٠', JSON.stringify({ paid: v.paid, left: v.left }));
  ok(v.invoices.length === 1 && v.invoices[0].total === 3000, '٣) الفاتورة لسه ٣٠٠٠ (ماتعدلتش بالسداد)', JSON.stringify(v.invoices.map((x) => x.total)));
  const all = J.build({});
  const invE = all.filter((e) => e.kind === J.KIND.inst_inv);
  const payE = all.filter((e) => e.kind === J.KIND.inst_pay);
  ok(invE.length === 1 && invE[0].lines.some((l) => l.debit === 3000), '٣) قيد فاتورة واحد بـ٣٠٠٠ في الدفتر', String(invE.length));
  ok(payE.length === 2, '٣) قيدين سداد', String(payE.length));
  const paySum = Math.round(payE.reduce((a, e) => a + e.lines.reduce((s2, l) => s2 + l.debit, 0), 0) * 100) / 100;
  ok(paySum === 2000, '٣) مجموع قيود السداد = ٢٠٠٠', String(paySum));
  const deb = Math.round(all.reduce((a, e) => a + e.lines.reduce((s2, l) => s2 + l.debit, 0), 0) * 100) / 100;
  const cre = Math.round(all.reduce((a, e) => a + e.lines.reduce((s2, l) => s2 + l.credit, 0), 0) * 100) / 100;
  ok(deb === cre, '٣) الدفتر متوازن', JSON.stringify({ deb, cre }));
  const clientAcc = all.reduce((a, e) => a + e.lines.filter((l) => String(l.account).indexOf('العملاء') === 0).reduce((s2, l) => s2 + l.debit - l.credit, 0), 0);
  ok(Math.round(clientAcc * 100) / 100 === 1000, '٣) رصيد العميل = الفاتورة − المسدد = ١٠٠٠', String(Math.round(clientAcc * 100) / 100));
  const invTotal = Math.round(invE[0].lines.reduce((a, l) => a + l.debit, 0) * 100) / 100;
  ok(invTotal === 3000 && paySum + Math.round(clientAcc * 100) / 100 === invTotal, '٣) الفاتورة ٣٠٠٠ = المسدد ٢٠٠٠ + المتبقي ١٠٠٠', JSON.stringify({ inv: invTotal, paid: paySum, left: Math.round(clientAcc * 100) / 100 })); }

// ٤) الوضع الافتراضي = invoice_on_contract (مفيش إعداد محفوظ)
{ ok(Object.keys(SETTINGS).length === 0, '٤) مفيش إعداد محفوظ');
  const all = J.build({});
  ok(all.some((e) => e.kind === J.KIND.inst_inv), '٤) الافتراضي بيقيّد فاتورة التعاقد من غير ما حد يظبط إعداد');
  SETTINGS = { install_ledger_mode: 'off' };
  ok(!J.build({}).some((e) => [J.KIND.inst_inv, J.KIND.inst_pay].includes(e.kind)), '٤) الإعداد off (طوارئ) بيوقف القيود');
  SETTINGS = {}; }

// ٥) الإلغاء = إشعار دائن بالمتبقي، والفاتورة الأصلية ماتتلمسش
{ const r = IN.cancelPlan(code, { reason: 'العميل ألغى التعاقد' }, u);
  ok(r.credit_note === 1000, '٥) إشعار دائن بالمتبقي ١٠٠٠', String(r.credit_note));
  const invs = IN.invoicesOf(code);
  ok(invs.length === 2 && invs[0].kind === 'فاتورة' && invs[0].total === 3000, '٥) الفاتورة الأصلية زي ما هي ٣٠٠٠', JSON.stringify(invs.map((x) => ({ k: x.kind, t: x.total }))));
  ok(invs[1].kind === 'إشعار دائن' && invs[1].total === 1000, '٥) الإشعار مستند مستقل', JSON.stringify(invs[1] && { k: invs[1].kind, t: invs[1].total }));
  ok(IN.view(code).status === 'ملغي', '٥) الخطة بقت ملغاة');
  ok(IN.invoicesOf(code).filter((x) => x.kind === 'فاتورة').length === 1, '٥) مفيش فاتورة تانية اتولدت من الإلغاء'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
