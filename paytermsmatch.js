'use strict';
/* ================= MATCH-PAY-TERMS-1229 — مطابقة شروط الدفع (٢٩ ديسمبر ٢٠٢٦) =================
 * البند: مطابقة طلب العميل بالناقل/المورد على أساس شروط الدفع، مش السعر بس.
 *  ١) شروط العميل بتتقرا من العرض (offers.pay_terms · pay_method · credit_days) — قراءة بس.
 *  ٢) شروط الناقل بتتكوّن من بياناته (parties.credit_days · supplier_class) ومن تاريخه الفعلي
 *     (نقلات اتأجل فيها دفعه = قبل تأجيل).
 *  ٣) القاعدة الحاكمة: الناقل ما يطلبش سلفة أكتر من اللي العميل بيدفعه قبل التحرك،
 *     ومدّة صبره لازم تغطي أجّل العميل، وطريقة الدفع لازم تكون مقبولة عنده.
 *  ٤) المخرَج ترتيب للناقلين بسبب مكتوب لكل واحد (عربي وإنجليزي) — مش رقم من غير تفسير.
 * ⚠ مفيش أي تعديل على قواعد الفلوس ولا على أي حساب: الموديول بيقرا ويحسب ترتيب، وخلاص.
 *    اللي بيتكتب في pay_term_matches سجل مطابقة (اختياري) — مش فاتورة ولا قيد.
 */
const LABELS = {
  verdict: {
    OK: { ar: 'مطابق', en: 'Match' },
    NEEDS_APPROVAL: { ar: 'محتاج موافقة', en: 'Needs approval' },
    BLOCKED: { ar: 'مرفوض', en: 'Blocked' },
  },
  reasons: {
    ADVANCE: { ar: 'الناقل بيطلب سلفة أكبر من اللي العميل بيدفعه قبل التحرك', en: 'Carrier wants a bigger advance than the client pays before departure' },
    DAYS: { ar: 'مدّة صبر الناقل أقل من أجّل العميل', en: 'Carrier patience is shorter than the client credit days' },
    METHOD: { ar: 'طريقة دفع العميل مش من ضمن اللي الناقل بيقبلها', en: 'Client payment method is not accepted by the carrier' },
    UNKNOWN_TERMS: { ar: 'شروط الناقل غير مسجّلة — افترضنا نقدي', en: 'Carrier terms are not recorded - assumed cash' },
  },
  fields: {
    advance_pct: { ar: 'نسبة السلفة', en: 'Advance percent' },
    tolerance_days: { ar: 'مدّة الصبر (يوم)', en: 'Patience (days)' },
    score: { ar: 'الدرجة', en: 'Score' },
  },
};

// كود الشروط ثابت إنجليزي، والعربي للعرض — زي باقي القوايم في النظام
const TERMS = {
  CASH: { code: 'CASH', ar: 'نقدي', en: 'Cash' },
  DEPOSIT: { code: 'DEPOSIT', ar: 'عربون', en: 'Deposit' },
  AFTER_LOAD: { code: 'AFTER_LOAD', ar: 'بعد التحميل', en: 'After loading' },
  BEFORE_UNLOAD: { code: 'BEFORE_UNLOAD', ar: 'قبل التفريغ', en: 'Before unloading' },
  ON_DELIVERY: { code: 'ON_DELIVERY', ar: 'عند التسليم', en: 'On delivery' },
  NET: { code: 'NET', ar: 'آجل', en: 'Credit' },
  INSTALLMENTS: { code: 'INSTALLMENTS', ar: 'أقساط', en: 'Instalments' },
};

