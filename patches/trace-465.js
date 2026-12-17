'use strict';
/**
 * trace-465.js — بند 465 (الفاتورة الإلكترونية ETA، وضع sandbox): مرآة مستقلة عن db.js
 * (قيد envguard.js: مفيش اختبار فعلي لأي موديول معتمد على db.js في الساندبوكس ده).
 *
 * الدوال تحت نسخة طبق الأصل من المنطق الحقيقي في invoices.js (etaSettings / etaBuyerFromParty /
 * etaLinesFromInvoiceLines / buildEtaDocument / بوابة الإرسال الحي في etaProcessInvoice)، من غير أي
 * اعتماد على db أو settings الحقيقية — تتحقق إن المنطق سليم قبل ما يتجرب على test.diziel.app.
 *
 * التشغيل: node patches/trace-465.js
 */
const assert = require('node:assert');
const ETA = require('../eta-invoice-service');

// ---------- نسخة طبق الأصل من invoices.js ----------
function etaSettings(raw) {
  return {
    eta_enabled: raw.eta_enabled === true,
    mode: String(raw.ETA_MODE || 'off').toLowerCase(),
    dryRun: raw.ETA_DRY_RUN !== false,
    liveConfirmed: raw.ETA_LIVE_SEND_CONFIRMED === true,
  };
}
function etaBuyerFromParty(party, inv) {
  const taxClass = String((party && party.tax_class) || '').trim();
  const type = taxClass === 'فرد' ? 'P' : 'B';
  const id = party && party.tax_no ? String(party.tax_no) : undefined;
  return { type, id, name: (party && party.name) || inv.party_name || undefined };
}
const N = (x) => (x == null || x === '' ? 0 : Number(x) || 0);
function etaLinesFromInvoiceLines(lines, inv) {
  const base = String(inv.vat_base || '').trim().toLowerCase();
  const rate = N(inv.vat_rate);
  return (lines || []).map((l) => {
    const hasQty = l.qty != null && N(l.qty) > 0;
    const quantity = hasQty ? N(l.qty) : 1;
    const unitPrice = hasQty ? N(l.unit_price) : N(l.line_total);
    const isCommissionLine = base === 'commission' && /عمولة ديزل/.test(String(l.description || ''));
    const lineTaxRate = (base === 'total') ? rate : (isCommissionLine ? rate : 0);
    return {
      description: String(l.description || '').slice(0, 500), itemType: 'EGS',
      itemCode: 'DZL-' + String(inv.service_code || 'FRT').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20) || 'DZL-FRT',
      unitType: 'EA', quantity, unitPrice, taxRate: lineTaxRate, taxType: 'T1',
    };
  });
}
function buildEtaDocument(inv, lines, party, s) {
  const seller = { trn: s.ETA_SELLER_TRN || '', name: s.ETA_SELLER_NAME || s.company_name || '', branchId: s.ETA_SELLER_BRANCH_ID || '0', activityCode: s.ETA_ACTIVITY_CODE || '', address: s.ETA_SELLER_ADDRESS || {} };
  return ETA.buildInvoice({ internalId: inv.invoice_no, issuedAt: inv.issue_date, seller, buyer: etaBuyerFromParty(party, inv), lines: etaLinesFromInvoiceLines(lines, inv), currency: inv.currency || 'EGP' });
}
function gate(es) {
  const wantsLive = es.mode === 'live';
  const canGoLive = wantsLive && es.liveConfirmed && !es.dryRun;
  return { effectiveMode: canGoLive ? 'live' : 'sandbox', canGoLive };
}

// ---------- بيانات تجربة ----------
const S_BASE = { ETA_SELLER_TRN: '762692901', ETA_SELLER_NAME: 'الشبكة العنكبوتية للنقل البري', ETA_SELLER_BRANCH_ID: '0', ETA_ACTIVITY_CODE: '4923', ETA_SELLER_ADDRESS: { governate: 'القاهرة', regionCity: 'المعادي', street: 'شارع ١', buildingNumber: '١' }, company_name: 'ديزل' };
const PARTY_CO = { code: 'C-1', name: 'شركة العميل', tax_no: '202020202', tax_class: 'شركة' };
const PARTY_IND = { code: 'C-2', name: 'عميل فرد', tax_no: null, tax_class: 'فرد' };

