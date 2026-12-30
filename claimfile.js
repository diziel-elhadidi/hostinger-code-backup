'use strict';
/**
 * claimfile.js — ملف مطالبة من سجل حادث (بند 191 · الجزء الناقص «مطالبات»)
 *
 * الموجود في الشجرة سجل نزاعات وحوادث بيتقفل بحل (claims.js:57 · meta.js:517).
 * مفيش ملف مطالبة: لا رقم، ولا ربط بوثيقة تأمين، ولا مهلة إخطار، ولا حالة مطالبة.
 * الموديول ده بيعمل الجزء الناقص: بيحوّل حادث لملف مطالبة بحالة ومهلة ومستندات.
 *
 * قواعد ثابتة:
 *  - مفيش أي حقل حكم على المسؤولية (fault / liable / نسبة خطأ). الملف وقائع بس.
 *  - مهلة الإخطار 24 ساعة من تاريخ الحادث (بند 369 في الشيت).
 *  - الحالات: مفتوحة → مستندات ناقصة → متقدمة → مقبولة / مرفوضة، والرفض لازم سبب.
 *
 * موديول مستقل بحقن تبعيات: مفيش require للسيرفر ولا لقاعدة، ولا بيعدّل مدخلاته.
 */

const STATUS = { OPEN: 'مفتوحة', MISSING: 'مستندات ناقصة', FILED: 'متقدمة', ACCEPTED: 'مقبولة', REJECTED: 'مرفوضة' };

const TRANSITIONS = {
  'مفتوحة': ['مستندات ناقصة', 'متقدمة', 'مرفوضة'],
  'مستندات ناقصة': ['متقدمة', 'مرفوضة'],
  'متقدمة': ['مقبولة', 'مرفوضة'],
  'مقبولة': [],
  'مرفوضة': []
};

const REQUIRED_DOCS = ['incident_report', 'policy', 'bol', 'delivery_proof', 'photos'];

const FORBIDDEN_KEYS = ['fault', 'liable', 'liability', 'blame', 'مسؤولية', 'المسؤول', 'نسبة_خطأ', 'خطأ'];

const HOURS_TO_NOTIFY = 24;

function isFilled(v) { return v !== undefined && v !== null && String(v).trim().length > 0; }

function fail(code, ar, en) { return { ok: false, code: code, message: { ar: ar, en: en || ar } }; }

function assertNoLiability(obj) {
  if (!obj || typeof obj !== 'object') return { ok: true, found: [] };
  const found = [];
  for (const k of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.indexOf(String(k).toLowerCase()) !== -1) found.push(k);
  }
  return { ok: found.length === 0, found: found };
}

function addHours(iso, h) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getTime() + h * 3600 * 1000).toISOString();
}

function claimNumber(date, seq) {
  const d = String(date || '').slice(0, 10).replace(/-/g, '');
  const n = String(seq == null ? 1 : seq).padStart(4, '0');
  return 'CLM-' + (d || '00000000') + '-' + n;
}

/**
 * يفتح ملف مطالبة من حادث.
 * input: { incidentCode, date, party, amount, policy, insurer }
 * deps:  { seq }  ← رقم تسلسلي من برّه (مفيش حالة داخلية هنا)
 */
function openClaim(input, deps) {
  const i = input || {};
  const d = deps || {};
  if (!isFilled(i.incidentCode)) return fail('INCIDENT_MISSING', 'لازم كود الحادث قبل فتح مطالبة.', 'Incident code is required.');
  if (!isFilled(i.date)) return fail('DATE_MISSING', 'تاريخ الحادث مطلوب — عليه بتتحسب مهلة الإخطار.', 'Incident date is required.');
  const hasPolicy = isFilled(i.policy);
  const guard = assertNoLiability(i);
  if (!guard.ok) return fail('LIABILITY_FIELD', 'ممنوع حقل حكم على المسؤولية في ملف المطالبة: ' + guard.found.join(', '), 'Liability fields are not allowed: ' + guard.found.join(', '));

  return {
    ok: true,
    claim: {
      number: claimNumber(i.date, d.seq),
      incidentCode: String(i.incidentCode),
      date: String(i.date).slice(0, 10),
      party: i.party ? String(i.party) : '',
      amount: i.amount == null ? null : Number(i.amount),
      policy: hasPolicy ? String(i.policy) : null,
      insurer: i.insurer ? String(i.insurer) : '',
      status: hasPolicy ? STATUS.OPEN : STATUS.MISSING,   // مفيش وثيقة = مستندات ناقصة، مش تأجيل
      documents: [],
      notifiedAt: null,
      notifyBy: addHours(i.date, HOURS_TO_NOTIFY),
      history: [{ status: hasPolicy ? STATUS.OPEN : STATUS.MISSING, at: i.date }]
    }
  };
}