// توزيع الدفعات الافتراضي لكل شرط: قبل التحرك · بعد التحميل · قبل التفريغ (النسبة الباقية عند التسليم)
// العربي: عربون ١٠٪ · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ — سياسة ديزل المعتمدة للعميل الفرد.
const SPLITS = {
  CASH: { advance: 0, load: 100, unload: 0, days: 0 },
  DEPOSIT: { advance: 10, load: 50, unload: 40, days: 0 },
  AFTER_LOAD: { advance: 0, load: 100, unload: 0, days: 0 },
  BEFORE_UNLOAD: { advance: 0, load: 50, unload: 50, days: 0 },
  ON_DELIVERY: { advance: 0, load: 0, unload: 100, days: 0 },
  NET: { advance: 0, load: 0, unload: 0, days: 30 },
  INSTALLMENTS: { advance: 0, load: 0, unload: 0, days: 30 },
};

const NI = require('./numinput');   // أرقام عربية/فواصل — قراءة آمنة
const num = (v, d) => { const n = NI.toNum(v); return n == null ? d : n; };
const pct = (v, d) => { const n = num(v, d); return Math.round(Math.max(0, Math.min(100, n)) * 100) / 100; };

function termCode(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return 'CASH';
  const up = s.toUpperCase().replace(/[\s-]+/g, '_');
  if (TERMS[up]) return up;
  if (/نقد|كاش/.test(s)) return 'CASH';
  if (/عربون|مقدم/.test(s)) return 'DEPOSIT';
  if (/بعد\s*التحميل/.test(s)) return 'AFTER_LOAD';
  if (/قبل\s*التفريغ/.test(s)) return 'BEFORE_UNLOAD';
  if (/التسليم/.test(s)) return 'ON_DELIVERY';
  if (/تقسيط|أقساط|اقساط/.test(s)) return 'INSTALLMENTS';
  if (/آجل|اجل|أجل/.test(s)) return 'NET';
  return 'CASH';
}

function daysOf(v) { const m = String(v == null ? '' : v).match(/(-?\d+)/); return m ? Number(m[1]) : null; }

// شرط العميل: كود + أيام + نسب + طريقة دفع
function normalizeClientTerm(input) {
  const o = (input && typeof input === 'object') ? input : { pay_terms: input };
  const code = termCode(o.code || o.pay_terms || o.term || o.pay_method);
  const sp = SPLITS[code] || SPLITS.CASH;
  const dFromText = daysOf(o.pay_terms);
  const days = o.credit_days != null ? num(o.credit_days, sp.days) : (o.days != null ? num(o.days, sp.days) : (dFromText != null ? dFromText : sp.days));
  return {
    _norm: true,
    code, ar: TERMS[code].ar, en: TERMS[code].en,
    days: Math.max(0, days),
    advance: pct(o.advance_pct, sp.advance),
    load: pct(o.load_pct, sp.load),
    unload: pct(o.unload_pct, sp.unload),
    method: String(o.pay_method || o.method || '').trim(),
  };
}

// شرط الناقل: سلفة قبل التحرك + مدّة صبر + طرق دفع مقبولة + نسبة التزام (اختياري)
function normalizeCarrierTerm(input) {
  const o = input || {};
  const methods = Array.isArray(o.methods) ? o.methods.map((x) => String(x).trim()).filter(Boolean)
    : String(o.methods || o.pay_methods || '').split(/[,،|]/).map((x) => x.trim()).filter(Boolean);
  const known = o.tolerance_days != null || o.credit_days != null || o.advance_pct != null || methods.length > 0;
  return {
    _norm: true,
    advance: pct(o.advance_pct, 0),
    tolerance_days: Math.max(0, num(o.tolerance_days != null ? o.tolerance_days : o.credit_days, 0)),
    methods,
    on_time_rate: o.on_time_rate != null ? Math.max(0, Math.min(1, num(o.on_time_rate, 0))) : null,
    known: !!known,
  };
}

