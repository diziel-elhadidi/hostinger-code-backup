'use strict';
// ============================================================================
// docscore.js — نسبة توثيق الكيان: الحساب، البوابات، المستندات الاختيارية،
// مين بيشوف النسبة، نسبة المشروع، تقرير النواقص، والاعتماد قبل الاحتساب.
// البنود: UJ-SCORE-01 · 01-4 · 02 · 03 · 03-1 · 03-2 · 04 · 05 · 05-1 · 06 · 07 · 08
// ----------------------------------------------------------------------------
// القواعد:
//  • كل وزن وكل حد أدنى وكل مدة من الإعدادات (settings.docscore) — مفيش رقم محسوب مكتوب هنا.
//  • المستند مابيتحسبش في النسبة إلا بعد اعتماد بشري (جدول docscore_approvals).
//  • المصادر: مرفق معتمد من جدول attachments، أو حقل مسجّل في الكيان نفسه (زي تاريخ انتهاء التأمين).
//  • مفيش أي أثر مالي: النسبة قراءة + اعتماد مستند + بوابة إسناد. مفيش حركة فلوس.
//  • كل نص للواجهة عربي وإنجليزي (مفيش مفتاح داخلي بيتعرض).
// ============================================================================
let ENV = {};
function D() { return ENV.D || require('./db'); }
function NT() { try { return ENV.NT || require('./notify'); } catch (e) { return null; } }

const KEY = 'docscore';

// المطلوب لكل كيان + الوزن لكل مستند + البوابات + مين بيشوف — دي القيم الافتراضية
// اللي بتتزرع في الإعدادات أول مرة، وبعد كده تتعدل من الإعدادات نفسها.
const DEFAULTS = {
  requirements: {
    trucks: [
      { k: 'insurance', ar: 'التأمين', en: 'Insurance', w: 30, req: true, any: [{ kind: 'التأمين' }, { field: 'insurance_exp', valid: 'future' }] },
      { k: 'truck_licence', ar: 'رخصة العربية', en: 'Truck licence', w: 25, req: true, any: [{ kind: 'رخصة عربية' }, { kind: 'رخصة العربية' }, { field: 'head_exp', valid: 'future' }] },
      { k: 'ownership', ar: 'إثبات الملكية أو التوكيل', en: 'Ownership or power of attorney', w: 15, req: true, any: [{ kind: 'إثبات ملكية' }, { kind: 'توكيل' }] },
      { k: 'photos', ar: 'صور العربية', en: 'Truck photos', w: 10, req: true, any: [{ kind: 'صورة العربية — أمامي' }] },
      { k: 'gps', ar: 'جهاز التتبع', en: 'GPS device', w: 10, req: false, any: [{ field: 'gps_no', valid: 'filled' }] },
      { k: 'trailer_licence', ar: 'رخصة المقطورة', en: 'Trailer licence', w: 10, req: false, any: [{ kind: 'رخصة مقطورة' }, { kind: 'رخصة المقطورة' }] }
    ],
    drivers: [
      { k: 'national_id', ar: 'الرقم القومي', en: 'National ID', w: 25, req: true, any: [{ field: 'national_id', valid: 'national_id' }, { kind: 'صورة الرقم القومي' }, { kind: 'بطاقة الرقم القومي' }, { kind: 'بطاقة / سجل تجاري' }] },   // PERMS/DOC-17: النوع اللي رفع السواق بيقبله فعلًا لازم يعدّي البند — من غير ما نخلط السجل التجاري بالرقم القومي في attachkinds
      { k: 'driver_licence', ar: 'رخصة القيادة', en: 'Driving licence', w: 25, req: true, any: [{ kind: 'رخصة قيادة' }, { kind: 'رخصة القيادة' }, { field: 'license_no', valid: 'filled' }] },
      { k: 'face', ar: 'صورة الوش المعتمدة', en: 'Approved face photo', w: 20, req: true, any: [{ field: 'face_ref_approved', valid: 'filled' }] },
      { k: 'driver_licence_exp', ar: 'تاريخ انتهاء الرخصة', en: 'Licence expiry', w: 15, req: true, any: [{ field: 'license_exp', valid: 'future' }] },
      { k: 'criminal', ar: 'صحيفة الحالة الجنائية', en: 'Criminal record', w: 10, req: false, any: [{ kind: 'صحيفة الحالة الجنائية' }] },
      { k: 'medical', ar: 'الفحص الطبي', en: 'Medical check', w: 5, req: false, any: [{ kind: 'فحص طبي' }] }
    ],
    // PARTY-DOCS-ARE-TWO (قرار محمد ٣١ ديسمبر ٢٠٢٦، عبر main): ورق العميل المطلوب = **٢ بس**:
    //   السجل التجاري + البطاقة الضريبية — ودي نفس القايمة اللي بوابة الطلب بتمنع عليها فعلًا
    //   (idverify.requirements('client','شركة') = [CR, TAX] · reqquote.clientDocs). البوابة كانت صح،
    //   والتقرير والشاشة كانوا غلط (٤ و٥). «بطاقة الممثل القانوني» و«عقد التوريد الموقّع» بقوا **اختياريين**:
    //   لسه بيتحسبوا لو موجودين ومعتمدين (بيزودوا النسبة)، بس مابيمنعوش الطلب ومش في «الناقص».
    parties: [
      { k: 'commercial_reg', ar: 'السجل التجاري', en: 'Commercial register', w: 40, req: true, any: [{ kind: 'السجل التجاري' }, { field: 'commercial_reg', valid: 'filled' }] },
      { k: 'tax', ar: 'البطاقة الضريبية', en: 'Tax card', w: 40, req: true, any: [{ kind: 'البطاقة الضريبية' }, { field: 'tax_no', valid: 'filled' }] },
      { k: 'id', ar: 'بطاقة الممثل القانوني', en: 'Legal representative ID', w: 10, req: false, any: [{ kind: 'صورة البطاقة' }, { field: 'national_id', valid: 'national_id' }] },
      { k: 'contract', ar: 'عقد التوريد الموقّع', en: 'Signed supply contract', w: 10, req: false, any: [{ kind: 'عقد توريد' }, { kind: 'عقد' }] },
      { k: 'bank_letter', ar: 'خطاب بنكي', en: 'Bank letter', w: 0, req: false, any: [{ kind: 'خطاب بنكي' }] }
    ]
  },
  gates: { trucks: { min: 70 }, drivers: { min: 60 } },
  project: { min: 70 },
  visibility: { admin: 'full', executive: 'full', data: 'full', fin_mgr: 'full', operations: 'score', sales: 'score', accountant: 'score', reviewer: 'score', driver: 'own', portal: 'own_truck', agent: 'none' },
  approval: { require: true, expiry_warn_days: 30 }
};

