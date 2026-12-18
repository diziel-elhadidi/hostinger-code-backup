'use strict';
// h51: أنواع البضاعة وأنواع المقطورات — قايمة قياسية من البيانات، مش ثابتة في الكود.
//   - كل حاجة بتتدار من لوحة الأدمن (إضافة/تعديل/إيقاف) وبتتقرأ من نفس المصدر في كل مكان.
//   - الربط متعدد لمتعدد: نوع بضاعة ← أنواع مقطورات مقبولة (الترشيح بيطابق الاتنين).
//   - GET /api/catalog عام (قراءة بس، من غير أي بيانات داخلية) لصفحة الهبوط.
const D = require('./db');
const CS = require('./cargosafety');
// بند 194: لو الجهاز عنده جدول قديم بنفس الاسم بشكل تاني (cargo,safety) — بنحتفظ بيه باسم تاني
// بدل ما نفشل في التهيئة. البيانات بتفضل موجودة، ومفيش حذف.
try {
  const _cols = D.db.prepare('PRAGMA table_info(cargo_safety_rules)').all().map((c) => c.name);
  if (_cols.length && !_cols.includes('active')) D.db.exec('ALTER TABLE cargo_safety_rules RENAME TO cargo_safety_rules_legacy');
} catch (e) {}   // بند 194: موتور قواعد السلامة (موديول مستقل، بيشتغل من غير قاعدة في الاختبار)
try { D.db.exec('CREATE TABLE IF NOT EXISTS cargo_trucks (cargo TEXT NOT NULL, truck TEXT NOT NULL, PRIMARY KEY(cargo,truck))'); } catch (e) {}

// بند 194 (FM-30): قواعد سلامة البضاعة — شرط وإجراء لكل نوع، ومربوطة بمقطورة لو القاعدة خاصة بيها.
try {
  D.db.exec('CREATE TABLE IF NOT EXISTS cargo_safety_rule_defs (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, cargo TEXT NOT NULL, trailer TEXT, ' +
    "kind TEXT NOT NULL DEFAULT 'docs', docs TEXT, condition TEXT NOT NULL, action TEXT NOT NULL, " +
    "action_en TEXT, severity TEXT NOT NULL DEFAULT 'block', active INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0)");
} catch (e) {}

const READ = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];
const WRITE = ['admin', 'executive', 'operations'];

const SEED_TRAILERS = [
  ['REEFER', 'مبردة', 'Reefer'], ['TANKER', 'صهريج', 'Tanker'], ['OPEN', 'مفتوحة', 'Open'], ['CURTAIN', 'ستائر', 'Curtain-side'],
  ['FLATBED', 'مسطحة', 'Flatbed'], ['LOWBED', 'مسطحة منخفضة', 'Lowbed'], ['CONTAINER', 'حاوية', 'Container chassis'], ['TIPPER', 'قلاب', 'Tipper'], ['CARCARRIER', 'ناقلة سيارات', 'Car carrier'],
];
// [code, عربي, English, [أكواد المقطورات المقبولة]]
const SEED_CARGO = [
  ['GENERAL', 'بضائع عامة', 'General cargo', ['CURTAIN', 'OPEN', 'CONTAINER']],
  ['DRYFOOD', 'مواد غذائية جافة', 'Dry foodstuffs', ['CURTAIN', 'CONTAINER']],
  ['CHILLED', 'مواد غذائية مبردة', 'Chilled food', ['REEFER']],
  ['FROZEN', 'مواد غذائية مجمدة', 'Frozen food', ['REEFER']],
  ['BEVERAGES', 'مشروبات', 'Beverages', ['CURTAIN', 'FLATBED']],
  ['CONSTRUCTION', 'مواد بناء', 'Construction materials', ['FLATBED', 'OPEN', 'CONTAINER']],
  ['CEMENT', 'أسمنت وكلنكر', 'Cement & clinker', ['TIPPER', 'TANKER', 'OPEN']],
  ['BULK', 'بضائع سائبة', 'Bulk cargo', ['TIPPER', 'OPEN']],
  ['STEEL', 'حديد وصلب', 'Steel', ['FLATBED', 'OPEN']],
  ['LIQUIDCHEM', 'كيماويات سائلة', 'Liquid chemicals', ['TANKER']],
  ['OILS', 'زيوت وشحوم', 'Oils & lubricants', ['TANKER']],
  ['FERTILIZER', 'أسمدة', 'Fertilizers', ['CURTAIN', 'OPEN']],
  ['CONTAINERS', 'حاويات', 'Containers', ['CONTAINER']],
  ['HEAVY', 'معدات ثقيلة', 'Heavy equipment', ['LOWBED']],
  ['VEHICLES', 'سيارات', 'Vehicles', ['CARCARRIER']],
  ['FEED', 'أعلاف', 'Animal feed', ['CURTAIN', 'OPEN']],
  ['TEXTILES', 'منسوجات', 'Textiles', ['CURTAIN', 'CONTAINER']],
  ['ELECTRONICS', 'أجهزة كهربائية', 'Electronics', ['CURTAIN', 'CONTAINER']],
  ['TIMBER', 'أخشاب', 'Timber', ['OPEN', 'FLATBED']],
  ['MARBLE', 'رخام وجرانيت', 'Marble & granite', ['FLATBED']],
  ['HAZMAT', 'مواد خطرة', 'Hazardous (ADR)', ['TANKER', 'CURTAIN']],
];