/**
 * من سجل حادث لملف مطالبة تلقائي (قرار 17 ديسمبر): الحادث بيتفتح والمطالبة معاه،
 * ولو مفيش رقم وثيقة سارية المطالبة بتتعلّم «مستندات ناقصة» بدل ما تتأجل.
 */
function openFromIncident(incident, deps) {
  const inc = incident || {};
  return openClaim({
    incidentCode: inc.code || inc.incidentCode,
    date: inc.date || inc.created_at,
    party: inc.party,
    amount: inc.amount,
    policy: inc.policy,
    insurer: inc.insurer
  }, deps);
}

function missingDocs(claim) {
  const have = new Set((claim && claim.documents ? claim.documents : []).map(function (x) { return String(x).toLowerCase(); }));
  return REQUIRED_DOCS.filter(function (d) { return !have.has(d); });
}

function addDocument(claim, doc) {
  if (!claim) return fail('NO_CLAIM', 'مفيش ملف مطالبة.');
  if (!isFilled(doc)) return fail('DOC_MISSING', 'اسم المستند مطلوب.');
  const c = Object.assign({}, claim, { documents: (claim.documents || []).concat([String(doc)]) });
  return { ok: true, claim: c, missing: missingDocs(c) };
}

function markNotified(claim, at) {
  if (!claim) return fail('NO_CLAIM', 'مفيش ملف مطالبة.');
  return { ok: true, claim: Object.assign({}, claim, { notifiedAt: String(at) }) };
}

function isLate(claim, now) {
  if (!claim || !claim.notifyBy) return false;
  if (claim.notifiedAt) return new Date(claim.notifiedAt).getTime() > new Date(claim.notifyBy).getTime();
  return new Date(now).getTime() > new Date(claim.notifyBy).getTime();
}

/**
 * تغيير حالة الملف. الرفض لازم سبب، والانتقالات محددة.
 */
function setStatus(claim, next, opts) {
  const o = opts || {};
  if (!claim) return fail('NO_CLAIM', 'مفيش ملف مطالبة.');
  const allowed = TRANSITIONS[claim.status] || [];
  if (allowed.indexOf(String(next)) === -1) {
    return fail('BAD_TRANSITION', 'مينفعش المطالبة تروح من «' + claim.status + '» لـ«' + next + '».', 'Illegal claim status transition.');
  }
  if (String(next) === STATUS.REJECTED && !isFilled(o.reason)) {
    return fail('REASON_REQUIRED', 'رفض المطالبة لازم يكون مكتوب معاه السبب.', 'A rejection reason is required.');
  }
  const entry = { status: String(next), at: o.at || null };
  if (isFilled(o.reason)) entry.reason = String(o.reason);
  if (isFilled(o.by)) entry.by = String(o.by);
  return {
    ok: true,
    claim: Object.assign({}, claim, { status: String(next), history: (claim.history || []).concat([entry]) })
  };
}

function summary(claim) {
  if (!claim) return null;
  return {
    number: claim.number,
    status: claim.status,
    missing: missingDocs(claim),
    notifyBy: claim.notifyBy,
    notified: !!claim.notifiedAt,
    daysToNotify: claim.notifyBy ? Math.round((new Date(claim.notifyBy).getTime() - Date.now()) / 86400000 * 10) / 10 : null
  };
}

module.exports = { STATUS, openFromIncident, TRANSITIONS, REQUIRED_DOCS, HOURS_TO_NOTIFY, openClaim, missingDocs, addDocument, markNotified, isLate, setStatus, summary, assertNoLiability };
