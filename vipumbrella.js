'use strict';
/* ================= UJ-NEW-10 — شغل تحت مظلة ديزل (خدمة VIP) — ٣٠ ديسمبر ٢٠٢٦ =================
 * البند: العميل ينشر شغله، وكلاء وشركات نقل يقدّموا عروضهم، والتنفيذ بخدمات ديزل ومواعيد صرف متفق عليها.
 *  ١) العميل ينشر طلب (خط · بضاعة · طن · مواعيد) — ده `vip_jobs`.
 *  ٢) الوكلاء وشركات النقل يقدّموا (سعر · شروط دفع · أيام صرف · ملاحظة) — `vip_bids`.
 *  ٣) الترتيب على **صافي التكلفة على ديزل** مش على السعر لوحده: سعر + فرق شروط الدفع عن شروط العميل.
 *     والعرض اللي ما يستوفيش الحد الأدنى (تقييم/شروط) بيتشال بسبب مكتوب.
 *  ٤) الترسية بتتسجل بخطة صرف محسوبة من نسب الشركة (عربون · بعد التحميل · قبل التفريغ) وبتتجمّع ١٠٠٪.
 * ⚠ قراءة/كتابة على جداول المظلة بس. مفيش أي تعديل على عرض أو نقلة أو أي حساب — الترسية سجل،
 *    والتنفيذ الفعلي يعدّي على مسار النقلات العادي.
 */