function cfg() {
  const d = D(); const st = (d.getSettings && d.getSettings()) || {}; const cur = st[KEY] || {};
  const out = {
    requirements: cur.requirements || DEFAULTS.requirements,
    gates: Object.assign({}, DEFAULTS.gates, cur.gates || {}),
    project: Object.assign({}, DEFAULTS.project, cur.project || {}),
    visibility: Object.assign({}, DEFAULTS.visibility, cur.visibility || {}),
    approval: Object.assign({}, DEFAULTS.approval, cur.approval || {})
  };
  if (!cur.requirements || !cur.gates || !cur.visibility) { try { d.setSetting(KEY, Object.assign({}, DEFAULTS, cur, out)); } catch (e) {} }
  // DOCS-GATE-MIN-SETTING (٣٠ ديسمبر، أمر محمد عبر main): الحد من الإعدادات بدل ثابت في الكود.
  // الافتراضي يفضل ٧٠/٦٠ — مفتاح غايب أو غير رقمي = الافتراضي، مفيش تغيير سلوك.
  const _mt = Number(st.docs_gate_min_trucks), _md = Number(st.docs_gate_min_drivers);
  if (Number.isFinite(_mt) && _mt >= 0) out.gates.trucks = Object.assign({}, out.gates.trucks, { min: _mt });
  if (Number.isFinite(_md) && _md >= 0) out.gates.drivers = Object.assign({}, out.gates.drivers, { min: _md });
  return out;
}

function ensure() {
  const d = D();
  d.db.exec(`CREATE TABLE IF NOT EXISTS docscore_approvals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT NOT NULL,
    attachment_id INTEGER, state TEXT NOT NULL, expires_at TEXT,
    by_user TEXT, at TEXT, note TEXT)`);
  d.db.exec('CREATE INDEX IF NOT EXISTS docscore_appr_ref ON docscore_approvals(entity, ref_code, kind)');
}

const KINDS = ['trucks', 'drivers', 'parties'];
const KIND_AR = { trucks: 'عربية', drivers: 'سواق', parties: 'طرف' };
const KIND_EN = { trucks: 'Truck', drivers: 'Driver', parties: 'Party' };

function todayISO() { return new Date().toISOString().slice(0, 10); }
function daysTo(iso) { const t = Date.parse(String(iso || '').slice(0, 10)); if (!Number.isFinite(t)) return null; return Math.round((t - Date.parse(todayISO())) / 86400000); }

function rowOf(kind, code) {
  const d = D();
  try { return d.db.prepare('SELECT * FROM "' + kind + '" WHERE code=?').get(String(code)) || null; } catch (e) { return null; }
}
function attachmentsOf(kind, code) {
  const d = D();
  try { return d.db.prepare('SELECT * FROM attachments WHERE entity=? AND ref_code=?').all(kind, String(code)); } catch (e) { return []; }
}
function approvalsOf(kind, code) {
  ensure();
  try { return D().db.prepare('SELECT * FROM docscore_approvals WHERE entity=? AND ref_code=?').all(kind, String(code)); } catch (e) { return []; }
}