// قلب المطابقة: بترجع درجة من ١٠٠ وحكم وسبب مكتوب بالعربي والإنجليزي
function scoreFit(clientIn, carrierIn) {
  const c = (clientIn && clientIn._norm) ? clientIn : normalizeClientTerm(clientIn);
  const k = (carrierIn && carrierIn._norm) ? carrierIn : normalizeCarrierTerm(carrierIn);
  const reasons = [];
  let verdict = 'OK';
  let score = 100;

  if (!k.known) reasons.push(reasonOf('UNKNOWN_TERMS', null));

  if (k.advance > c.advance) {
    verdict = 'BLOCKED'; score = 0;
    reasons.push(reasonOf('ADVANCE', { client: c.advance, carrier: k.advance }));
  } else {
    const gap = Math.max(0, c.days - k.tolerance_days);
    if (gap > 0) {
      score -= Math.min(40, 8 + gap * 2);
      if (verdict === 'OK') verdict = 'NEEDS_APPROVAL';
      reasons.push(reasonOf('DAYS', { client_days: c.days, carrier_days: k.tolerance_days, gap }));
    }
    if (c.method && k.methods.length && k.methods.indexOf(c.method) < 0) {
      verdict = 'BLOCKED'; score = 0;
      reasons.push(reasonOf('METHOD', { method: c.method, accepted: k.methods }));
    }
    if (verdict !== 'BLOCKED' && k.on_time_rate != null) score += Math.round(10 * k.on_time_rate);
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  return {
    score, verdict,
    verdict_ar: LABELS.verdict[verdict].ar, verdict_en: LABELS.verdict[verdict].en,
    reasons,
    terms: { client: c, carrier: k },
  };
}

function reasonOf(code, values) {
  const l = LABELS.reasons[code] || { ar: code, en: code };
  return { code, ar: l.ar, en: l.en, values: values || null };
}

const VERDICT_RANK = { OK: 0, NEEDS_APPROVAL: 1, BLOCKED: 2 };

// ترتيب الناقلين: المطابق الأول، وبعدين الأعلى درجة، وبعدين الأقرب في مدّة الصبر
function rankCarriers(clientIn, carriers) {
  const c = (clientIn && clientIn._norm) ? clientIn : normalizeClientTerm(clientIn);
  const list = Array.isArray(carriers) ? carriers : [];
  const out = list.map((row) => {
    const k = normalizeCarrierTerm(row.terms || row);
    const fit = scoreFit(c, k);
    return {
      code: String(row.code || row.supplier || row.name || '').trim(),
      name: String(row.name || row.supplier_name || '').trim(),
      score: fit.score, verdict: fit.verdict, verdict_ar: fit.verdict_ar, verdict_en: fit.verdict_en,
      reasons: fit.reasons,
      advance_pct: k.advance, tolerance_days: k.tolerance_days, methods: k.methods,
    };
  }).filter((r) => r.code);
  out.sort((a, b) => (VERDICT_RANK[a.verdict] - VERDICT_RANK[b.verdict]) || (b.score - a.score) || (b.tolerance_days - a.tolerance_days) || a.code.localeCompare(b.code));
  return out;
}

// ---------- جزء القاعدة (كسول: التيست بيقرا الدوال النقية من غير قاعدة) ----------
let D = null;
const db = () => (D || (D = require('./db')));

const STAFF_ROLES = ['operations', 'ops_mgr', 'admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'];
const canMatch = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS pay_term_matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    offer TEXT NOT NULL, carrier TEXT NOT NULL, score INTEGER,
    verdict TEXT, reasons TEXT, client_term TEXT, carrier_term TEXT,
    at TEXT, by TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS pay_term_matches_offer ON pay_term_matches(offer)'); } catch (e) { console.error('paytermsmatch index: ' + (e && e.message)); }
  ready = true;
}

// شروط الناقل من بياناته + تاريخه: كل نقلة اتأجل فيها دفعه = دليل إنه بيقبل التأجيل
function carrierTermsOf(row) {
  const base = normalizeCarrierTerm({
    credit_days: row.credit_days,
    supplier_class: row.supplier_class,
    methods: row.pay_methods,
    tolerance_days: row.credit_days,
  });
  const deferred = num(row.deferred_trips, 0);
  const trips = num(row.trips, 0);
  if (deferred > 0 && base.tolerance_days === 0) base.tolerance_days = 15;   // تاريخ تأجيل فعلي = صبر ١٥ يوم افتراضي
  if (trips > 0) base.on_time_rate = Math.max(0, Math.min(1, (trips - deferred) / trips));
  base.known = base.known || deferred > 0 || trips > 0;
  return base;
}