const LABELS = {
  states: {
    OPEN: { ar: 'منشور', en: 'Open' },
    AWARDED: { ar: 'مرسّى', en: 'Awarded' },
    CLOSED: { ar: 'مقفول', en: 'Closed' },
  },
  reasons: {
    TERMS_MISMATCH: { ar: 'شروط دفعه أطول من شروط العميل', en: 'Payout terms longer than the client terms' },
    BELOW_RATING: { ar: 'تقييمه أقل من الحد', en: 'Rating below the minimum' },
    NO_PRICE: { ar: 'مفيش سعر', en: 'No price' },
    MISSING_DOCS: { ar: 'مستنداته ناقصة', en: 'Documents are incomplete' },
  },
  splits: { deposit: { ar: 'عربون', en: 'Deposit' }, after_load: { ar: 'بعد التحميل', en: 'After loading' }, before_unload: { ar: 'قبل التفريغ', en: 'Before unloading' } },
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const r2 = (n) => Math.round(n * 100) / 100;

// ترتيب العروض: التكلفة الفعلية = السعر + كلفة انتظار الفلوس (نسبة يومية × فرق الأيام)
function rankBids(bids, opts) {
  const o = opts || {};
  const clientDays = Math.max(0, num(o.client_days, 0));
  const minRating = num(o.min_rating, 0);
  const dayCostPct = num(o.day_cost_pct, 0);   // تكلفة اليوم كنسبة من السعر (من إعداد المالية)
  const requireDocs = o.require_docs === true;
  const ranked = [], rejected = [];
  for (const b of (Array.isArray(bids) ? bids : [])) {
    const price = num(b.price, 0);
    const rating = num(b.rating, 0);
    const days = Math.max(0, num(b.payout_days, 0));
    const code = String(b.code || b.bidder || '').trim();
    if (!price) { rejected.push({ bidder: code, code: 'NO_PRICE', ar: LABELS.reasons.NO_PRICE.ar, en: LABELS.reasons.NO_PRICE.en }); continue; }
    if (rating < minRating) { rejected.push({ bidder: code, code: 'BELOW_RATING', ar: LABELS.reasons.BELOW_RATING.ar, en: LABELS.reasons.BELOW_RATING.en, rating, min: minRating }); continue; }
    if (requireDocs && b.docs_complete === false) { rejected.push({ bidder: code, code: 'MISSING_DOCS', ar: LABELS.reasons.MISSING_DOCS.ar, en: LABELS.reasons.MISSING_DOCS.en }); continue; }
    const gap = Math.max(0, days - clientDays);
    const carry = r2(price * (dayCostPct / 100) * gap);
    const total = r2(price + carry);
    ranked.push({
      bidder: code, price, rating, payout_days: days, terms_gap_days: gap, carry_cost: carry, total_cost: total,
      terms_ok: gap === 0,
      note_ar: gap > 0 ? LABELS.reasons.TERMS_MISMATCH.ar + ' (+' + gap + ' يوم)' : '',
      note_en: gap > 0 ? LABELS.reasons.TERMS_MISMATCH.en + ' (+' + gap + ' day)' : '',
    });
  }
  ranked.sort((a, b) => (a.total_cost - b.total_cost) || (b.rating - a.rating) || String(a.bidder).localeCompare(String(b.bidder)));
  return { ranked, rejected, winner: ranked.length ? ranked[0] : null, counts: { bids: ranked.length + rejected.length, ranked: ranked.length, rejected: rejected.length } };
}

// خطة الصرف: النسب من إعداد الشركة، والمجموع لازم ١٠٠٪
function payoutSchedule(total, pcts) {
  const t = Math.max(0, num(total, 0));
  const p = pcts || {};
  const dep = Math.max(0, num(p.deposit, 10));
  const load = Math.max(0, num(p.after_load, 50));
  const unload = Math.max(0, num(p.before_unload, 40));
  const sum = r2(dep + load + unload);
  const rows = [
    { key: 'deposit', ar: LABELS.splits.deposit.ar, en: LABELS.splits.deposit.en, pct: dep, amount: r2(t * dep / 100) },
    { key: 'after_load', ar: LABELS.splits.after_load.ar, en: LABELS.splits.after_load.en, pct: load, amount: r2(t * load / 100) },
    { key: 'before_unload', ar: LABELS.splits.before_unload.ar, en: LABELS.splits.before_unload.en, pct: unload, amount: r2(t * unload / 100) },
  ];
  // آخر صف بياخد فرق التقريب عشان المجموع يساوي الإجمالي بالظبط
  const paid = r2(rows[0].amount + rows[1].amount);
  rows[2].amount = r2(t - paid);
  return { total: r2(t), pct_sum: sum, valid: sum === 100, rows, amount_sum: r2(rows.reduce((s, x) => s + x.amount, 0)) };
}

// ---------- الإعدادات: كل رقم من settings بس (قرار محمد) ----------
const SETTING_KEYS = { day_cost_pct: 'vip_day_cost_pct', min_rating: 'vip_min_rating', splits: 'vip_pay_splits' };
const DEFAULT_SPLITS = { deposit: 10, after_load: 50, before_unload: 40 };   // سياسة ديزل المعتمدة (تُقرأ من pay_sched_* لو موجودة)

// بيقرا الإعدادات ويقول الناقص صريح — مفيش أي رقم من البودي ولا صفر افتراضي
function settingsFor(settings) {
  const s = settings || {};
  const missing = [];
  const dayCost = Number(s[SETTING_KEYS.day_cost_pct]);
  const minRating = Number(s[SETTING_KEYS.min_rating]);
  if (!Number.isFinite(dayCost) || dayCost < 0) missing.push(SETTING_KEYS.day_cost_pct);
  if (!Number.isFinite(minRating) || minRating < 0) missing.push(SETTING_KEYS.min_rating);
  let splits = null;
  const raw = s[SETTING_KEYS.splits];
  if (raw && typeof raw === 'object') splits = { deposit: Number(raw.deposit), after_load: Number(raw.after_load), before_unload: Number(raw.before_unload) };
  else if (s.pay_sched_deposit != null || s.pay_sched_after_load != null || s.pay_sched_before_unload != null) {
    splits = { deposit: Number(s.pay_sched_deposit), after_load: Number(s.pay_sched_after_load), before_unload: Number(s.pay_sched_before_unload) };
  } else splits = Object.assign({}, DEFAULT_SPLITS);
  const sum = Number((splits.deposit + splits.after_load + splits.before_unload).toFixed(2));
  if (!(sum === 100)) missing.push(SETTING_KEYS.splits + ' (المجموع ' + sum + ')');
  return { ok: missing.length === 0, missing, day_cost_pct: dayCost, min_rating: minRating, splits };
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const STAFF_ROLES = ['operations', 'ops_mgr', 'admin', 'executive', 'sales', 'sales_mgr'];
const canUse = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS vip_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, client TEXT, from_place TEXT, to_place TEXT, cargo TEXT,
    tons REAL, ready_at TEXT, due_at TEXT, client_days REAL,
    status TEXT, note TEXT, created_at TEXT, created_by TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS vip_bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job TEXT NOT NULL, bidder TEXT NOT NULL, price REAL, currency TEXT,
    payout_days REAL, rating REAL, docs_complete INTEGER DEFAULT 1,
    note TEXT, status TEXT, at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS vip_awards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job TEXT NOT NULL, bidder TEXT NOT NULL, price REAL, total_cost REAL,
    payout_plan TEXT, at TEXT, by TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS vip_bids_job ON vip_bids(job, status)'); } catch (e) { console.error('vipumbrella index: ' + (e && e.message)); }
  ready = true;
}

function requireSettings() {
  try { return (D && D.getSettings && D.getSettings()) || {}; } catch (e) { return {}; }
}

function bidsOf(job) {
  try { return D.db.prepare('SELECT * FROM vip_bids WHERE job=? ORDER BY id').all(String(job || '').toUpperCase()); }
  catch (e) { console.error('vipumbrella bids: ' + (e && e.message)); return []; }
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'vipumbrella') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canUse(u)) throw forbid('المظلة للتشغيل أو المبيعات أو الإدارة');

  if (p[1] === 'job' && method === 'POST') {
    const b = (await readBody(req, 20000)) || {};
    const code = String(b.code || '').trim().toUpperCase();
    if (!code) throw bad('اكتب كود الطلب');
    if (!String(b.client || '').trim()) throw bad('العميل مطلوب');
    D.db.prepare(`INSERT INTO vip_jobs (code, client, from_place, to_place, cargo, tons, ready_at, due_at, client_days, status, note, created_at, created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(code) DO UPDATE SET client=excluded.client, from_place=excluded.from_place, to_place=excluded.to_place, cargo=excluded.cargo, tons=excluded.tons, ready_at=excluded.ready_at, due_at=excluded.due_at, client_days=excluded.client_days, note=excluded.note`)
      .run(code, String(b.client).trim(), String(b.from_place || ''), String(b.to_place || ''), String(b.cargo || ''), num(b.tons, 0), String(b.ready_at || ''), String(b.due_at || ''), num(b.client_days, 0), String(b.status || 'OPEN'), String(b.note || ''), new Date().toISOString(), u.username || '');
    D.audit(u.username, 'vip_job_save', 'vip_jobs', code, { client: b.client });
    return send(res, 200, { ok: true, code }), true;
  }

  if (p[1] === 'bid' && method === 'POST') {
    const b = (await readBody(req, 20000)) || {};
    const job = String(b.job || '').trim().toUpperCase();
    if (!job) throw bad('اكتب كود الطلب');
    if (!String(b.bidder || '').trim()) throw bad('مقدّم العرض مطلوب');
    D.db.prepare('INSERT INTO vip_bids (job, bidder, price, currency, payout_days, rating, docs_complete, note, status, at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(job, String(b.bidder).trim(), num(b.price, 0), String(b.currency || 'EGP'), num(b.payout_days, 0), num(b.rating, 0), b.docs_complete === false ? 0 : 1, String(b.note || ''), 'OPEN', new Date().toISOString());
    D.audit(u.username, 'vip_bid', 'vip_bids', job, { bidder: b.bidder, price: num(b.price, 0) });
    return send(res, 200, { ok: true, job }), true;
  }

  // الترتيب (قراءة) — مفيش ترسية
  if (p[1] === 'rank' && (method === 'GET' || method === 'POST')) {
    const b = method === 'POST' ? ((await readBody(req, 20000)) || {}) : {};
    const url = new URL('http://x' + String(req.url || ''));
    const job = String(b.job || url.searchParams.get('job') || '').trim().toUpperCase();
    if (!job) throw bad('اكتب كود الطلب');
    const row = (() => { try { return D.db.prepare('SELECT * FROM vip_jobs WHERE code=?').get(job); } catch (e) { return null; } })();
    if (!row) throw nf('الطلب غير موجود');
    const cfg = settingsFor(requireSettings());
    if (!cfg.ok) throw bad('إعدادات المظلة ناقصة: ' + cfg.missing.join(' · ') + ' — الميزة مش بتشتغل بأرقام افتراضية');
    const out = rankBids(bidsOf(job), { client_days: row.client_days, min_rating: cfg.min_rating, day_cost_pct: cfg.day_cost_pct, require_docs: cfg.require_docs });
    return send(res, 200, { job, client_days: row.client_days, ...out }), true;
  }

  // الترسية: بتسجل الفائز وخطة الصرف — ومش بتغيّر أي حاجة تانية
  if (p[1] === 'award' && method === 'POST') {
    if (['admin', 'executive', 'sales_mgr', 'ops_mgr'].indexOf(String(u.role || '')) < 0) throw forbid('الترسية للإدارة أو مدير المبيعات/التشغيل');
    const b = (await readBody(req, 20000)) || {};
    const job = String(b.job || '').trim().toUpperCase();
    const bidder = String(b.bidder || '').trim();
    if (!job || !bidder) throw bad('اكتب كود الطلب ومقدّم العرض');
    const bid = bidsOf(job).find((x) => String(x.bidder) === bidder);
    if (!bid) throw nf('العرض غير موجود');
    const cfg = settingsFor(requireSettings());
    if (!cfg.ok) throw bad('إعدادات المظلة ناقصة: ' + cfg.missing.join(' · ') + ' — مفيش ترسية بأرقام افتراضية');
    const jobRow = (() => { try { return D.db.prepare('SELECT * FROM vip_jobs WHERE code=?').get(job); } catch (e) { return null; } })();
    const fit = rankBids([bid], { client_days: jobRow ? jobRow.client_days : 0, min_rating: cfg.min_rating, day_cost_pct: cfg.day_cost_pct });
    if (!fit.ranked.length) throw bad(fit.rejected.length ? fit.rejected[0].ar : 'العرض مش صالح للترسية');
    const totalCost = fit.ranked[0].total_cost;   // معادلة السيرفر، مش رقم من الطلب
    const plan = payoutSchedule(bid.price, cfg.splits);
    if (!plan.valid) throw bad('نسب الصرف لازم تجمع ١٠٠٪ (المجموع الحالي ' + plan.pct_sum + ')');
    D.tx(() => {
      D.db.prepare('INSERT INTO vip_awards (job, bidder, price, total_cost, payout_plan, at, by) VALUES (?,?,?,?,?,?,?)')
        .run(job, bidder, num(bid.price, 0), totalCost, JSON.stringify(plan), new Date().toISOString(), u.username || '');
      D.db.prepare("UPDATE vip_jobs SET status='AWARDED' WHERE code=?").run(job);
    });
    D.audit(u.username, 'vip_award', 'vip_jobs', job, { bidder, price: bid.price });
    return send(res, 200, { ok: true, job, bidder, price: num(bid.price, 0), total_cost: totalCost, payout: plan }), true;
  }

  if (p[1] === 'jobs' && method === 'GET') {
    let rows = [];
    try { rows = D.db.prepare("SELECT * FROM vip_jobs ORDER BY id DESC LIMIT 200").all(); } catch (e) { console.error('vipumbrella jobs: ' + (e && e.message)); }
    return send(res, 200, { count: rows.length, rows }), true;
  }

  if (p[1] === 'bids' && method === 'GET' && p[2]) {
    const rows = bidsOf(p[2]);
    return send(res, 200, { job: String(p[2]).toUpperCase(), count: rows.length, rows }), true;
  }

  return false;
}

module.exports = { LABELS, SETTING_KEYS, DEFAULT_SPLITS, settingsFor, rankBids, payoutSchedule, bidsOf, requireSettings, ensure, route, canUse };