// ---------- حالة بند واحد: معتمد / مستني اعتماد / منتهي / ناقص ----------
function fieldOk(row, f) {
  if (!row) return false;
  const v = row[f.field];
  if (f.valid === 'future') { const dd = daysTo(v); return dd != null && dd >= 0; }
  if (f.valid === 'national_id') return /^\d{14}$/.test(String(v || '').trim());
  return !!String(v == null ? '' : v).trim();
}
function stateOf(req, row, atts, appr) {
  const _CK = (k) => { try { return require('./attachkinds').canonKind(k, null) || String(k || ''); } catch (e) { return String(k || ''); } };   // ٢٢ ديسمبر: تطبيع نوع المرفق قبل المطابقة
  const mine = atts.filter((a) => req.any.some((s) => s.kind && _CK(a.kind) === _CK(s.kind)));
  const apOf = (a) => appr.filter((p) => Number(p.attachment_id) === Number(a.id)).sort((x, y) => String(y.at).localeCompare(String(x.at)) || (Number(y.id) || 0) - (Number(x.id) || 0))[0] || null;   // نفس المللي ثانية: الأحدث رقمًا هو الأخير
  // DOCSCORE-REVIEW-IS-APPROVAL (٣١ ديسمبر ٢٠٢٦، أمر main: «الاعتماد واحد والمصدر واحد»):
  //   المرفق اللي اتعتمد من مسار المراجعة (attachments.review = «معتمد») كان بيتحسب **صفر** هنا
  //   لحد ما يتعمل له سطر تاني في docscore_approvals — يعني نفس المستند «معتمد» عند بوابة الطلب
  //   (reqquote.clientDocs) و«ناقص» في النسبة، والحساب اللي ورفه مكتمل يبان «٢ من ٤».
  //   القاعدة دلوقتي: سطر docscore_approvals لو موجود هو الحاكم (الأخص والأحدث)، ومن غيابه
  //   اعتماد المراجعة كافي. اعتماد واحد، ومصدر واحد، ومفيش عدّ مزدوج.
  const REVIEW_OK = 'معتمد';
  const revOf = (x) => String((x.a && x.a.review) == null ? '' : (x.a && x.a.review)).trim();
  const apOk = (x) => (x.p ? String(x.p.state) === 'معتمد' : revOf(x) === REVIEW_OK);
  const expOf = (x) => (x.p && x.p.expires_at) || (x.a && x.a.expiry) || null;
  const approved = mine.map((a) => ({ a, p: apOf(a) })).filter(apOk);
  const expired = approved.filter((x) => { const e = expOf(x); return e && (daysTo(e) == null || daysTo(e) < 0); });
  const live = approved.filter((x) => expired.indexOf(x) < 0);
  if (live.length) return { state: 'ok', how: 'attachment', attachment_id: live[0].a.id, expires_at: expOf(live[0]) };
  if (expired.length) return { state: 'expired', how: 'attachment', attachment_id: expired[0].a.id, expires_at: expOf(expired[0]) };
  for (const s of req.any) if (s.field && fieldOk(row, s)) return { state: 'ok', how: 'field', field: s.field };
  if (mine.length) return { state: 'pending', how: 'attachment', attachment_id: mine[0].id, waiting: mine.length };
  const fieldExpired = req.any.some((s) => s.field && s.valid === 'future' && daysTo(row && row[s.field]) != null && daysTo(row[s.field]) < 0);
  if (fieldExpired) return { state: 'expired', how: 'field', field: req.any.find((s) => s.field && s.valid === 'future').field };
  return { state: 'missing', how: null };
}

// ---------- الشارات الأربعة (UJ-SCORE-02) ----------
// قرار محمد ١٩ ديسمبر ٣:٠٧م: أقل من ٥٠ ضعيف · ٥٠–٧٩ مقبول · ٨٠–٩٩ موثق · ١٠٠ موثق بالكامل.
// الحدود نفسها من الإعدادات (settings.docscore.badges) — مفيش رقم مكتوب هنا.
const BADGES = [
  { min: 100, ar: 'موثق بالكامل', en: 'Fully documented', tone: 'ok' },
  { min: 80, ar: 'موثق', en: 'Documented', tone: 'ok' },
  { min: 50, ar: 'مقبول', en: 'Acceptable', tone: 'warn' },
  { min: 0, ar: 'ضعيف', en: 'Weak', tone: 'bad' }
];
function badgeList() {
  const cur = (D().getSettings && D().getSettings() || {})[KEY] || {};
  const list = Array.isArray(cur.badges) && cur.badges.length ? cur.badges : BADGES;
  return list.map((b) => ({ min: Number(b.min) || 0, ar: String(b.ar || ''), en: String(b.en || ''), tone: String(b.tone || 'warn') }))
    .sort((a, b) => b.min - a.min);
}
function badge(score) {
  if (score == null || score === '') return { ar: '—', en: '—', tone: 'bad', min: null };   // نسبة مش معروفة — مفيش شارة
  const s = Number(score);
  if (!Number.isFinite(s)) return { ar: '—', en: '—', tone: 'bad', min: null };
  const list = badgeList();
  const b = list.find((x) => s >= x.min) || list[list.length - 1] || { ar: '—', en: '—', tone: 'bad', min: null };
  return { ar: b.ar, en: b.en, tone: b.tone, min: b.min };
}