function carrierRows() {
  const sql = `SELECT p.code, p.name, p.credit_days, p.supplier_class,
      (SELECT COUNT(*) FROM operations op WHERE COALESCE(op.broker,'') = p.code) AS trips,
      (SELECT COUNT(*) FROM operations op WHERE COALESCE(op.broker,'') = p.code AND COALESCE(op.spay_defer_at,'') <> '') AS deferred_trips
    FROM parties p
    WHERE COALESCE(p.is_archived,0) = 0 AND COALESCE(p.status,'') <> 'موقوف'`;
  try { return D.db.prepare(sql).all(); } catch (e) { console.error('paytermsmatch carriers: ' + (e && e.message)); return []; }
}

function offerOf(code) {
  const key = String(code || '').trim().toUpperCase();
  if (!key) return null;
  try { return D.db.prepare('SELECT * FROM offers WHERE code=?' + D.noTest('offers')).get(key) || null; } catch (e) { console.error('paytermsmatch offer: ' + (e && e.message)); return null; }
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'payterms') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canMatch(u)) throw forbid('مطابقة شروط الدفع للتشغيل أو الحسابات أو الإدارة');

  // قاموس الشروط (عربي/إنجليزي) — للشاشة
  if (p[1] === 'terms' && method === 'GET') {
    const terms = Object.keys(TERMS).map((k) => ({ code: TERMS[k].code, ar: TERMS[k].ar, en: TERMS[k].en, split: SPLITS[k] }));
    return send(res, 200, { terms, verdicts: Object.keys(LABELS.verdict).map((k) => ({ code: k, ar: LABELS.verdict[k].ar, en: LABELS.verdict[k].en })) }), true;
  }

  // المطابقة: طلب عرض → ترتيب الناقلين
  if (p[1] === 'match' && (method === 'POST' || method === 'GET')) {
    const body = method === 'POST' ? (await readBody(req, 20000)) : {};
    const code = String((body && body.offer) || (req.url && new URL('http://x' + req.url).searchParams.get('offer')) || '').trim().toUpperCase();
    if (!code) throw bad('اكتب كود العرض');
    const o = offerOf(code);
    if (!o) throw nf('العرض غير موجود');
    const client = normalizeClientTerm({ pay_terms: o.pay_terms, pay_method: o.pay_method, credit_days: o.credit_days });
    const ranked = rankCarriers(client, carrierRows()).slice(0, 30);
    if (body && body.save === true && ranked.length) {
      const at = new Date().toISOString();
      D.tx(() => {
        for (const r of ranked.slice(0, 5)) {
          D.db.prepare('INSERT INTO pay_term_matches (offer, carrier, score, verdict, reasons, client_term, carrier_term, at, by) VALUES (?,?,?,?,?,?,?,?,?)')
            .run(code, r.code, r.score, r.verdict, JSON.stringify(r.reasons), JSON.stringify(client), JSON.stringify({ advance_pct: r.advance_pct, tolerance_days: r.tolerance_days, methods: r.methods }), at, u.username || '');
        }
      });
      D.audit(u.username, 'payterms_match', 'offers', code, { candidates: ranked.length });
    }
    return send(res, 200, { offer: code, client_term: client, candidates: ranked, matched_at: new Date().toISOString() }), true;
  }

  // آخر عمليات المطابقة على عرض
  if (p[1] === 'history' && method === 'GET' && p[2]) {
    const rows = D.db.prepare('SELECT carrier, score, verdict, at, by FROM pay_term_matches WHERE offer=? ORDER BY id DESC LIMIT 50').all(String(p[2]).toUpperCase());
    return send(res, 200, { offer: String(p[2]).toUpperCase(), rows }), true;
  }

  return false;
}

module.exports = { TERMS, SPLITS, LABELS, termCode, normalizeClientTerm, normalizeCarrierTerm, scoreFit, rankCarriers, carrierTermsOf, ensure, route, canMatch };