// 1) القفل الرئيسي: eta_enabled=false → مفيش أي بناء (بيتحقق في invoices.js نفسها قبل ما توصل هنا؛ هنا بس بنتأكد من دالة etaSettings)
{
  const es = etaSettings({});
  assert.equal(es.eta_enabled, false);
  assert.equal(es.dryRun, true);   // الافتراضي dry-run=true حتى لو eta_enabled لسه false
  console.log('✓ 1) eta_enabled افتراضيًا false، dryRun افتراضيًا true');
}

// 2) فاتورة عادية — وعاء total (ضريبة على الإجمالي)
{
  const inv = { invoice_no: 'INV-2026-000123', issue_date: '2026-12-01', currency: 'جنيه', vat_rate: 0.14, vat_base: 'total', service_code: 'trip_lump', party_name: 'شركة العميل' };
  const lines = [
    { description: 'قيمة النقل (الإجمالي المحسوب على النقلة)', qty: null, unit: null, unit_price: null, line_total: 30000 },
    { description: 'رسوم إدارية 3', qty: null, unit: null, unit_price: null, line_total: 900 },
  ];
  const doc = buildEtaDocument(inv, lines, PARTY_CO, S_BASE);
  assert.equal(doc.invoiceLines.length, 2);
  assert.equal(doc.totalSalesAmount, 30900);
  assert.equal(doc.netAmount, 30900);
  // ضريبة كل سطر 14% لأن الوعاء total
  const expectTax = Math.round((30900 * 0.14) * 100000) / 100000;
  assert.ok(Math.abs(doc.taxTotals[0].amount - expectTax) < 0.01, 'مجموع الضريبة لازم يطابق 14% من 30900');
  assert.equal(doc.receiver.type, 'B');
  assert.equal(doc.receiver.id, '202020202');
  const es = etaSettings({ eta_enabled: true, ETA_MODE: 'off', ETA_DRY_RUN: true, ETA_LIVE_SEND_CONFIRMED: false });
  const g = gate(es);
  assert.equal(g.effectiveMode, 'sandbox');
  assert.equal(g.canGoLive, false);
  console.log('✓ 2) فاتورة عادية (وعاء total): مستند ETA سليم + ضريبة كل البنود 14% + gate=sandbox');
}

// 3) فاتورة بوعاء commission — الضريبة على سطر العمولة بس
{
  const inv = { invoice_no: 'INV-2026-000124', issue_date: '2026-12-02', currency: 'جنيه', vat_rate: 0.14, vat_base: 'commission', service_code: 'brokerage', party_name: 'شركة العميل' };
  const lines = [
    { description: 'قيمة النقل (الإجمالي المحسوب على النقلة)', qty: null, unit: null, unit_price: null, line_total: 30000 },
    { description: 'عمولة ديزل', qty: null, unit: null, unit_price: null, line_total: 2100 },
  ];
  const doc = buildEtaDocument(inv, lines, PARTY_CO, S_BASE);
  assert.equal(doc.invoiceLines[0].taxRate, 0, 'سطر النقل لازم ضريبته صفر في وعاء العمولة');
  assert.equal(doc.invoiceLines[1].taxRate, 0.14, 'سطر العمولة لازم ضريبته 14%');
  const expectTax = Math.round((2100 * 0.14) * 100000) / 100000;
  assert.ok(Math.abs(doc.taxTotals[0].amount - expectTax) < 0.01);
  console.log('✓ 3) فاتورة بوعاء commission: الضريبة على سطر العمولة بس، والباقي صفر');
}

// 4) فاتورة معفاة (exempt) أو وعاء غير محدد (undetermined) — صفر ضريبة في الحالتين
{
  for (const base of ['exempt', 'undetermined', '']) {
    const inv = { invoice_no: 'INV-2026-000125', issue_date: '2026-12-02', currency: 'جنيه', vat_rate: 0.14, vat_base: base, service_code: 'trip_lump', party_name: 'شركة العميل' };
    const lines = [{ description: 'قيمة النقل', qty: null, unit: null, unit_price: null, line_total: 10000 }];
    const doc = buildEtaDocument(inv, lines, PARTY_CO, S_BASE);
    assert.equal(doc.taxTotals.length, 0, 'وعاء ' + base + ': مفيش ضريبة خالص');
    assert.equal(doc.invoiceLines[0].taxRate, 0);
  }
  console.log('✓ 4) فاتورة معفاة/غير محدد الوعاء: صفر ضريبة في مستند ETA (يطابق vat_amount=0 على الفاتورة الحقيقية)');
}