// ---------- النسبة ----------
function compute(kind, code, opts) {
  if (!KINDS.includes(kind)) throw Object.assign(new Error('نوع غير معروف'), { status: 400 });
  const c = cfg(); const row = rowOf(kind, code);
  if (!row) return null;
  const atts = attachmentsOf(kind, code), appr = approvalsOf(kind, code);
  const reqs = c.requirements[kind] || [];
  const items = reqs.map((r) => { const st = stateOf(r, row, atts, appr); return { k: r.k, ar: r.ar, en: r.en, w: Number(r.w) || 0, req: !!r.req, state: st.state, how: st.how, attachment_id: st.attachment_id || null, field: st.field || null, expires_at: st.expires_at || null, waiting: st.waiting || 0 }; });
  const reqItems = items.filter((i) => i.req), optItems = items.filter((i) => !i.req);
  const maxReq = reqItems.reduce((s, i) => s + i.w, 0) || 1;
  const gotReq = reqItems.filter((i) => i.state === 'ok').reduce((s, i) => s + i.w, 0);
  const optMax = optItems.reduce((s, i) => s + i.w, 0);
  const optGot = optItems.filter((i) => i.state === 'ok').reduce((s, i) => s + i.w, 0);
  // الأوزان من الإعدادات: الإجباري لوحده ما بيوصلش ١٠٠ — الاختياري بيكمّل. المجموع بيتظبط على ١٠٠.
  const allMax = (maxReq + optMax) || 1;
  const score = Math.min(100, Math.round(((gotReq + optGot) / allMax) * 1000) / 10);
  const missing = items.filter((i) => i.state !== 'ok' && i.req).map((i) => i.ar);
  const missing_codes = items.filter((i) => i.state !== 'ok' && i.req).map((i) => i.k);
  const pending = items.filter((i) => i.state === 'pending').map((i) => i.ar);
  const expired = items.filter((i) => i.state === 'expired').map((i) => ({ ar: i.ar, en: i.en, field: i.field, attachment_id: i.attachment_id }));
  // القرب من الانتهاء: مستند معتمد بتاريخ انتهاء، أو تاريخ مسجّل في الكيان نفسه (زي انتهاء الرخصة)
  const warnN = Number(c.approval.expiry_warn_days);
  const soonOf = (i) => {
    const fv = i.field ? String(row[i.field] == null ? '' : row[i.field]) : '';
    const d = i.expires_at ? daysTo(i.expires_at) : (/^\d{4}-\d{2}-\d{2}/.test(fv) ? daysTo(fv) : null);   // تاريخ فعلي بس، مش رقم رخصة
    if (d == null || d > warnN) return null;
    return { ar: i.ar, en: i.en, expires_at: i.expires_at || String(row[i.field] || '').slice(0, 10), days: d };
  };
  const soon = items.filter((i) => i.state === 'ok').map(soonOf).filter(Boolean);
  const out = {
    entity: kind, entity_ar: KIND_AR[kind], entity_en: KIND_EN[kind], code: String(code),
    name: String(row.name || row.head_plate || row.code || code),
    score, items, missing, missing_codes, pending, expired, expiring_soon: soon,
    required_done: reqItems.filter((i) => i.state === 'ok').length, required_total: reqItems.length,
    optional_done: optItems.filter((i) => i.state === 'ok').length, optional_total: optItems.length, optional_max: optMax,
    approved_required: c.approval.require, at: new Date().toISOString()
  };
  out.badge = badge(score); out.badge_ar = out.badge.ar; out.badge_en = out.badge.en;
  const g = c.gates[kind];
  if (g) { out.gate = { min: Number(g.min) || 0, ok: score >= (Number(g.min) || 0) }; out.gate_ar = out.gate.ok ? 'العدّاد مفتوح' : 'العدّاد مقفول'; out.gate_en = out.gate.ok ? 'Gate open' : 'Gate closed'; }
  return out;
}

// ---------- البوابات: بوابة العربية وبوابة السواق ----------
function gate(kind, code) {
  const c = compute(kind, code);
  if (!c) return { entity: kind, code, ok: false, score: null, min: null, why: 'السجل غير موجود', why_en: 'Record not found' };
  const g = c.gate || { min: 0, ok: true };
  return { entity: kind, code: String(code), ok: !!g.ok, score: c.score, min: g.min, missing: c.missing, pending: c.pending, expired: c.expired,
    why: g.ok ? '' : 'نسبة التوثيق ' + c.score + '٪ أقل من الحد ' + g.min + '٪ — الناقص: ' + (c.missing.join('، ') || 'مستندات مستنية اعتماد'),
    why_en: g.ok ? '' : 'Documentation score ' + c.score + '% is below the minimum ' + g.min + '%' };
}
// DOCSGATE-CATCH-OPENS-GATE: server.js كان بيلفّ نداء البوابة في try/catch فاضي
// (`catch (e) { return; }`) — أي خطأ في حساب التوثيق كان بيفتح البوابة ويسيب الإسناد يعدي.
// دلوقتي الخطأ بيقفلها: بيتسجل في التدقيق والطلب بيترفض برسالة مفهومة.
// impl اختياري للحقن في التيست.
function gateStrict(kind, code, impl) {
  const c = String(code == null ? '' : code).trim();
  if (!c) return null;
  const f = typeof impl === 'function' ? impl : gate;
  try { return f(kind, c); }
  catch (e) {
    try { D().audit('system', 'docgate_error', kind, c, { err: String((e && e.message) || e).slice(0, 200) }); } catch (e2) {}
    const who = kind === 'trucks' ? 'العربية' : kind === 'drivers' ? 'السواق' : 'السجل';
    const x = new Error('تعذر حساب توثيق ' + who + ' ' + c + ' — الإسناد متوقف لحد ما المشكلة تتصلح. (' + String((e && e.message) || e).slice(0, 120) + ')');
    x.status = 400; x.code = 'DOCGATE_ERROR';
    throw x;
  }
}

function assertGate(kind, code) {
  const g = gate(kind, code);
  if (!g.ok) throw Object.assign(new Error(g.why || 'البوابة مقفولة'), { status: 400, gate: g });
  return g;
}

// ---------- نسبة المشروع (من نقلاته: عربياته وسواقينه) ----------
function projectScore(code) {
  const d = D();
  let ops = [];
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  try { ops = d.db.prepare('SELECT o.* FROM operations o JOIN offers f ON f.code=o.offer WHERE f.project=?').all(String(code)); } catch (e) { ops = []; }
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  if (!ops.length) { try { ops = d.db.prepare('SELECT o.* FROM operations o JOIN tasks t ON t.operation=o.code WHERE t.project=?').all(String(code)); } catch (e) { ops = []; } }
  const trucks = [...new Set(ops.map((o) => o.truck).filter(Boolean))];
  const drivers = [...new Set(ops.map((o) => o.driver).filter(Boolean))];
  const tc = trucks.map((t) => compute('trucks', t)).filter(Boolean);
  const dc = drivers.map((x) => compute('drivers', x)).filter(Boolean);
  const avg = (arr) => arr.length ? Math.round((arr.reduce((s, x) => s + x.score, 0) / arr.length) * 10) / 10 : null;
  const ts = avg(tc), ds = avg(dc);
  const parts = [ts, ds].filter((v) => v != null);
  const score = parts.length ? Math.round((parts.reduce((s, v) => s + v, 0) / parts.length) * 10) / 10 : 0;
  const min = Number(cfg().project.min) || 0;
  return { project: String(code), score, min, ok: score >= min, trips: ops.length,
    trucks: tc.map((x) => ({ code: x.code, name: x.name, score: x.score, missing: x.missing })).sort((a, b) => a.score - b.score),
    drivers: dc.map((x) => ({ code: x.code, name: x.name, score: x.score, missing: x.missing })).sort((a, b) => a.score - b.score),
    weakest: [...tc.map((x) => ({ entity: 'trucks', code: x.code, score: x.score })), ...dc.map((x) => ({ entity: 'drivers', code: x.code, score: x.score }))].sort((a, b) => a.score - b.score).slice(0, 5),
    at: new Date().toISOString() };
}