// [cargo, trailer, kind, docs, الشرط, الإجراء بالعربي, الإجراء بالإنجليزي, severity]
// بتتزرع معطّلة (active=0) لحد اعتماد المالك. ورسالة الرفض بتقول للتاجر يعمل إيه.
const SEED_SAFETY_RULES = [
  ['HAZMAT', null, 'docs', ['adr_permit', 'msds'], 'بضاعة خطرة (ADR)', 'تصريح ADR وصحيفة بيانات سلامة قبل التحميل', 'ADR permit and safety data sheet (MSDS) before loading', 'block'],
  ['HAZMAT', 'TANKER', 'docs', ['tank_calibration'], 'خطرة في صهريج', 'شهادة معايرة الصهريج سارية', 'Valid tank calibration certificate', 'block'],
  ['LIQUIDCHEM', 'TANKER', 'docs', ['msds'], 'كيماويات سائلة', 'صحيفة بيانات سلامة (MSDS)', 'Safety data sheet (MSDS)', 'block'],
  ['OILS', 'TANKER', 'docs', ['msds'], 'زيوت وشحوم', 'صحيفة بيانات سلامة (MSDS)', 'Safety data sheet (MSDS)', 'block'],
  ['FERTILIZER', 'TANKER', 'block', [], 'أسمدة في صهريج', 'ممنوع في الصهريج: خطر تلوث وتفاعل. اختار مقطورة ستائر أو مفتوحة', 'Not allowed in a tanker: contamination and reaction risk. Use curtain-side or open trailer', 'block'],
  ['CEMENT', 'TANKER', 'docs', ['tank_clean_cert'], 'أسمنت في صهريج', 'شهادة نظافة الصهريج', 'Tank cleaning certificate', 'warn'],
  ['CHILLED', 'REEFER', 'docs', ['temp_record'], 'مواد مبردة', 'سجل حرارة للرحلة', 'Trip temperature record', 'warn'],
  ['FROZEN', 'REEFER', 'docs', ['temp_record'], 'مواد مجمدة', 'سجل حرارة للرحلة', 'Trip temperature record', 'warn'],
  ['HEAVY', 'LOWBED', 'docs', ['oversize_permit'], 'معدات ثقيلة', 'تصريح حمولة زائدة', 'Oversize load permit', 'block'],
  ['STEEL', null, 'docs', ['lashing_check'], 'حديد وصلب', 'تأكيد تثبيت قبل التحرك', 'Lashing confirmation before departure', 'warn'],
  ['TIMBER', null, 'docs', ['lashing_check'], 'أخشاب', 'تأكيد تثبيت قبل التحرك', 'Lashing confirmation before departure', 'warn'],
  ['MARBLE', null, 'docs', ['lashing_check'], 'رخام وجرانيت', 'تأكيد تثبيت قبل التحرك', 'Lashing confirmation before departure', 'warn'],
  ['CONTAINERS', 'CONTAINER', 'docs', ['container_seal'], 'حاويات', 'رقم سيل الحاوية مسجل', 'Container seal number recorded', 'warn'],
  ['VEHICLES', 'CARCARRIER', 'docs', ['vehicle_condition'], 'سيارات', 'محضر حالة المركبات قبل التحميل', 'Vehicle condition report before loading', 'warn']
];

