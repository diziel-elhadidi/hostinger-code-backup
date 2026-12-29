'use strict';
// ============================================================================
// disputeins.js — UJ-DISP-07-1 (2026-12-20): تلف البضاعة والتأمين على سجل النزاع.
// المشكلة: سجل النزاع (incidents) فيه «قيمة المطالبة» بس — مفيش شركة التأمين ولا رقم
//   الوثيقة ولا القيمة المعلنة ولا حالة المطالبة، فمطالبة التأمين على تلف البضاعة
//   كانت بتتعاش بره النظام.
// الحل: أعمدة إضافة على incidents (NULL على الصفوف القديمة، مفيش تعبئة تقديرية)
//   + مسار واحد يسجل ويقرا مطالبة التأمين + تقرير استرداد لكل شركة تأمين.
//   مفيش أي حركة مالية تلقائية: المبالغ توثيق، والتحصيل الفعلي بيدخل دفتر الحسابات بإيد محاسب.
//   GET  /api/disputes/:code/insurance     مطالبة النزاع + القيمة المعلنة من النقلة
//   POST /api/disputes/:code/insurance     { ins_company, ins_policy_no?, declared_value?, claim_no?, claim_status, claim_amount?, note? }
//   GET  /api/disputes/insurance/report    إجماليات لكل شركة تأمين + نسبة الاسترداد
// ============================================================================
const D = require('./db');

const STATUSES = ['لا مطالبة', 'مطالبة مقدمة', 'قيد التسوية', 'مسددة', 'مرفوضة'];
const STAFF = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'fin_mgr', 'acc_mgr', 'sales', 'reviewer'];
const WRITE = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'fin_mgr', 'acc_mgr'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const num = (v) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/,/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);

const COLS = ['ins_company TEXT', 'ins_policy_no TEXT', 'ins_declared_value REAL', 'ins_claim_no TEXT', 'ins_claim_status TEXT', 'ins_claim_amount REAL', 'ins_recovered_amount REAL', 'ins_filed_at TEXT', 'ins_settled_at TEXT', 'ins_note TEXT'];
function ensure() {
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(incidents)').all().map((r) => r.name));
    for (const c of COLS) { const name = c.split(' ')[0]; if (!have.has(name)) D.db.exec('ALTER TABLE incidents ADD COLUMN ' + c); }
  } catch (e) { 
    console.error('[swallow-fixed] disputeins.js:28 — الكتابة فشلت:', e && e.message);
}
}
ensure();

function incidentOf(code) { return D.db.prepare('SELECT * FROM incidents WHERE code=?').get(String(code || '')) || null; }
function declaredFromOp(op) {
  if (!op) return null;
  try { const r = D.db.prepare('SELECT declared_value, offer FROM operations WHERE 1=1' + D.noTest('operations') + ' AND  code=?').get(String(op)); if (r && r.declared_value != null) return Number(r.declared_value); } catch (e) { }
  // UJ-ORDER-11 (٢١ ديسمبر): القيمة المعلنة اللي العميل كتبها في الطلب هي المصدر لو النقلة مفيهاش قيمة مسجلة
  try { const o = D.db.prepare('SELECT o.cargo_value FROM operations op JOIN offers o ON o.code=op.offer WHERE op.code=?').get(String(op)); return o && o.cargo_value != null ? Number(o.cargo_value) : null; } catch (e) { return null; }
}

function view(code) {
  const x = incidentOf(code); if (!x) throw nf('سجل النزاع ' + code + ' غير موجود');
  const declared_op = declaredFromOp(x.operation);
  return {
    code: x.code, date: x.date, type: x.type, title: x.title, status: x.status, operation: x.operation || null,
    claim_value: x.claim != null ? Number(x.claim) : null,
    declared_value: x.ins_declared_value != null ? Number(x.ins_declared_value) : declared_op,
    declared_from: x.ins_declared_value != null ? 'النزاع' : (declared_op != null ? 'النقلة' : null),
    insurance: {
      company: x.ins_company || null, policy_no: x.ins_policy_no || null,
      claim_no: x.ins_claim_no || null, claim_status: x.ins_claim_status || 'لا مطالبة',
      claim_amount: x.ins_claim_amount != null ? Number(x.ins_claim_amount) : null,
      recovered: x.ins_recovered_amount != null ? Number(x.ins_recovered_amount) : null,
      filed_at: x.ins_filed_at || null, settled_at: x.ins_settled_at || null, note: x.ins_note || '',
    },
  };
}