// 5) عميل فرد (tax_class=فرد) — النوع P ومفيش tax_no
{
  const inv = { invoice_no: 'INV-2026-000126', issue_date: '2026-12-03', currency: 'جنيه', vat_rate: 0.14, vat_base: 'total', service_code: 'trip_lump', party_name: 'عميل فرد' };
  const lines = [{ description: 'قيمة النقل', qty: 1, unit: 'رحلة', unit_price: 5000, line_total: 5000 }];
  const doc = buildEtaDocument(inv, lines, PARTY_IND, S_BASE);
  assert.equal(doc.receiver.type, 'P');
  assert.equal(doc.receiver.id, undefined);
  assert.equal(doc.invoiceLines[0].quantity, 1);
  assert.equal(doc.invoiceLines[0].unitPrice, 5000);
  console.log('✓ 5) عميل فرد: النوع P، ومفيش رقم ضريبي لو مش مسجل');
}

// 6) فاتورة "ملغاة" — دفاعي: المنطق في etaProcessInvoice الحقيقي بيتجاهلها قبل أي بناء (status==='ملغاة')
//    (النظام حاليًا مفيش فيه إلغاء فاتورة فعلي؛ الاختبار ده بيتأكد من سطر الحراسة في invoices.js نفسه عبر القراءة المباشرة)
{
  const fs = require('node:fs');
  const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'invoices.js'), 'utf8');
  assert.ok(/status \|\| ''\) === 'ملغاة'\) return \{ skipped: true, reason: 'invoice_cancelled' \}/.test(src), 'لازم فاتورة ملغاة توقف قبل أي بناء/إرسال لـETA');
  console.log('✓ 6) فاتورة ملغاة: سطر الحراسة موجود في invoices.js (توقف قبل أي بناء)');
}

// 7) بوابة الإرسال الحي: الطبقات التلاتة لازم تتظبط مع بعض، وغياب واحدة = sandbox إجباري
{
  const cases = [
    [{ eta_enabled: true, ETA_MODE: 'live', ETA_DRY_RUN: false, ETA_LIVE_SEND_CONFIRMED: true }, 'live'],
    [{ eta_enabled: true, ETA_MODE: 'live', ETA_DRY_RUN: true, ETA_LIVE_SEND_CONFIRMED: true }, 'sandbox'],   // dry_run=true بيفوز
    [{ eta_enabled: true, ETA_MODE: 'live', ETA_DRY_RUN: false, ETA_LIVE_SEND_CONFIRMED: false }, 'sandbox'], // مفيش تأكيد صريح
    [{ eta_enabled: true, ETA_MODE: 'sandbox', ETA_DRY_RUN: false, ETA_LIVE_SEND_CONFIRMED: true }, 'sandbox'], // الوضع نفسه مش live
    [{ eta_enabled: true, ETA_MODE: 'off', ETA_DRY_RUN: false, ETA_LIVE_SEND_CONFIRMED: true }, 'sandbox'],   // off بردو بيترجم sandbox طول ما eta_enabled=true
  ];
  for (const [raw, expect] of cases) {
    const es = etaSettings(raw);
    const g = gate(es);
    assert.equal(g.effectiveMode, expect, JSON.stringify(raw));
  }
  console.log('✓ 7) بوابة الإرسال الحي: لازم الـ3 أقفال يتظبطوا مع بعض، وأي قفل ناقص = sandbox إجباري');
}

// 8) sandbox submit فعليًا من غير شبكة (عبر الموديول الحقيقي نفسه) — يتأكد من التكامل الكامل
{
  const inv = { invoice_no: 'INV-2026-000127', issue_date: '2026-12-04', currency: 'جنيه', vat_rate: 0.14, vat_base: 'total', service_code: 'trip_lump', party_name: 'شركة العميل' };
  const lines = [{ description: 'قيمة النقل', qty: 1, unit: 'رحلة', unit_price: 20000, line_total: 20000 }];
  const doc = buildEtaDocument(inv, lines, PARTY_CO, S_BASE);
  const service = ETA.createService(Object.assign({}, S_BASE, { ETA_MODE: 'sandbox' }));
  service.submit(doc).then((r) => {
    assert.equal(r.mode, 'sandbox');
    assert.ok(r.submissionId.startsWith('SBX-'));
    assert.equal(r.acceptedDocuments[0].internalId, 'INV-2026-000127');
    console.log('✓ 8) sandbox submit فعلي عبر الموديول الحقيقي: مرفوض شبكيًا تمامًا، رد محاكاة سليم');
    console.log('trace-465: ALL OK');
  }).catch((e) => { console.error('trace-465 FAILED (8):', e); process.exitCode = 1; });
}
