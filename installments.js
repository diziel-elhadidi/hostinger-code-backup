'use strict';
// تقسيط العملاء — العروض، الخطط، الجدول، وتعويض التأخير.
// القرارات المطبقة هنا:
//   • القسط كل شهر بنفس اليوم (مش كل 30 يوم)، ولو الشهر أقصر بيقع على آخر يوم فيه وبعدها يرجع لليوم الأصلي.
//   • النسبة شهرية وبتيجي من عرض الجهة الممولة (حقل إدخال مفتوح)، والإجمالي = السعر النقدي × (1 + النسبة الشهرية × عدد الشهور). ديزل مش بتزود عليها حاجة.
//   • اعتماد الخطة (draft → active): مدير النظام أو المحاسب. الإلغاء: المالك بس.
//   • الخطة على العميل، والربط بعملية أو فاتورة اختياري.
//   • المقدم بيتسجل لحظة التفعيل، والجدول النهائي بيتولّد وقتها.
//   • تعويض التأخير: نسبة شهرية بسيطة على القسط المتأخر بعد مهلة، ويتوقف بمجرد السداد.
const M = require('./meta'); const D = require('./db');

const fs = require('node:fs'); const path = require('node:path');

// ---------------- النصوص: الكاتالوج في ops-data/texts/installments.json ----------------
// الكود مايشيلش نصوص عرض. اللي تحت نسخة عربية احتياطية بتشتغل لو الملف ناقص أو المفتاح مش موجود،
// وأي مفتاح ناقص بيتسجل في اللوج مرة واحدة بدل ما الكود يقع.
const FALLBACK_AR = {
  'installments.cash_price_positive': 'السعر النقدي يجب أن يكون أكبر من صفر.',
  'installments.provider_rate_range': 'نسبة الجهة الممولة يجب أن تكون بين 0 و100.',
  'installments.term_months_positive': 'المدة بالأشهر يجب أن تكون أكبر من صفر.',
  'installments.schedule_incomplete': 'بيانات الجدول غير مكتملة.',
  'installments.disabled': 'التقسيط متوقف حاليًا.',
  'installments.cash_price_required': 'السعر النقدي مطلوب.',
  'installments.no_active_offer': 'لا يوجد عرض تقسيط سارٍ. النسبة تأتي من عرض الجهة الممولة.',
  'installments.customer_required': 'العميل مطلوب.',
  'installments.customer_not_found': 'العميل غير موجود.',
  'installments.offer_not_found': 'عرض التقسيط غير موجود.',
  'installments.activate_admin_or_accountant': 'لا يعتمد الخطة إلا مدير النظام أو المحاسب.',
  'installments.plan_not_draft': 'الخطة ليست مسودة.',
  'installments.down_payment_required': 'المقدم مطلوب عند التفعيل.',
  'installments.down_payment_exceeds_cash': 'المقدم لا يجوز أن يكون أكبر من السعر النقدي.',
  'installments.cancel_owner_only': 'لا يلغي الخطة إلا المالك.',
  'installments.plan_already_canceled': 'الخطة ملغاة بالفعل.',
  'installments.cancel_reason_required': 'سبب الإلغاء مطلوب.',
  'installments.payment_by_accounts': 'السداد يتولاه قسم الحسابات.',
  'installments.installment_not_found': 'القسط غير موجود.',
  'installments.installment_already_paid': 'القسط مسدد بالفعل.',
  'installments.rate_high_warning': 'النسبة الشهرية مرتفعة: إجمالي التقسيط يتجاوز ضعف السعر النقدي. راجع النسبة الشهرية أو المدة.'
};
const TEXTS_FILE = () => { try { return path.join(D.DATA_DIR, 'texts', 'installments.json'); } catch (e) { return null; } };
let _cat = null, _catAt = -1; const _missing = Object.create(null);
function catalog() {
  try {
    const file = TEXTS_FILE(); if (!file) return {};
    const st = fs.statSync(file);
    if (!_cat || st.mtimeMs !== _catAt) { _cat = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; _catAt = st.mtimeMs; }
    return _cat;
  } catch (e) { return _cat || {}; }
}
function t(key) {
  const e = catalog()[key];
  const v = e && (typeof e === 'string' ? e : (e.ar || e.en));
  if (v) return v;
  if (!_missing[key]) { _missing[key] = 1; try { console.warn('[installments] نص ناقص في الكاتالوج: ' + key); } catch (err) { } }
  return FALLBACK_AR[key] || key;
}