function save(code, b, u) {
  const x = incidentOf(code); if (!x) throw nf('سجل النزاع ' + code + ' غير موجود');
  const o = b || {};
  const company = clip(o.ins_company, 120);
  if (!company) throw err('اكتب اسم شركة التأمين');
  const status = clip(o.claim_status, 30) || 'لا مطالبة';
  if (!STATUSES.includes(status)) throw err('حالة مطالبة غير معروفة: ' + status + ' — المتاح: ' + STATUSES.join(' · '));
  const declared = num(o.declared_value);
  if (o.declared_value != null && o.declared_value !== '' && (!Number.isFinite(declared) || declared <= 0)) throw err('القيمة المعلنة لازم تكون رقم أكبر من صفر');
  const claimAmt = num(o.claim_amount);
  if (claimAmt != null && (!Number.isFinite(claimAmt) || claimAmt < 0)) throw err('مبلغ المطالبة غير صحيح');
  const dv = declared != null ? declared : (x.ins_declared_value != null ? Number(x.ins_declared_value) : declaredFromOp(x.operation));
  if (claimAmt != null && dv != null && claimAmt > dv + 0.01) throw err('مبلغ المطالبة (' + claimAmt + ') أكبر من القيمة المعلنة (' + dv + ')');
  const recovered = num(o.recovered_amount);
  if (recovered != null && (!Number.isFinite(recovered) || recovered < 0)) throw err('المبلغ المسترد غير صحيح');
  if (recovered != null && claimAmt != null && recovered > claimAmt + 0.01) throw err('المسترد أكبر من المطالبة');
  const filed = status === 'لا مطالبة' ? null : (clip(o.filed_at, 10) || D.now().slice(0, 10));
  const settled = (status === 'مسددة' || status === 'مرفوضة') ? (clip(o.settled_at, 10) || D.now().slice(0, 10)) : null;
  D.db.prepare(`UPDATE incidents SET ins_company=?, ins_policy_no=?, ins_declared_value=?, ins_claim_no=?, ins_claim_status=?, ins_claim_amount=?, ins_recovered_amount=?, ins_filed_at=?, ins_settled_at=?, ins_note=? WHERE code=?`)
    .run(company, clip(o.ins_policy_no, 80) || null, declared != null ? declared : (x.ins_declared_value != null ? Number(x.ins_declared_value) : declaredFromOp(x.operation)),
      clip(o.claim_no, 80) || null, status, claimAmt, recovered, filed, settled, clip(o.note, 400) || null, x.code);
  try { D.audit((u && u.username) || 'system', 'dispute_insurance', 'incidents', x.code, { company, status, claim_amount: claimAmt, declared: dv }); } catch (e) { }
  return view(x.code);
}

// تقرير الاسترداد: لكل شركة تأمين — المعلن والمطالب والمسترد ونسبة الاسترداد
function report(q) {
  const o = q || {};
  const from = clip(o.from, 10), to = clip(o.to, 10);
  const rows = D.db.prepare('SELECT * FROM incidents').all().filter((x) => {
    const d = String(x.date || '').slice(0, 10);
    return (!from || d >= from) && (!to || d <= to);
  });
  const byCo = {};
  let declared = 0, claimed = 0, recovered = 0, withIns = 0, damaged = 0, noIns = 0;
  for (const x of rows) {
    const isDamage = String(x.type || '') === 'تلف بضاعة';
    if (isDamage) damaged++;
    const dv = x.ins_declared_value != null ? Number(x.ins_declared_value) : declaredFromOp(x.operation);
    if (x.ins_company) {
      withIns++;
      const k = byCo[x.ins_company] || (byCo[x.ins_company] = { company: x.ins_company, claims: 0, declared: 0, claimed: 0, recovered: 0, open: 0 });
      k.claims++;
      k.declared = r2(k.declared + (Number(dv) || 0));
      k.claimed = r2(k.claimed + (Number(x.ins_claim_amount) || 0));
      k.recovered = r2(k.recovered + (Number(x.ins_recovered_amount) || 0));
      if (!['مسددة', 'مرفوضة', 'لا مطالبة'].includes(String(x.ins_claim_status || 'لا مطالبة'))) k.open++;
      declared = r2(declared + (Number(dv) || 0));
      claimed = r2(claimed + (Number(x.ins_claim_amount) || 0));
      recovered = r2(recovered + (Number(x.ins_recovered_amount) || 0));
    } else if (isDamage && (dv != null || x.claim != null)) noIns++;
  }
  return {
    from: from || null, to: to || null, incidents: rows.length, damaged, with_insurance: withIns, damaged_without_insurance: noIns,
    declared_total: declared, claimed_total: claimed, recovered_total: recovered,
    recovery_pct: claimed ? Math.round((recovered / claimed) * 1000) / 10 : null,
    by_company: Object.values(byCo).sort((a, b) => b.claimed - a.claimed),
    open_claims: rows.filter((x) => x.ins_company && !['مسددة', 'مرفوضة', 'لا مطالبة'].includes(String(x.ins_claim_status || 'لا مطالبة')))
      .map((x) => ({ code: x.code, company: x.ins_company, status: x.ins_claim_status, claimed: x.ins_claim_amount, filed_at: x.ins_filed_at })),
  };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'disputes') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (!STAFF.includes(u.role)) throw forbid('ملف النزاعات والتأمين للموظفين');
  if (method === 'GET' && p[1] === 'insurance' && p[2] === 'report') { send(ctx.res, 200, report(Object.fromEntries((ctx.url && ctx.url.searchParams) || []))); return true; }
  if (p[2] !== 'insurance' || !p[1]) return false;
  const code = decodeURIComponent(p[1]);
  if (method === 'GET') { send(ctx.res, 200, view(code)); return true; }
  if (method === 'POST') {
    if (!WRITE.includes(u.role)) throw forbid('تسجيل مطالبة التأمين للتشغيل والحسابات');
    send(ctx.res, 200, save(code, await readBody(ctx.req), u)); return true;
  }
  return false;
}

module.exports = { view, save, report, ensure, route, STATUSES };
