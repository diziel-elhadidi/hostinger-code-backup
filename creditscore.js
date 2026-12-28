'use strict';
// creditscore.js — التقييم الائتماني للعميل (بند ٢٤).
// القاعدة: أي عميل حده صفر (أي لا آجل). رفع الحد بتقييم: بنود من النظام + أسئلة، ويعتمده المدير.
// الإطار: الخمسة C في الائتمان (السلوك، القدرة، رأس المال/الكيان، الضمان، الظروف)، وحدّا ٣٠ و٩٠ يوم تأخير زي IFRS 9،
// واستعلام I-Score المصري. الأوزان والمعاملات تحت اختيارنا الداخلي — لا معيار رسمي يحدد أرقام الحد.
const D = require('./db');
const EXT = require('./extgates');   // ٢١ ديسمبر ٢٠٢٦: مفتاح iscore_enabled (بند خارجي ٧)
const ISC = require('./iscore-client');   // UJ-NEW-17: الربط الآلي مع I-Score
const K = require('./compute');
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;

const QUESTIONS = [
  { k: 'years', l: 'سنين نشاط العميل', opts: [['5+', '٥ سنين أو أكتر', 5], ['2-5', 'من سنتين لخمسة', 3], ['<2', 'أقل من سنتين', 1]] },
  { k: 'guarantee', l: 'الضمان المقدم', opts: [['bank', 'خطاب ضمان بنكي', 15], ['cheques', 'شيكات', 10], ['none', 'من غير ضمان', 0]] },
  { k: 'iscore', l: 'استعلام I-Score', opts: [['good', 'جيد', 10], ['fair', 'متوسط', 5], ['bad', 'ضعيف أو فيه تعثر', 0], ['none', 'ما اتعملش', 0]] },
  { k: 'financials', l: 'قدّم قوائم مالية أو كشف حساب بنكي', opts: [['yes', 'أيوه', 5], ['no', 'لأ', 0]] },
];
const GRADES = [{ g: 'أ', min: 80, factor: 1.5 }, { g: 'ب', min: 65, factor: 1 }, { g: 'ج', min: 50, factor: 0.5 }, { g: 'د', min: 0, factor: 0 }];
const MONTHS = 6;

// البنود التي يعرفها النظام وحده
function facts(code) {
  const c = K.computeAll(); const p = c.R.parties.find((x) => x.code === code);
  if (!p || !String(p.type || '').startsWith('عميل')) return null;
  const today = c.today; const since = new Date(new Date(today + 'T00:00:00Z').getTime() - 183 * 864e5).toISOString().slice(0, 10);
  const row = (K.aging(c.R).rows || []).find((r) => r.code === code);
  const st = K.statement(code, K.BASE);
  const collected = ((st && st.lines) || []).filter((l) => String(l.date || '') >= since && String(l.date || '') <= today).reduce((s, l) => s + N(l.payment), 0);
  const trips = c.R.operations.filter((o) => String(o.client || '') === code && !K.TEST_FLAG(o) && ['تم التسليم', 'مقفلة مالياً'].includes(o.status)).length;
  const overdue = N(p.overdue);
  const lateBand = overdue <= 0 ? 'none' : row && row.b90 > 0 ? '90+' : row && (row.b30 > 0 || row.b60 > 0) ? '30+' : '<30';
  const months = p.reg_date ? Math.max(0, Math.floor((new Date(today) - new Date(p.reg_date)) / (30.44 * 864e5))) : 0;
  // CREDIT-STATUS-EVERYWHERE: التصنيف الائتماني لازم يقرا حالة الائتمان المحسوبة (credit_status)
  // — نفس المصدر اللي بوابة الائتمان واللوحة بيقروا منه، مش حساب تاني.
  return { p, today, trips, overdue, lateBand, months, monthly: Math.round(collected / MONTHS), identity: !!String(p.national_id || p.commercial_reg || '').trim(), taxNo: !!String(p.tax_no || '').trim(), credit_status: String(p.credit_status || ''), credit_limit: N(p.credit_limit), usage: p.usage == null ? null : +p.usage };
}