// قرار محمد 2026-12-17: التحذيرات (warn) تتفعّل من أول يوم، والقواعد اللي بتمنع (block)
// تفضل معطّلة شهر تجربة. تفعيلها محتاج قرار تاني بعده.
function seedSafetyIfEmpty() {
  const n = D.db.prepare('SELECT count(*) c FROM cargo_safety_rule_defs').get().c;
  if (n) return 0;
  let i = 0;
  const ins = D.db.prepare('INSERT INTO cargo_safety_rule_defs (cargo,trailer,kind,docs,condition,action,action_en,severity,active,sort) VALUES (?,?,?,?,?,?,?,?,?,?)');
  for (const [cargo, trailer, kind, docs, cond, act, actEn, sev] of SEED_SAFETY_RULES) {
    ins.run(cargo, trailer, kind, JSON.stringify(docs || []), cond, act, actEn, sev, sev === 'warn' ? 1 : 0, ++i);
  }
  return SEED_SAFETY_RULES.length;
}

function seedIfEmpty() {
  const n = D.db.prepare('SELECT count(*) c FROM cargo_types').get().c;
  if (n) return 0;
  let i = 0;
  for (const [code, ar, en] of SEED_TRAILERS) D.db.prepare('INSERT OR IGNORE INTO trailer_types (code,name_ar,name_en,active,sort) VALUES (?,?,?,1,?)').run(code, ar, en, ++i);
  i = 0;
  for (const [code, ar, en, trs] of SEED_CARGO) {
    D.db.prepare('INSERT OR IGNORE INTO cargo_types (code,name_ar,name_en,active,sort) VALUES (?,?,?,1,?)').run(code, ar, en, ++i);
    for (const t of trs) D.db.prepare('INSERT OR IGNORE INTO cargo_trailers (cargo, trailer) VALUES (?,?)').run(code, t);
  }
  return SEED_CARGO.length;
}

const cargoList = (all) => D.db.prepare(`SELECT * FROM cargo_types ${all ? '' : 'WHERE active=1'} ORDER BY sort, code`).all();
const trailerList = (all) => D.db.prepare(`SELECT * FROM trailer_types ${all ? '' : 'WHERE active=1'} ORDER BY sort, code`).all();
const trucksOf = (code) => { try { return D.db.prepare('SELECT truck FROM cargo_trucks WHERE cargo=?').all(String(code || '')).map(r => r.truck); } catch (e) { return []; } };   // المركبات المطابقة لنوع بضاعة (فاضية = مفيش ربط)
const truckMap = () => { const m = {}; for (const r of D.db.prepare('SELECT cargo, truck FROM cargo_trucks').all()) (m[r.cargo] || (m[r.cargo] = [])).push(r.truck); return m; };
const mapOf = () => { const m = {}; for (const r of D.db.prepare('SELECT cargo, trailer FROM cargo_trailers').all()) (m[r.cargo] || (m[r.cargo] = [])).push(r.trailer); return m; };

// h53b: نوع الجسم — السجلات القديمة مكتوبة عربي حر («تريلا ستارة»، «تريلا مبردة»…) مش بأكواد القايمة القياسية.
//   الطبقة دي بتحوّل النص الحر لكود قياسي وقت القراءة، من غير ما نلمس السجلات القديمة.
//   الشاحنات الجديدة أو المعدّلة من الشاشة بتختار النوع من القايمة القياسية وبيتخزن بالاسم القياسي.
const BODY_RULES = [
  [/مبرد|مبردة|ريفير|reefer/i, 'REEFER'], [/صهريج|تانك|tanker/i, 'TANKER'], [/قلاب|tipper/i, 'TIPPER'],
  [/حاوي|كونتينر|container/i, 'CONTAINER'], [/لوبد|lowbed|منخفض/i, 'LOWBED'], [/سطحة|سطحة|فرش|flatbed|مسطح/i, 'FLATBED'],
  [/ستار|ستائر|curtain/i, 'CURTAIN'], [/ناقلة سيارات|سيارات|car carrier/i, 'CARCARRIER'], [/جوانب|صندوق|مفتوح|open/i, 'OPEN'],
];
const bodyCode = (txt) => { const t = String(txt || ''); for (const [re, code] of BODY_RULES) if (re.test(t)) return code; return ''; };
// كود النوع القياسي من أي نص (اسم قياسي، كود، أو عربي حر) — بيرجع '' لو مش معروف
const codeOfBody = (txt) => {
  const s = String(txt || '').trim(); if (!s) return '';
  const all = trailerList(true);
  const hit = all.find(x => x.name_ar === s || String(x.name_en || '').toLowerCase() === s.toLowerCase() || x.code === s.toUpperCase());
  return hit ? hit.code : bodyCode(s);
};
const bodyNameOf = (code) => { const t = trailerList(true).find(x => x.code === code); return t ? t.name_ar : ''; };
const stdBodyNames = () => trailerList(true).map(t => t.name_ar);
const stdBodyI18n = () => trailerList(true).map((t) => ({ name_ar: t.name_ar, name_en: t.name_en || t.name_ar }));   // 2026-12-18: server.js:116 بيناديها — كانت ناقصة فالـ/api/meta بيرجع 500
const publicCatalog = () => ({ cargo: cargoList(false).map(c => ({ code: c.code, ar: c.name_ar, en: c.name_en, desc: c.descr || '' })), trailers: trailerList(false).map(t => ({ code: t.code, ar: t.name_ar, en: t.name_en })) });

