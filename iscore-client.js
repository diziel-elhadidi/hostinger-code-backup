'use strict';
// ============================================================================
// iscore-client.js — الربط الآلي مع I-Score (بند UJ-NEW-17)
//
// اللي كان: حقل يدوي في creditscore.js (جيد/متوسط/ضعيف) بيدخله الموظف بعد ما يستعلم بنفسه.
// اللي بقى: عميل بيسحب النتيجة من I-Score ويتخزنها مع وقتها، والتقييم يقراها بدل اليدوي.
//
// القاعدة الحاكمة (زي بقية الميزات الخارجية): مفيش حاجة بتشتغل من غير التعاقد.
//   • مفتاح iscore_enabled (extgates.js) مقفول افتراضيًا → ٤٠٩ «مش متاحة دلوقتي» بالعربي والإنجليزي.
//   • المفتاح مفتوح بس مفيش اعتماد → ٤٠٩ بقايمة الناقص بالاسم، مش خطأ غامض.
//   • كل عنوان ومسار من الإعدادات (iscore_cfg) — مفيش عنوان مكتوب في الكود كأنه متعاقد عليه.
//   • المفتاح السري من الخزنة (secrets.js) مش من الكود ولا من الإعدادات.
// ============================================================================
const D = require('./db');
let SEC = null; try { SEC = require('./secrets'); } catch (e) { SEC = null; }
try { if (SEC && SEC.register) SEC.register('ISCORE_API_KEY', { cls: 'سري', note: 'UJ-NEW-17 — مفتاح واجهة I-Score (يُكتب من شاشة المفاتيح بعد التعاقد)' }); } catch (e) {}

let _fetch = null;   // حقن fetch للاختبار (مفيش شبكة في التيست)
function setFetch(fn) { _fetch = fn; return module.exports; }

const DEF = { product: 'basic', id_type: 'national', score_field: 'score', grade_field: 'grade', good_min: 650, fair_min: 500, timeout_ms: 15000, max_age_days: 30 };
const FIELDS = ['api_url', 'submit_path', 'result_path', 'product', 'id_type', 'score_field', 'grade_field'];

function cfg() {
  let s = {}; try { s = D.getSettings().iscore_cfg || {}; } catch (e) { s = {}; }
  const o = Object.assign({}, DEF);
  for (const k of FIELDS) if (s[k] != null && String(s[k]).trim() !== '') o[k] = String(s[k]).trim();
  for (const k of ['good_min', 'fair_min', 'timeout_ms', 'max_age_days']) if (s[k] != null && Number.isFinite(+s[k])) o[k] = +s[k];
  o.api_key = (function () { try { const v = SEC ? (SEC.get('ISCORE_API_KEY', { actor: 'system', why: 'iscore enquiry' }) || '') : ''; return v || String(process.env.ISCORE_API_KEY || ''); } catch (e) { return String(process.env.ISCORE_API_KEY || ''); } })();
  return o;
}

// الناقص بالاسم — بتظهر للمستخدم زي ما هي، عشان يبقى عارف يتعاقد على إيه بالظبط
function missing(c) {
  c = c || cfg();
  const m = [];
  if (!c.api_url) m.push('ISCORE_API_URL (api_url)');
  if (!c.submit_path) m.push('ISCORE_SUBMIT_PATH (submit_path)');
  if (!c.result_path) m.push('ISCORE_RESULT_PATH (result_path)');
  if (!c.api_key) m.push('ISCORE_API_KEY (خزنة المفاتيح)');
  return m;
}
const configured = () => missing().length === 0;

// تحويل الرقم لشريحة. الحدود من الإعدادات — أرقام مبدئية تتظبط من عقد I-Score، مش معيار رسمي.
function band(score, c) {
  c = c || cfg();
  const n = Number(score);
  if (!Number.isFinite(n)) return null;
  if (n >= c.good_min) return 'good';
  if (n >= c.fair_min) return 'fair';
  return 'bad';
}

const store = () => { try { return D.getSettings().credit_iscore || {}; } catch (e) { return {}; } };
function of(code) {
  const r = store()[String(code || '')];
  if (!r) return null;
  const c = cfg();
  const ageDays = r.at ? Math.floor((Date.now() - Date.parse(r.at)) / 864e5) : null;
  return Object.assign({}, r, { age_days: ageDays, stale: ageDays == null || ageDays > c.max_age_days });
}

async function refresh(code, u, opts) {
  const o = opts || {};
  const c = cfg();
  const mis = missing(c);
  if (mis.length) { const e = new Error('ربط I-Score ناقص: ' + mis.join(' · ')); e.code = 'ISCORE_NOT_CONFIGURED'; e.missing = mis; throw e; }
  const party = o.party || {};
  const id = String(o.id || party.national_id || party.commercial_reg || '').trim();
  if (!id) { const e = new Error('مفيش رقم قومي أو سجل تجاري للعميل — الاستعلام محتاج مستند'); e.code = 'ISCORE_NO_ID'; throw e; }
  const f = o.fetchImpl || _fetch || (typeof fetch === 'function' ? fetch : null);
  if (!f) { const e = new Error('fetch غير متاح في البيئة'); e.code = 'ISCORE_NO_FETCH'; throw e; }
  const base = c.api_url.replace(/\/+$/, '');
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (c.api_key) headers['x-api-key'] = c.api_key;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), c.timeout_ms);
  try {
    const sub = await f(base + c.submit_path, { method: 'POST', headers, body: JSON.stringify({ id, id_type: c.id_type, product: c.product }), signal: ac.signal });
    if (!sub || !sub.ok) { const e = new Error('I-Score رفض الطلب (submit ' + (sub && sub.status) + ')'); e.code = 'ISCORE_SUBMIT_FAILED'; throw e; }
    const sbody = await sub.json().catch(() => ({}));
    const reqId = sbody.request_id || sbody.requestId || sbody.id;
    if (!reqId) { const e = new Error('رد I-Score مفيهوش request_id'); e.code = 'ISCORE_BAD_RESPONSE'; throw e; }
    const res = await f(base + c.result_path.replace(':id', encodeURIComponent(reqId)), { method: 'GET', headers, signal: ac.signal });
    if (!res || !res.ok) { const e = new Error('I-Score ماردش بالنتيجة (result ' + (res && res.status) + ')'); e.code = 'ISCORE_RESULT_FAILED'; throw e; }
    const body = await res.json().catch(() => ({}));
    const score = body[c.score_field] != null ? body[c.score_field] : (body.score != null ? body.score : body.scoreValue);
    const b = band(score, c);
    if (b == null) { const e = new Error('رد I-Score مفيهوش رقم تقييم مفهوم'); e.code = 'ISCORE_NO_SCORE'; throw e; }
    const rec = { score: Number(score), band: b, raw_grade: body[c.grade_field] != null ? String(body[c.grade_field]).slice(0, 40) : null, at: new Date().toISOString(), by: (u && u.username) || 'system', request_id: String(reqId).slice(0, 80) };
    const all = store(); all[String(code)] = rec;
    D.setSetting('credit_iscore', all, (u && u.username) || 'system');
    try { D.audit((u && u.username) || 'system', 'iscore_refresh', 'parties', String(code), { score: rec.score, band: rec.band, request_id: rec.request_id }); } catch (e) {}
    return rec;
  } finally { clearTimeout(timer); }
}

module.exports = { cfg, missing, configured, band, of, refresh, setFetch, DEF, FIELDS };