function score(f, answers) {
  const items = []; const add = (l, got, max, why) => items.push({ l, got, max, why });
  const cls = String(f.p.tax_class || '');
  add('الرقم القومي أو السجل التجاري', f.identity ? 5 : 0, 5, f.identity ? 'متسجل' : 'غير مسجَّل');
  add('رقم التسجيل الضريبي', f.taxNo ? 5 : 0, 5, f.taxNo ? 'متسجل' : 'غير مسجَّل');
  add('شكل الكيان', cls === 'شركة' ? 5 : cls ? 3 : 0, 5, cls || 'غير محدد');
  add('مدة التعامل', f.months >= 24 ? 10 : f.months >= 12 ? 7 : f.months >= 6 ? 4 : 0, 10, f.months + ' شهر');
  add('النقلات المنفذة', f.trips >= 50 ? 15 : f.trips >= 20 ? 11 : f.trips >= 5 ? 7 : f.trips >= 1 ? 3 : 0, 15, f.trips + ' نقلة');
  add('انتظام السداد', f.lateBand === 'none' ? 25 : f.lateBand === '<30' ? 12 : 0, 25, f.lateBand === 'none' ? 'لا توجد متأخرات' : 'متأخرات ' + f.overdue.toLocaleString('en-US') + ' (' + f.lateBand + ' يوم)');
  // CREDIT-STATUS-EVERYWHERE: تجاوز حد الائتمان بيخصم من التقييم — نفس وزن الخصم في تقييم الدفع (٢٥).
  if (f.credit_status) add('حالة الائتمان', f.credit_status === 'تجاوز الحد' ? 0 : f.credit_status === 'تحذير' ? 10 : f.credit_status === 'آمن' ? 15 : 8, 15, f.credit_status + (f.credit_limit ? ' (حد ' + f.credit_limit.toLocaleString('en-US') + ')' : ''));
  const missing = [];
  for (const q of QUESTIONS) {
    const o = q.opts.find((x) => x[0] === (answers || {})[q.k]);
    if (!o) missing.push(q.l);
    add(q.l, o ? o[2] : 0, Math.max(...q.opts.map((x) => x[2])), o ? o[1] : 'لم يُجَب بعد');
  }
  const total = items.reduce((s, i) => s + i.got, 0);
  const grade = GRADES.find((g) => total >= g.min);
  const stops = [];
  if (!f.identity) stops.push('لا يوجد رقم قومي أو سجل تجاري');
  if (!f.trips) stops.push('عميل جديد: لا نقلة منفَّذة بعد');
  if (!f.monthly) stops.push('لا يوجد تحصيل في آخر ٦ شهور');
  if (f.lateBand === '90+') stops.push('متأخرات أكتر من ٩٠ يوم');
  if ((answers || {}).iscore === 'bad') stops.push('استعلام I-Score ضعيف');
  let limit = stops.length || missing.length ? 0 : Math.floor((grade.factor * f.monthly) / 1000) * 1000;
  const notes = [];
  if (f.lateBand === '30+' && limit > N(f.p.credit_limit)) { limit = N(f.p.credit_limit); notes.push('متأخرات أكثر من ٣٠ يوم: لا رفع للحد'); }
  return { total, grade: grade.g, factor: grade.factor, suggested: limit, items, stops, missing, notes, monthly: f.monthly };
}