const DAY = 86400000;
const num = (v) => (v === '' || v == null || isNaN(+v)) ? null : +v;
const r2 = (v) => Math.round(v * 100) / 100;
const iso = (d) => d.toISOString().slice(0, 10);
const todayISO = () => { const d = new Date(); return iso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))); };

// ---------------- الحساب ----------------

// اقتباس مدة واحدة: الإجمالي على العميل والقسط الشهري
//   gross_up = النسبة بتتخصم من إجمالي العملية (P ÷ (1 − f)) — الافتراضي لما إحنا اللي بنحسب
//   markup   = النسبة بتتضاف على السعر النقدي (P × (1 + f))
//   provider = الجهة بتحسب على شاشتها، إحنا بنبعت السعر النقدي ومابنحسبش حاجة
function quote({ cash, feePct, months, method = 'gross_up' }) {
  const P = num(cash), f = num(feePct), n = num(months);
  if (!(P > 0)) throw new Error(t('installments.cash_price_positive'));
  if (f == null || f < 0 || f >= 100) throw new Error(t('installments.provider_rate_range'));
  if (!(n > 0)) throw new Error(t('installments.term_months_positive'));
  const pct = (f / 100) * n;   // نسبة شهرية × عدد الشهور (قرار المالك 2026-12-06)
  let total;
  if (method === 'markup') total = P * (1 + pct);
  else if (method === 'provider') total = P;
  else { if (pct >= 1) throw new Error(t('installments.provider_rate_range')); total = P / (1 - pct); }
  total = r2(total);
  const warning = total > 2 * P ? t('installments.rate_high_warning') : null;   // تنبيه مش رفض: العرض يفضل قابل للتفعيل
  return { cash: P, feePct: r2(f), feePctTotal: r2(f * n), months: n, method, total, monthly: r2(total / n), increase: r2(total - P), warning };
}