// ---------- تقرير النواقص ----------
function report(opts) {
  const o = opts || {}; const c = cfg();
  const kinds = o.kind ? [String(o.kind)] : KINDS;
  const limit = Math.max(1, Math.min(1000, Number(o.limit) || 300));
  const below = o.below == null ? null : Number(o.below);
  const rows = []; const byKind = {}; const byDoc = {};
  for (const kind of kinds) {
    let list = [];
    try { list = D().db.prepare('SELECT * FROM "' + kind + '"').all(); } catch (e) { list = []; }
    for (const r of list) {
      if (r.is_archived) continue;
      const s = compute(kind, r.code); if (!s) continue;
      if (s.score >= 100) continue;
      if (below != null && s.score >= below) continue;
      rows.push({ entity: kind, entity_ar: KIND_AR[kind], code: s.code, name: s.name, score: s.score, badge: s.badge, missing: s.missing, pending: s.pending, expired: s.expired.map((e) => e.ar), gate_min: s.gate ? s.gate.min : null, gate_ok: s.gate ? s.gate.ok : null });
      byKind[kind] = byKind[kind] || { label: KIND_AR[kind], count: 0, sum: 0 };
      byKind[kind].count++; byKind[kind].sum += s.score;
      for (const m of s.missing.concat(s.pending)) byDoc[m] = (byDoc[m] || 0) + 1;
    }
  }
  rows.sort((a, b) => a.score - b.score);
  const out = { at: new Date().toISOString(), total: rows.length, rows: rows.slice(0, limit), truncated: rows.length > limit,
    by_kind: Object.keys(byKind).map((k) => ({ entity: k, label: byKind[k].label, count: byKind[k].count, avg: Math.round((byKind[k].sum / byKind[k].count) * 10) / 10 })),
    by_doc: Object.keys(byDoc).map((k) => ({ doc: k, count: byDoc[k] })).sort((a, b) => b.count - a.count) };
  return out;
}

// ---------- مين بيشوف النسبة ----------
function levelOf(role) { return cfg().visibility[String(role || '')] || 'none'; }
function canSee(role) { return levelOf(role) !== 'none'; }
function view(role, c) {
  const lvl = levelOf(role);
  if (!c || lvl === 'none') return null;
  const base = { entity: c.entity, entity_ar: c.entity_ar, entity_en: c.entity_en, code: c.code, name: c.name, score: c.score, missing: c.missing, badge: c.badge || badge(c.score), gate: c.gate || null, at: c.at };
  if (lvl === 'score') return Object.assign(base, { pending: c.pending, required_done: c.required_done, required_total: c.required_total, optional_done: c.optional_done, optional_total: c.optional_total });
  if (lvl === 'own' || lvl === 'own_truck') return Object.assign(base, { items: c.items.map((i) => ({ ar: i.ar, en: i.en, state: i.state, req: i.req })) });
  return c;   // full
}