const safetyRules = (all) => D.db.prepare('SELECT * FROM cargo_safety_rule_defs ' + (all ? '' : 'WHERE active=1') + ' ORDER BY sort, id').all();
const safetyRulesFor = (cargo) => CS.rulesFor(cargo, safetyRules(false));

// بوابة الرفض: بتتنادى من مسار حفظ العرض على السيرفر، مش من الواجهة.
function assertOrderCargo(input) {
  const r = CS.evaluate(input || {}, { rules: safetyRules(false) });
  return { ok: r.ok, blocked: r.blocked, warnings: r.warnings, missing: r.missing, messages: r.messages, text: r.messages.map((m) => m.ar).join(' · ') };
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'cargo') return false;
  if (!READ.includes(u.role)) throw forbid('أنواع البضاعة للقراءة للموظفين');
  if (method === 'GET' && p[1] === 'active') {   // للقوايم الجديدة بس: المفعّل فقط (الموقوف بيفضل في الشحنات القديمة)
    const m = mapOf(); const mt = truckMap();
    return send(res, 200, { cargo: cargoList(false).map(c => ({ code: c.code, name_ar: c.name_ar, name_en: c.name_en, trailers: m[c.code] || [], trucks: mt[c.code] || [] })), trailers: trailerList(false).map(t => ({ code: t.code, name_ar: t.name_ar })) }), true;
  }
  if (method === 'GET' && !p[1]) {
    const m = mapOf(); const mt = truckMap();
    return send(res, 200, { cargo: cargoList(true).map(c => Object.assign({}, c, { trailers: m[c.code] || [], trucks: mt[c.code] || [] })), trailers: trailerList(true), map: m, truck_types: (D.getSettings().lists.truck_types || []) }), true;
  }
  const body = method === 'POST' ? await readBody(req) : {};
  if (method === 'POST' && !WRITE.includes(u.role)) throw forbid('تعديل الأنواع للإدارة والتشغيل');
  if (method === 'POST' && p[1] === 'cargo') {   // إضافة/تعديل نوع بضاعة
    const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 20) || ('C' + Date.now().toString().slice(-6));
    const ar = String(body.name_ar || '').trim().slice(0, 80); if (!ar) throw bad('الاسم بالعربي مطلوب');
    const ex = D.db.prepare('SELECT * FROM cargo_types WHERE code=?').get(code);
    if (ex) D.db.prepare('UPDATE cargo_types SET name_ar=?, name_en=?, descr=?, active=?, sort=? WHERE code=?').run(ar, String(body.name_en || '').slice(0, 80), String(body.descr || '').slice(0, 200), body.active === false ? 0 : 1, +body.sort || ex.sort || 0, code);
    else D.db.prepare('INSERT INTO cargo_types (code,name_ar,name_en,descr,active,sort) VALUES (?,?,?,?,?,?)').run(code, ar, String(body.name_en || '').slice(0, 80), String(body.descr || '').slice(0, 200), body.active === false ? 0 : 1, +body.sort || 0);
    if (Array.isArray(body.trailers)) { D.db.prepare('DELETE FROM cargo_trailers WHERE cargo=?').run(code); for (const t of body.trailers) D.db.prepare('INSERT OR IGNORE INTO cargo_trailers (cargo,trailer) VALUES (?,?)').run(code, String(t)); }
    if (Array.isArray(body.trucks)) {   // المركبات المطابقة: أنواع الشاحنات من إعدادات النظام
      const allowed = new Set(D.getSettings().lists.truck_types || []); D.db.prepare('DELETE FROM cargo_trucks WHERE cargo=?').run(code);
      for (const t of body.trucks) if (allowed.has(String(t))) D.db.prepare('INSERT OR IGNORE INTO cargo_trucks (cargo,truck) VALUES (?,?)').run(code, String(t));
    }
    D.audit(u.username, 'cargo_save', 'cargo_types', code, { ar });
    return send(res, 200, { ok: true, code }), true;
  }
  if (method === 'POST' && p[1] === 'trailer') {   // إضافة/تعديل نوع مقطورة
    const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 20) || ('T' + Date.now().toString().slice(-6));
    const ar = String(body.name_ar || '').trim().slice(0, 80); if (!ar) throw bad('الاسم بالعربي مطلوب');
    const ex = D.db.prepare('SELECT * FROM trailer_types WHERE code=?').get(code);
    if (ex) D.db.prepare('UPDATE trailer_types SET name_ar=?, name_en=?, descr=?, active=?, sort=? WHERE code=?').run(ar, String(body.name_en || '').slice(0, 80), String(body.descr || '').slice(0, 200), body.active === false ? 0 : 1, +body.sort || ex.sort || 0, code);
    else D.db.prepare('INSERT INTO trailer_types (code,name_ar,name_en,descr,active,sort) VALUES (?,?,?,?,?,?)').run(code, ar, String(body.name_en || '').slice(0, 80), String(body.descr || '').slice(0, 200), body.active === false ? 0 : 1, +body.sort || 0);
    D.audit(u.username, 'trailer_type_save', 'trailer_types', code, { ar });
    return send(res, 200, { ok: true, code }), true;
  }
  if (method === 'GET' && p[1] === 'safety') {   // قواعد السلامة للعرض في الشاشة
    return send(res, 200, { rules: safetyRules(true), seed: SEED_SAFETY_RULES.length }), true;
  }
  if (method === 'POST' && p[1] === 'safety') {   // إضافة/تعديل قاعدة سلامة (والتفعيل)
    const id = +body.id || 0;
    const cargo = String(body.cargo || '').toUpperCase().slice(0, 20); if (!cargo) throw bad('نوع البضاعة مطلوب');
    const cond = String(body.condition || '').trim().slice(0, 200); if (!cond) throw bad('الشرط مطلوب');
    const act = String(body.action || '').trim().slice(0, 200); if (!act) throw bad('الإجراء مطلوب');
    const actEn = String(body.action_en || '').trim().slice(0, 200);
    const docs = JSON.stringify(Array.isArray(body.docs) ? body.docs.map(String) : []);
    const kind = body.kind === 'block' ? 'block' : 'docs';
    const sev = body.severity === 'warn' ? 'warn' : 'block';
    const trailer = body.trailer ? String(body.trailer).toUpperCase().slice(0, 20) : null;
    if (id) D.db.prepare('UPDATE cargo_safety_rule_defs SET cargo=?,trailer=?,kind=?,docs=?,condition=?,action=?,action_en=?,severity=?,active=?,sort=? WHERE id=?')
      .run(cargo, trailer, kind, docs, cond, act, actEn, sev, body.active === false ? 0 : 1, +body.sort || 0, id);
    else D.db.prepare('INSERT INTO cargo_safety_rule_defs (cargo,trailer,kind,docs,condition,action,action_en,severity,active,sort) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(cargo, trailer, kind, docs, cond, act, actEn, sev, body.active === true ? 1 : 0, +body.sort || 0);
    D.audit(u.username, 'cargo_safety_save', 'cargo_safety_rule_defs', String(id || cargo), { cond });
    return send(res, 200, { ok: true }), true;
  }
  throw nf();
}

module.exports = { route, seedIfEmpty, seedSafetyIfEmpty, publicCatalog, cargoList, trailerList, mapOf, truckMap, trucksOf, bodyCode, codeOfBody, bodyNameOf, stdBodyNames, stdBodyI18n, safetyRules, safetyRulesFor, assertOrderCargo, SEED_CARGO, SEED_TRAILERS, SEED_SAFETY_RULES };