const saved = (code) => ((D.getSettings().credit_assess || {})[code]) || null;
function view(code) {
  const f = facts(code); if (!f) return null;
  const s = saved(code); const answers = (s && s.answers) || {};
  // UJ-NEW-17: نتيجة I-Score الآلية (لو موجودة وحديثة) بتحل محل الإجابة اليدوية في الحساب.
  // القاعدة: الإجابات المخزنة ما تتغيّرش — التبديل في الحساب المعروض بس، ومصدره مكتوب في الرد.
  const auto = ISC.of(code);
  const fresh = !!(auto && !auto.stale);
  const eff = fresh ? Object.assign({}, answers, { iscore: auto.band }) : answers;
  const gate = EXT.state('ISCORE');
  return { client: code, name: f.p.name, current_limit: N(f.p.credit_limit), answers, iscore_gate: gate,
    iscore_auto: Object.assign({ configured: ISC.configured(), missing: ISC.missing(), available: gate.available }, auto || {}),
    iscore_source: fresh ? 'api' : (answers.iscore ? 'manual' : 'none'),
    saved_at: s ? s.at : null, saved_by: s ? s.by : null, questions: QUESTIONS.map((q) => ({ k: q.k, l: q.l, opts: q.opts.map((o) => [o[0], o[1]]) })), result: score(f, eff) };
}

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid }) {
  if (p[0] !== 'credit-score') return false;
  if (!['admin', 'reviewer', 'executive', 'fin_mgr', 'accountant'].includes(u.role)) throw forbid('التقييم الائتماني للإدارة والحسابات');
  const body = method === 'POST' ? ((await readBody(req, 5000)) || {}) : {};
  // بند خارجي ٧: استعلام I-Score محتاج اتفاقية — مقفول = رسالة واضحة، مش خطأ ولا ٢٠٠ كاذبة
  if (method === 'POST' && body && body.answers && body.answers.iscore && !EXT.enabled('ISCORE')) return send(res, 409, EXT.notAvailable('ISCORE')), true;
  // UJ-NEW-17: سحب النتيجة من I-Score. مقفول = ٤٠٩ بالرسالة · مفتوح بلا اعتماد = ٤٠٩ بقايمة الناقص · نجاح = تخزين + تدقيق
  if (method === 'POST' && p[1] === 'iscore-refresh') {
    if (!['admin', 'executive', 'fin_mgr'].includes(u.role)) throw forbid('تحديث I-Score لمدير النظام أو المدير المالي');
    if (!EXT.enabled('ISCORE')) return send(res, 409, EXT.notAvailable('ISCORE')), true;
    const mis = ISC.missing();
    if (mis.length) return send(res, 409, { error: 'ربط I-Score ناقص: ' + mis.join(' · '), error_en: 'I-Score link is not configured yet: ' + mis.join(' · '), code: 'ISCORE_NOT_CONFIGURED', missing: mis }), true;
    const code0 = String(body.client || url.searchParams.get('client') || '');
    // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
    const row = code0 ? (D.db.prepare('SELECT * FROM parties WHERE code=?').get(code0) || {}) : {};
    if (!row.code) return send(res, 409, { error: 'العميل غير موجود', error_en: 'Client not found', code: 'CLIENT_NOT_FOUND' }), true;
    try {
      const rec = await ISC.refresh(code0, u, { party: row });
      return send(res, 200, { ok: true, iscore: rec, view: view(code0) }), true;
    } catch (e) {
      const EN = { ISCORE_NOT_CONFIGURED: 'I-Score link is not configured yet: ', ISCORE_NO_ID: 'The client has no national ID or commercial registration to query', ISCORE_SUBMIT_FAILED: 'I-Score rejected the request', ISCORE_RESULT_FAILED: 'I-Score returned no result', ISCORE_BAD_RESPONSE: 'I-Score response has no request id', ISCORE_NO_SCORE: 'I-Score response has no readable score', ISCORE_NO_FETCH: 'Network is not available in this environment' };
      const en = EN[e.code] ? (EN[e.code] + (e.code === 'ISCORE_NOT_CONFIGURED' ? (e.missing || []).join(' · ') : '')) : 'I-Score refresh failed';
      return send(res, 409, { error: e.message, error_en: en, code: e.code || 'ISCORE_FAILED', missing: e.missing || [] }), true;
    }
  }
  const code = String(body.client || url.searchParams.get('client') || '');
  if (!view(code)) throw bad('العميل غير موجود');
  if (method === 'GET') return send(res, 200, view(code)), true;
  if (method !== 'POST') return false;
  if (p[1] === 'apply') {
    if (u.role !== 'admin' && u.role !== 'fin_mgr') throw forbid('اعتماد حد الائتمان لمدير النظام أو المدير المالي فقط');
    const v = view(code); const r = v.result;
    if (!v.saved_at) throw bad('جاوب على الأسئلة واحفظ التقييم الأول');
    const limit = body.limit == null || body.limit === '' ? r.suggested : Number(body.limit);
    if (!Number.isFinite(limit) || limit < 0) throw bad('الحد لازم يكون رقم صفر أو أكبر');
    const why = String(body.reason || '').trim();
    if (limit > r.suggested && why.length < 5) throw bad('الحد أعلى من المقترح (' + r.suggested.toLocaleString('en-US') + '). اكتب سبب الاستثناء.');
    D.tx(() => {
      D.update('parties', code, { credit_limit: limit, trusted: limit > 0 ? 'نعم' : 'لا' }, u.username);
      D.audit(u.username, 'credit_change', 'parties', code, { field: 'credit_limit', from: v.current_limit, to: limit, suggested: r.suggested, score: r.total, grade: r.grade, reason: why.slice(0, 200) || undefined, at: D.now() });
    });
    return send(res, 200, view(code)), true;
  }
  const answers = {};
  for (const q of QUESTIONS) {
    const a = (body.answers || {})[q.k];
    if (a == null || a === '') continue;
    if (!q.opts.some((o) => o[0] === a)) throw bad('إجابة غير معروفة: ' + q.l);
    answers[q.k] = a;
  }
  D.setSetting('credit_assess', Object.assign({}, D.getSettings().credit_assess || {}, { [code]: { answers, at: D.now(), by: u.username } }));
  D.audit(u.username, 'credit_assess', 'parties', code, answers);
  return send(res, 200, view(code)), true;
}

module.exports = { QUESTIONS, GRADES, facts, score, route };