// ---------- نسبة توثيق الحساب (قرار محمد 282241170 — ٢٨ ديسمبر ٢٠٢٦) ----------
// «كل الحسابات تاخد نسبة توثيق» · الإعفاء من العربون = فئة «شركة» + بيانات كاملة، و١٠٠٪ بس تعفي.
// القايمة من قراره بالحرف: الشركة/المقاول/المكتب = السجل التجاري · البطاقة الضريبية · العنوان · تليفون موثّق · عقد موقّع.
// الفرد = الرقم القومي · تليفون موثّق. النسبة بتتحسب من المخزَّن، مفيش إدخال يدوي ومفيش اعتماد بشري في الطريق.
const _filled = (v) => !!String(v == null ? '' : v).trim();
function _phoneVerified(party) {
  if (!_filled(party.phone)) return false;                       // الرقم نفسه لازم يكون مكتوب على الحساب
  try {
    const rows = D().db.prepare("SELECT id, phone_verified FROM users WHERE party=? AND COALESCE(active,1)=1").all(String(party.code));
    for (const u of rows) {
      const v = String(u.phone_verified == null ? '' : u.phone_verified).trim().toLowerCase();
      if (v === '1' || v === 'true' || v === 'yes' || v === 'نعم') return true;
      try { const pv = D().db.prepare('SELECT status FROM phone_verify WHERE user_id=?').get(u.id); if (pv && String(pv.status) === 'used') return true; } catch (e) {}
    }
  } catch (e) {}
  return false;
}
function _signedContract(code) {
  try {
    const r = D().db.prepare("SELECT id FROM client_contracts WHERE party_code=? AND signed_at IS NOT NULL AND TRIM(COALESCE(signed_at,''))<>'' LIMIT 1").get(String(code || ''));
    return !!r;
  } catch (e) { return false; }
}
// PARTY-DOCS-ARE-TWO (قرار محمد ٣١ ديسمبر ٢٠٢٦، عبر main): نسبة توثيق حساب الشركة بتتحسب من **نفس الورقين**
//   اللي البوابة بتمنع عليهم: السجل التجاري + البطاقة الضريبية. العنوان/التليفون الموثّق/العقد الموقّع
//   خرجوا من «المطلوب» (كانوا بيلزّموا الشاشة بـ«٠ من ٥» على حساب ورفه مكتمل).
const PARTY_FIELDS = {
  company: [
    { k: 'commercial_reg', ar: 'السجل التجاري', en: 'Commercial register' },
    { k: 'tax_card', ar: 'البطاقة الضريبية', en: 'Tax card' }
  ],
  individual: [
    { k: 'national_id', ar: 'الرقم القومي', en: 'National ID' },
    { k: 'phone_verified', ar: 'تليفون موثّق', en: 'Verified phone' }
  ]
};
// PARTY-DOCS-ARE-TWO: الورق المرفوع والمعتمد على الطرف بيتحسب زي الحقل المسجّل بالظبط.
//   قبل كده الشاشة كانت بتقرا حقول parties بس، فحساب ورفه مرفوع ومعتمد كان يبان «٠ من ٢»
//   والبوابة بتعدّيه — مصدرين بيتخالفوا على نفس الحساب.
const _approvedKinds = (atts, kinds) => (atts || []).some((a) => kinds.indexOf(String((a && a.kind) || '').trim()) > -1 && String((a && a.review) || '').trim() === 'معتمد');
function _partyHas(party, k, atts) {
  switch (k) {
    case 'commercial_reg': return _filled(party.commercial_reg) || _approvedKinds(atts, ['السجل التجاري', 'سجل تجاري']);
    case 'tax_card': return _filled(party.tax_no) || _approvedKinds(atts, ['البطاقة الضريبية', 'بطاقة ضريبية']);
    case 'address': return _filled(party.address);
    case 'phone_verified': return _phoneVerified(party);
    case 'signed_contract': return _signedContract(party.code);
    case 'national_id': return /^\d{14}$/.test(String(party.national_id || '').trim());
    default: return false;
  }
}
// المجموعة من الفئة: فرد = الفردي · شركة/مقاول/مكتب = مجموعة الشركة · أي فئة تانية أو فاضية = مجموعة الشركة (والإعفاء مستحيل لأنها مش «شركة»)
function partyGroup(party) { return String((party && party.client_class) || '').trim() === 'فرد' ? 'individual' : 'company'; }
function partyScore(party, attsIn) {
  const p = party || {};
  const group = partyGroup(p);
  const need = PARTY_FIELDS[group];
  let atts = attsIn;
  if (!atts) { try { atts = attachmentsOf('parties', p.code); } catch (e) { atts = []; } }
  const items = need.map((f) => ({ k: f.k, ar: f.ar, en: f.en, ok: _partyHas(p, f.k, atts) }));
  const done = items.filter((i) => i.ok).length, total = items.length || 1;
  // floor: ٤ من ٥ = ٨٠٪ ومستحيل تقرّب لـ١٠٠ — «١٠٠٪ بس تعفي» مايصحّش يتكسر بالتقريب
  const pct = Math.floor((done / total) * 100);
  const missing = items.filter((i) => !i.ok);
  const cls = String(p.client_class || '').trim();
  return {
    code: String(p.code || ''), group, class: cls, pct, done, total,
    missing: missing.map((i) => i.ar), missing_codes: missing.map((i) => i.k), items,
    exempt: cls === 'شركة' && pct === 100,          // الإعفاء: فئة شركة + ١٠٠٪ — مفيش استثناء
    exempt_reason: cls !== 'شركة' ? (cls ? 'الفئة «' + cls + '» مش معفية' : 'مفيش فئة مكتوبة') : (pct === 100 ? '' : 'ناقص ' + (missing.map((i) => i.ar).join('، ') || 'بيانات'))
  };
}
function partyScoreOf(code) {
  try { const r = D().getRow('parties', String(code || '')); return r ? partyScore(r) : null; } catch (e) { return null; }
}

// ---------- العميل يشوف نسبة العربية المسندة له (UJ-SCORE-05-1) ----------
function clientView(partyCode) {
  const d = D(); let ops = [];
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  try { ops = d.db.prepare("SELECT o.* FROM operations o JOIN offers f ON f.code=o.offer WHERE f.client=? ORDER BY o.id DESC LIMIT 200").all(String(partyCode || '')); } catch (e) { ops = []; }
  const trucks = [...new Set(ops.map((o) => o.truck).filter(Boolean))];
  // الناقص بيتبعت بالكود كمان (missing_codes) — التطبيق بيترجمه من قاموسه، والنص العربي فاضل زي ما هو للتوافق.
  const out = trucks.map((t) => { const c = compute('trucks', t); if (!c) return null; return { truck: t, name: c.name, score: c.score, missing: c.missing, missing_codes: c.missing_codes, ready: c.gate ? c.gate.ok : c.score >= (Number(cfg().gates.trucks.min) || 0) }; }).filter(Boolean);
  // الملاحظة: نص عربي للتوافق + كود ومعاملات للتطبيق (الواجهة الإنجليزية مش بتعرض نص عربي جاهز).
  return { at: new Date().toISOString(), trucks: out, trips: ops.length, note: 'نسبة التوثيق بتاعت العربية المسندة ليك — الناقص بيتظبط مع الشركة قبل التحميل.', note_code: 'client_truck_score', note_params: { trucks: out.length, trips: ops.length } };
}