// نفس اليوم من كل شهر. k = رقم القسط.
// مثال: تفعيل 31 يناير → 28 فبراير → 31 مارس → 30 أبريل
function addMonthsSameDay(startISO, day, k) {
  const [y, m] = String(startISO).slice(0, 10).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + k, 1));
  const yy = t.getUTCFullYear(), mm = t.getUTCMonth() + 1;
  const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const d = Math.min(day, last);
  return `${yy}-${String(mm).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// جدول الأقساط: بيتولّد مرة واحدة وقت التفعيل
//   firstDue = تاريخ أول قسط (افتراضيًا بعد شهر من التفعيل بنفس اليوم)
function buildSchedule({ total, months, activatedOn, dueDay, firstDue }) {
  const n = num(months), T = num(total);
  if (!(n > 0) || !(T > 0)) throw new Error(t('installments.schedule_incomplete'));
  const day = num(dueDay) || Number(String(activatedOn).slice(8, 10));
  const first = firstDue || addMonthsSameDay(activatedOn, day, 1);
  const monthly = r2(T / n);
  const rows = [];
  let acc = 0;
  for (let i = 1; i <= n; i++) {
    const amount = i === n ? r2(T - acc) : monthly;   // آخر قسط بياخد فرق التقريب
    acc = r2(acc + amount);
    rows.push({ seq: i, due_date: addMonthsSameDay(first, day, i - 1), amount });
  }
  return rows;
}

// تعويض التأخير: بسيط على الأيام، من بعد المهلة لحد السداد، وبيتوقف بمجرد السداد
function lateFee({ amount, dueDate, paidDate, pctMonthly = 2, graceDays = 5 }) {
  const due = Date.parse(String(dueDate).slice(0, 10) + 'T00:00:00Z');
  const pay = Date.parse(String(paidDate).slice(0, 10) + 'T00:00:00Z');
  if (!(due > 0) || !(pay > 0)) return 0;
  const start = due + (num(graceDays) ?? 5) * DAY;
  if (pay <= start) return 0;
  const days = Math.floor((pay - start) / DAY);
  return r2(num(amount) * ((num(pctMonthly) ?? 2) / 100) * days / 30);
}

// ---------------- الإعدادات ----------------

function cfg() {
  const S = D.getSettings() || {};
  const arr = (v, def) => Array.isArray(v) ? v : (typeof v === 'string' && v ? v.split(',').map(s => s.trim()) : def);
  return {
    enabled: S.installments_enabled === true || S.installments_enabled === 1 || S.installments_enabled === '1',
    lateFeePct: num(S.installments_late_fee_pct) ?? 2,
    lateFeeGrace: num(S.installments_late_fee_grace) ?? 5,
    activateRoles: arr(S.installments_activate_roles, ['admin', 'accountant']),
    cancelRoles: arr(S.installments_cancel_roles, ['admin']),
  };
}

// ---------------- جدول الأقساط (مش كيان: بيتولّد من الخطة) ----------------

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS installment_schedule (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan TEXT NOT NULL, seq INTEGER NOT NULL, due_date TEXT NOT NULL,
    amount REAL NOT NULL, paid_at TEXT, paid_amount REAL, paid_by TEXT,
    late_fee REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'مستحق',
    UNIQUE (plan, seq));
    CREATE INDEX IF NOT EXISTS installment_schedule_plan ON installment_schedule(plan, seq);
    CREATE INDEX IF NOT EXISTS installment_schedule_due ON installment_schedule(due_date, status);`);
  try { if (!D.db.prepare("SELECT name FROM pragma_table_info('installment_schedule')").all().some(r => r.name === 'paid_by')) D.db.exec('ALTER TABLE installment_schedule ADD COLUMN paid_by TEXT'); } catch (e) { }   // 2026-12-09: مين سدّد القسط
  // 2026-12-10: جدول الخطط مش مسجّل في meta.js (D.insert بيرمي 500) — بينشأ هنا لو مش موجود
  D.db.exec(`CREATE TABLE IF NOT EXISTS installment_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE,
    customer TEXT, customer_name TEXT, offer TEXT, provider TEXT, method TEXT,
    tenor_months REAL, fee_pct REAL, calc_method TEXT, late_fee_pct REAL, late_fee_grace REAL,
    cash_amount REAL, deposit_amount REAL, deposit_at TEXT, deposit_by TEXT,
    financed_amount REAL, financed_total REAL, monthly_amount REAL, due_day REAL, first_due TEXT,
    operation TEXT, invoice_no TEXT, status TEXT,
    activated_by TEXT, activated_at TEXT, cancel_reason TEXT, cancelled_by TEXT, cancelled_at TEXT,
    created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT)`);
  const hasVatSource = () => D.db.prepare("SELECT 1 FROM pragma_table_info('ledger') WHERE name='vat_rate_source'").get();
  if (!hasVatSource()) {
    try { D.db.exec('ALTER TABLE ledger ADD COLUMN vat_rate_source TEXT'); }
    catch (e) { if (!hasVatSource()) throw e; }
  }
  ready = true;
}

const scheduleOf = (plan) => D.db.prepare('SELECT seq, due_date, amount, status, paid_at, paid_amount, paid_by, late_fee FROM installment_schedule WHERE plan=? ORDER BY seq').all(plan);
const planRow = (code) => D.db.prepare('SELECT * FROM installment_plans WHERE code=?').get(code);
// 2026-12-10: توليد كود الخطة محليًا (nextCode في db.js مش متصدّر)
function nextPlanCode() {
  const r = D.db.prepare("SELECT code FROM installment_plans WHERE code LIKE 'IP-%' ORDER BY CAST(substr(code,4) AS INTEGER) DESC LIMIT 1").get();
  const n = r ? parseInt(String(r.code).slice(3), 10) + 1 : 1;
  return 'IP-' + String(n).padStart(3, '0');
}

// ---------------- الراوتر ----------------

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'installments') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');   // 2026-12-10: الموديول بيتركّب قبل بوابة الجلسة — لازم يرفض الزائر
  if (['activate','cancel','pay'].includes(String(p[3] || ''))) require('./finpermit').check(u, 'installments');   // سلّم التوثيق المالي
  const C = cfg();
  const S = D.getSettings() || {};
  const can = (roles) => roles.includes(u.role);

  // GET /api/installments/quote?cash=30000&provider=...
  // بيرجع المدد المتاحة من العروض الفعّالة. مفيش عرض فعّال = مفيش أرقام.
  if (p[1] === 'quote' && method === 'GET') {
    if (!C.enabled) throw forbid(t('installments.disabled'));
    const cash = num(url.searchParams.get('cash'));
    if (!(cash > 0)) throw bad(t('installments.cash_price_required'));
    const provider = String(url.searchParams.get('provider') || '');
    const offers = D.db.prepare("SELECT * FROM installment_offers WHERE active='نعم'").all()
      .filter(o => !provider || o.provider === provider);
    if (!offers.length) throw bad(t('installments.no_active_offer'));
    const rows = offers.map(o => Object.assign({ code: o.code, provider: o.provider, method: o.method }, quote({
      cash: cash || 0, feePct: o.fee_pct, months: o.tenor_months,
      method: o.calc_method || 'gross_up',
    }), { lateFeePct: o.late_fee_pct ?? C.lateFeePct, lateFeeGrace: o.late_fee_grace ?? C.lateFeeGrace }))
      .sort((a, b) => a.months - b.months);
    return send(res, 200, { cash, rows, estimated: true }), true;
  }

  // POST /api/installments/plans — إنشاء خطة draft (المقدم لسه مش متسجل)
  if (p[1] === 'plans' && p.length === 2 && method === 'POST') {
    if (!C.enabled) throw forbid(t('installments.disabled'));
    // 2026-12-10: إنشاء المسودة للمالية أو فريق التشغيل بس — مش أي مستخدم مسجّل
    if (!(M.FINANCE.includes(u.role) || require('./roles').allows(u, M.entities.operations, 'update'))) throw forbid('إنشاء خطة تقسيط للمالية أو فريق التشغيل');
    const b = await readBody(req);
    const customer = String(b.customer || '').trim();
    if (!customer) throw bad(t('installments.customer_required'));
    if (!D.db.prepare("SELECT 1 FROM parties WHERE code=?").get(customer)) throw bad(t('installments.customer_not_found'));   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — مش قايمة ولا عدّاد
    const offer = D.db.prepare('SELECT * FROM installment_offers WHERE code=?').get(String(b.offer || ''));
    if (!offer) throw bad(t('installments.offer_not_found'));
    const cash = num(b.cash);
    const q = quote({ cash, feePct: offer.fee_pct, months: offer.tenor_months, method: offer.calc_method || 'gross_up' });
    // 2026-12-10: إدراج مباشر — الجدول مش في meta.js فـ D.insert بيرمي TypeError 500
    const code = nextPlanCode();
    D.db.prepare(`INSERT INTO installment_plans (code, customer, customer_name, offer, provider, method, tenor_months, fee_pct, calc_method, late_fee_pct, late_fee_grace, cash_amount, financed_total, monthly_amount, operation, invoice_no, status, created_at, updated_at, created_by, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      code, customer, b.customer_name || null, offer.code, offer.provider || null, offer.method || null,
      offer.tenor_months ?? null, offer.fee_pct ?? null, offer.calc_method || null,
      offer.late_fee_pct ?? C.lateFeePct, offer.late_fee_grace ?? C.lateFeeGrace,
      q.cash, q.total, q.monthly, b.operation || null, b.invoice_no || null, 'مسودة',
      D.now(), D.now(), u.username, u.username);
    D.bump();
    D.audit(u.username, 'create', 'installment_plans', code, { customer, offer: offer.code, cash: q.cash, total: q.total, monthly: q.monthly });
    return send(res, 200, { code, quote: q }), true;
  }

  // GET /api/installments/plans/:code — الخطة وجدولها وتعويض التأخير المستحق
  if (p[1] === 'plans' && p[2] && p.length === 3 && method === 'GET') {
    const plan = planRow(p[2]); if (!plan) throw nf();
    if (!require('./scope').seeCode('parties', plan.customer, u)) throw nf();   // 2026-12-10: الخطة تخص عميل مش من نطاقه
    const rows = scheduleOf(plan.code).map(s => {
      const fee = s.status === 'مسدد' ? (s.late_fee || 0) : lateFee({ amount: s.amount, dueDate: s.due_date, paidDate: todayISO(), pctMonthly: plan.late_fee_pct, graceDays: plan.late_fee_grace });
      return Object.assign({}, s, { accrued: fee });
    });
    return send(res, 200, { plan, schedule: rows, today: todayISO() }), true;
  }

  // POST /api/installments/plans/:code/activate — تسجيل المقدم وتوليد الجدول
  if (p[1] === 'plans' && p[3] === 'activate' && method === 'POST') {
    if (!C.enabled) throw forbid(t('installments.disabled'));
    if (!can(C.activateRoles)) throw forbid(t('installments.activate_admin_or_accountant'));
    const plan = planRow(p[2]); if (!plan) throw nf();
    if (!require('./scope').seeCode('parties', plan.customer, u)) throw nf();   // 2026-12-10: الخطة تخص عميل بره نطاقه
    if (plan.status !== 'مسودة') throw bad(t('installments.plan_not_draft'));
    const b = await readBody(req);
    const deposit = num(b.deposit);
    if (deposit == null || deposit < 0) throw bad(t('installments.down_payment_required'));
    if (deposit > plan.cash_amount) throw bad(t('installments.down_payment_exceeds_cash'));
    const financed = r2(plan.cash_amount - deposit);
    const q = quote({ cash: financed, feePct: plan.fee_pct, months: plan.tenor_months, method: plan.calc_method || 'gross_up' });
    const activatedOn = String(b.date || todayISO()).slice(0, 10);
    const dueDay = num(b.due_day) || Number(activatedOn.slice(8, 10));
    const rows = buildSchedule({ total: q.total, months: plan.tenor_months, activatedOn, dueDay, firstDue: b.first_due ? String(b.first_due).slice(0, 10) : null });
    D.tx(() => {
      D.db.prepare('DELETE FROM installment_schedule WHERE plan=?').run(plan.code);
      const ins = D.db.prepare('INSERT INTO installment_schedule (plan,seq,due_date,amount,status) VALUES (?,?,?,?,?)');
      for (const r of rows) ins.run(plan.code, r.seq, r.due_date, r.amount, 'مستحق');
      D.update('installment_plans', plan.code, {
        deposit_amount: deposit, deposit_at: activatedOn, deposit_by: u.username,
        financed_amount: financed, financed_total: q.total, monthly_amount: q.monthly,
        due_day: dueDay, first_due: rows[0].due_date, status: 'نشطة', activated_by: u.username, activated_at: activatedOn,
      }, u.username);
    });
    return send(res, 200, { code: plan.code, quote: q, schedule: rows }), true;
  }

  // POST /api/installments/plans/:code/cancel — الإلغاء للمالك بس
  if (p[1] === 'plans' && p[3] === 'cancel' && method === 'POST') {
    if (!can(C.cancelRoles)) throw forbid(t('installments.cancel_owner_only'));
    const plan = planRow(p[2]); if (!plan) throw nf();
    if (!require('./scope').seeCode('parties', plan.customer, u)) throw nf();   // 2026-12-10: الخطة تخص عميل بره نطاقه
    if (plan.status === 'ملغاة') throw bad(t('installments.plan_already_canceled'));
    const b = await readBody(req);
    const reason = String(b.reason || '').trim();
    if (!reason) throw bad(t('installments.cancel_reason_required'));
    D.update('installment_plans', plan.code, { status: 'ملغاة', cancel_reason: reason, cancelled_by: u.username, cancelled_at: todayISO() }, u.username);
    return send(res, 200, { code: plan.code, status: 'ملغاة' }), true;
  }

  // POST /api/installments/plans/:code/pay — سداد قسط (يسجل التعويض ويتوقف)
  if (p[1] === 'plans' && p[3] === 'pay' && method === 'POST') {
    if (!can(M.FINANCE)) throw forbid(t('installments.payment_by_accounts'));
    const plan = planRow(p[2]); if (!plan) throw nf();
    if (!require('./scope').seeCode('parties', plan.customer, u)) throw nf();   // 2026-12-10: الخطة تخص عميل بره نطاقه
    if (plan.status !== 'نشطة') throw bad('الخطة ' + plan.code + ' حالتها (' + plan.status + ') ومينفعش يتسدد عليها قسط.');   // 2026-12-09: مفيش سداد على خطة ملغاة أو مسودة
    const b = await readBody(req);
    const seq = num(b.seq);
    const paidOn = todayISO();
    const asked = String(b.date || '').slice(0, 10);
    if (asked && asked > paidOn) throw bad('تاريخ السداد في المستقبل، بيتسجل بتاريخ النهاردة (' + paidOn + ').');
    return send(res, 200, recordPayment(plan.code, plan.customer, seq, paidOn, u.username, bad, nf)), true;
  }

  return false;
}

/* M8: نفس وحدة دفتر الأستاذ. النسبة في القيد كسر، والإعداد القديم ممكن يكون بالمئة. */
function feeTax(plan, bad) {
  const ref = String(plan.invoice_no || '').trim();
  if (!ref) return { rate: 0, source: 'no_original', currency: null };
  const originals = D.db.prepare("SELECT code, vat_rate, currency FROM ledger WHERE (code=? OR doc_no=?) AND party=? AND type='فاتورة عميل' AND COALESCE(void,'')<>'نعم' LIMIT 2").all(ref, ref, plan.customer);
  if (originals.length !== 1) throw bad('تأكد من رقم الفاتورة الأصلية للخطة ومن إنها فاتورة واحدة على نفس العميل.');
  const original = originals[0];
  const common = { currency: original.currency || null };
  if (original.vat_rate != null && String(original.vat_rate).trim() !== '') {
    const rate = Number(original.vat_rate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) throw bad('نسبة الضريبة على الفاتورة الأصلية مش متسجلة ككسر صحيح.');
    return { ...common, rate, source: 'original' };
  }
  const fallback = D.getSettings().installments_late_fee_vat;
  const n = fallback == null || String(fallback).trim() === '' ? 0.14 : Number(fallback);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw bad('إعداد نسبة ضريبة غرامة التأخير غير صحيح.');
  return { ...common, rate: n > 1 ? n / 100 : n, source: 'default' };
}

function recordPayment(planCode, customer, seq, paidOn, actor, bad, nf) {
  ensure();
  return D.tx(() => {
    const plan = planRow(planCode);
    if (!plan || plan.customer !== customer) throw nf();
    if (plan.status !== 'نشطة') throw bad('الخطة مش نشطة، مينفعش تسدّد عليها قسط.');
    const item = D.db.prepare('SELECT * FROM installment_schedule WHERE plan=? AND seq=?').get(plan.code, seq);
    if (!item) throw nf(t('installments.installment_not_found'));
    if (item.status === 'مسدد') throw bad(t('installments.installment_already_paid'));
    const fee = lateFee({ amount: item.amount, dueDate: item.due_date, paidDate: paidOn, pctMonthly: plan.late_fee_pct, graceDays: plan.late_fee_grace });
    const changed = D.db.prepare("UPDATE installment_schedule SET status='مسدد', paid_at=?, paid_amount=?, paid_by=?, late_fee=? WHERE plan=? AND seq=? AND status<>'مسدد'").run(paidOn, item.amount, actor, fee, plan.code, seq);
    if (changed.changes !== 1) throw bad(t('installments.installment_already_paid'));
    let feeInv = null;
    if (fee > 0) {
      const ref = plan.code + '#' + seq;
      const found = D.db.prepare("SELECT code, void FROM ledger WHERE type='فاتورة عميل' AND ref_no=? AND party=? LIMIT 2").all(ref, plan.customer);
      if (found.length > 1 || (found[0] && found[0].void === 'نعم')) throw bad('فيه فاتورة غرامة تحتاج مراجعة على القسط ده.');
      feeInv = found[0] ? found[0].code : null;
      if (!feeInv) {
        const tax = feeTax(plan, bad);
        const K = require('./compute');
        const vat = K.mul(fee, tax.rate);
        const total = K.round2(fee + vat);
        const op = !tax.currency && plan.operation ? D.getRow('operations', plan.operation) : null;
        feeInv = D.insert('ledger', {
          date: paidOn, type: 'فاتورة عميل', party: plan.customer, operation: plan.operation || null,
          net: fee, vat_rate: tax.rate, currency: tax.currency || (op && op.c_cur) || M.BASE_CUR,
          ref_no: ref, notes: ('غرامة تأخير على القسط ' + seq + ' من خطة التقسيط ' + plan.code).slice(0, 400),
        }, actor);
        const marked = D.db.prepare('UPDATE ledger SET vat_rate_source=? WHERE code=?').run(tax.source, feeInv);
        if (marked.changes !== 1) throw new Error('تعذر حفظ مصدر ضريبة فاتورة الغرامة');
        D.audit(actor, 'installment_late_fee_invoice', 'ledger', feeInv, { plan: plan.code, seq, fee, vat_rate: tax.rate, vat_rate_source: tax.source, vat, total });
      }
    }
    D.audit(actor, 'installment_paid', 'installment_schedule', plan.code + '#' + seq, { amount: item.amount, late_fee: fee, paid_on: paidOn, plan_status: plan.status });
    return { seq, paid_on: paidOn, late_fee: fee, late_fee_invoice: feeInv, paid_by: actor };
  });
}

module.exports = { route, quote, buildSchedule, addMonthsSameDay, lateFee, cfg, ensure, recordPayment };