// ---------- الاعتماد قبل الاحتساب (UJ-SCORE-08) ----------
function approve(o) {
  ensure();
  const entity = String(o.entity || ''), code = String(o.code || ''), kind = String(o.kind || '');
  if (!KINDS.includes(entity) || !code || !kind) throw Object.assign(new Error('نوع أو كود أو مستند ناقص'), { status: 400 });
  if (!rowOf(entity, code)) throw Object.assign(new Error('السجل غير موجود'), { status: 404 });
  // ٢٢ ديسمبر ٢٠٢٦: كان بيقبل اعتماد من غير attachment_id — يتخزن بـNULL، وstateOf بيطابق بالمرفق،
  // فالصف يفضل معلّق للأبد بعد ما الرد يقول «معتمد». الشاشة بتقول خلصت والمستند مااتعتمدش.
  if (o.attachment_id == null || String(o.attachment_id).trim() === '') throw Object.assign(new Error('رقم المرفق (attachment_id) مطلوب لاعتماد المستند — من غيره الاعتماد ما بيربطش بمستند.'), { status: 400 });
  const attId = Number(o.attachment_id);
  if (!Number.isInteger(attId) || attId <= 0) throw Object.assign(new Error('رقم المرفق غير صالح'), { status: 400 });
  { const own = attachmentsOf(entity, code).find((a) => Number(a.id) === attId); if (!own) throw Object.assign(new Error('المرفق غير موجود على السجل ده'), { status: 404 }); }
  const at = new Date().toISOString();
  D().db.prepare('INSERT INTO docscore_approvals(entity, ref_code, kind, attachment_id, state, expires_at, by_user, at, note) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(entity, code, kind, attId, 'معتمد', o.expires_at || null, String(o.by || ''), at, String(o.note || '').slice(0, 300));
  // DOC-SINGLE-SOURCE (٣٠ ديسمبر ٢٠٢٦): الاعتماد كان بيتكتب في docscore_approvals بس، وحارس الإسناد
  // (assigngate: FACE_SQL / approvedDoc) بيقرا attachments.review — فمستند معتمد كان بيبان «مستني اعتماد».
  // المصدر واحد دلوقتي: نفس المرفق بيتكتب فيه الحكم، وصف docscore_approvals يفضل أثر التدقيق.
  try { D().db.prepare("UPDATE attachments SET review='معتمد', review_by=?, review_at=?, review_note=? WHERE id=?").run(String(o.by || ''), at, String(o.note || '').slice(0, 200) || null, attId); D().bump(); } catch (e) { }
  try { D().audit(String(o.by || ''), 'doc_approved', entity, code, { kind, attachment_id: attId, expires_at: o.expires_at || null }); } catch (e) {}
  return { ok: true, entity, code, kind, attachment_id: attId, state: 'معتمد', at, score: compute(entity, code) };
}
function reject(o) {
  ensure();
  const entity = String(o.entity || ''), code = String(o.code || ''), kind = String(o.kind || '');
  if (!KINDS.includes(entity) || !code || !kind) throw Object.assign(new Error('نوع أو كود أو مستند ناقص'), { status: 400 });
  const attId = o.attachment_id == null ? null : Number(o.attachment_id);
  const at = new Date().toISOString();
  D().db.prepare('INSERT INTO docscore_approvals(entity, ref_code, kind, attachment_id, state, expires_at, by_user, at, note) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(entity, code, kind, attId, 'مرفوض', null, String(o.by || ''), at, String(o.note || '').slice(0, 300));
  // DOC-SINGLE-SOURCE: الرفض كذلك — الحارس بيقرا attachments.review، فالحكم لازم يوصله.
  if (attId) { try { D().db.prepare("UPDATE attachments SET review='مرفوض', review_by=?, review_at=?, review_note=? WHERE id=?").run(String(o.by || ''), at, String(o.note || '').slice(0, 200) || null, attId); D().bump(); } catch (e) { } }
  try { D().audit(String(o.by || ''), 'doc_rejected', entity, code, { kind, attachment_id: attId, note: String(o.note || '').slice(0, 300) }); } catch (e) {}
  return { ok: true, entity, code, kind, state: 'مرفوض', at, score: compute(entity, code) };
}

// ---------- التحديث التلقائي (UJ-SCORE-01-4) ----------
// النسبة نفسها بتتحسب لحظة القراءة، فمفيش رقم قديم مخزّن. اللي ناقص هو الإشعار:
// المستند قرّب ينتهي أو انتهى، حد لازم يعرف قبل ما البوابة تقفل على النقلة.
// إشعار واحد في اليوم لكل مستند (مفتاح في الإعدادات) — مفيش تكرار.
const SWEEP_KEY = 'docscore_sweep';
function sweep(opts) {
  const o = opts || {};
  const c = cfg();
  const warnDays = Number(o.warn_days != null ? o.warn_days : c.approval.expiry_warn_days) || 30;
  const st = (D().getSettings && D().getSettings() || {})[SWEEP_KEY] || {};
  const day = todayISO();
  const seen = (st.day === day ? st.seen : {}) || {};
  const out = { at: new Date().toISOString(), day, warn_days: warnDays, expiring: [], expired: [], notified: 0 };
  for (const kind of KINDS) {
    let list = [];
    try { list = D().db.prepare('SELECT * FROM "' + kind + '"').all(); } catch (e) { list = []; }
    for (const r of list) {
      if (r.is_archived) continue;
      const s = compute(kind, r.code); if (!s) continue;
      for (const e of s.expired) out.expired.push({ entity: kind, entity_ar: s.entity_ar, code: s.code, name: s.name, doc: e.ar, expires_at: e.expires_at || null, score: s.score, badge: s.badge });
      for (const e of s.expiring_soon) if (Number(e.days) <= warnDays) out.expiring.push({ entity: kind, entity_ar: s.entity_ar, code: s.code, name: s.name, doc: e.ar, expires_at: e.expires_at, days: e.days, score: s.score, badge: s.badge });
    }
  }
  const fresh = out.expired.map((x) => ({ x, why: 'expired' })).concat(out.expiring.map((x) => ({ x, why: 'soon' })))
    .filter(({ x, why }) => !seen[x.entity + ':' + x.code + ':' + x.doc + ':' + why]);
  if (fresh.length && !o.dry) {
    const NT = NT_();
    const ids = NT && NT.staff ? NT.staff(['admin', 'operations', 'data']) : [];
    for (const { x, why } of fresh) {
      const title = why === 'expired' ? 'مستند منتهي: ' + x.doc : 'مستند قرّب ينتهي: ' + x.doc;
      const body = (x.entity_ar || x.entity) + ' ' + (x.name || x.code) + ' — ' + x.doc + ' — ' + (why === 'expired' ? 'انتهى في ' : 'بينتهي في ') + (x.expires_at || '—') + ' · النسبة ' + x.score + '% (' + (x.badge ? x.badge.ar : '') + ')';
      if (NT && NT.notify && ids.length) { try { NT.notify(ids, { type: 'doc_expiry', title, body, url: '/docscore', kind: 'docscore', ref_type: 'doc', ref_code: x.code, tag: 'docscore-' + x.entity + '-' + x.code }); out.notified++; } catch (e) { } }
      seen[x.entity + ':' + x.code + ':' + x.doc + ':' + why] = 1;
    }
    try { D().setSetting(SWEEP_KEY, { day, seen, at: out.at }); } catch (e) { }
  }
  out.fresh = fresh.length;
  return out;
}
function NT_() { try { return ENV.NT || require('./notify'); } catch (e) { return null; } }

// ---------- المسارات ----------
const STAFF = ['admin', 'executive', 'data', 'operations', 'accountant', 'fin_mgr', 'sales', 'reviewer'];
const CAN_APPROVE = ['admin', 'executive', 'data', 'operations'];

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, nf } = ctx;
  if (p[0] !== 'docscore') return false;
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });
  if (!u) throw forbid('لازم تسجيل دخول');
  // العميل يشوف نسبة العربية المسندة له بس
  if (p[1] === 'client' && method === 'GET') {
    if (u.role !== 'portal' && !STAFF.includes(u.role)) throw forbid('غير متاح لدورك');
    const code = u.role === 'portal' ? String(u.party || '') : String(url.searchParams.get('party') || '');
    return send(res, 200, clientView(code)), true;
  }
  if (!STAFF.includes(u.role)) throw forbid('نسبة التوثيق للإدارة والتشغيل');
  if (!canSee(u.role)) throw forbid('دورك مش من ضمن اللي بيشوفوا النسبة');
  if (p[1] === 'summary' && method === 'GET') {
    const kinds = p[2] ? [p[2]] : KINDS; const out = {};
    for (const k of kinds) { let list = []; try { list = D().db.prepare('SELECT * FROM "' + k + '"').all(); } catch (e) { list = []; }
      const sc = list.filter((r) => !r.is_archived).map((r) => compute(k, r.code)).filter(Boolean);
      const avg = sc.length ? Math.round((sc.reduce((s, x) => s + x.score, 0) / sc.length) * 10) / 10 : 0;
      const min = cfg().gates[k] ? Number(cfg().gates[k].min) : null;
      out[k] = { label: KIND_AR[k], total: sc.length, avg, below_min: min == null ? null : sc.filter((x) => x.score < min).length, min, full: sc.filter((x) => x.score >= 100).length }; }
    return send(res, 200, { at: new Date().toISOString(), kinds: out }), true;
  }
  if (p[1] === 'report' && method === 'GET') {
    return send(res, 200, report({ kind: url.searchParams.get('kind') || null, below: url.searchParams.get('below'), limit: url.searchParams.get('limit') })), true;
  }
  if (p[1] === 'project' && p[2] && method === 'GET') return send(res, 200, projectScore(p[2])), true;
  if (p[1] === 'gate' && p[2] && p[3] && method === 'GET') return send(res, 200, gate(p[2], p[3])), true;
  if (p[1] && KINDS.includes(p[1]) && p[2] && method === 'GET') { const c = compute(p[1], p[2]); if (!c) throw nf('السجل غير موجود'); return send(res, 200, view(u.role, c)), true; }
  if ((p[1] === 'approve' || p[1] === 'reject') && method === 'POST') {
    if (!CAN_APPROVE.includes(u.role)) throw forbid('الاعتماد للإدارة والتشغيل');
    let b = {}; try { b = (await readBody(req)) || {}; } catch (e) { throw bad('البيانات مش مقروءة'); }
    b.by = String(u.username || '');
    return send(res, 200, (p[1] === 'approve' ? approve : reject)(b)), true;
  }
  throw nf();
}

module.exports = { partyScore, partyScoreOf, partyGroup, PARTY_FIELDS, badge, badgeList, BADGES, sweep, compute, gate, gateStrict, assertGate, projectScore, report, clientView, approve, reject, route, cfg, view, levelOf, canSee, DEFAULTS, _use: (o) => { ENV = Object.assign({}, ENV, o || {}); } };
