'use strict';
// h51: أنواع البضاعة وأنواع المقطورات — قايمة قياسية من البيانات، مش ثابتة في الكود.
//   - كل حاجة بتتدار من لوحة الأدمن (إضافة/تعديل/إيقاف) وبتتقرأ من نفس المصدر في كل مكان.
//   - الربط متعدد لمتعدد: نوع بضاعة ← أنواع مقطورات مقبولة (الترشيح بيطابق الاتنين).
//   - GET /api/catalog عام (قراءة بس، من غير أي بيانات داخلية) لصفحة الهبوط.
const D = require('./db');
try { D.db.exec('CREATE TABLE IF NOT EXISTS cargo_trucks (cargo TEXT NOT NULL, truck TEXT NOT NULL, PRIMARY KEY(cargo,truck))'); } catch (e) {}
// بند 194 (ميزة FM-30): قواعد سلامة لكل نوع بضاعة — عمود نصي قابل للتعديل من شاشة الأدمن نفسها
// (زي descr بالظبط)، بيتعرض مع نوع البضاعة في كل مكان بيتقرا منه (طلب جديد، عرض سعر، تطبيق السواق).
try { if (!D.db.prepare('PRAGMA table_info(cargo_types)').all().some((c) => c.name === 'safety_rules')) D.db.exec('ALTER TABLE cargo_types ADD COLUMN safety_rules TEXT'); } catch (e) {}
// تعبئة أولية لأنواع البضاعة الخطرة/الحساسة المعروفة — مرة واحدة وبس لو العمود لسه فاضي
// (محدش هيدهس تعديل الأدمن لو كتب نص مختلف بعد كده).
const SEED_SAFETY = {
  HAZMAT: 'إلزامي: ورقة بيانات السلامة (MSDS)، تصريح نقل مواد خطرة ساري، معدات إطفاء وامتصاص انسكاب على العربية، تدريب السواق على ADR.',
  CHILLED: 'التحقق من حرارة التبريد قبل التحميل وتسجيلها، وعدم فصل وحدة التبريد أثناء النقل.',
  FROZEN: 'التحقق من حرارة التجميد قبل التحميل وتسجيلها، وعدم فصل وحدة التبريد أثناء النقل.',
  LIQUIDCHEM: 'ورقة بيانات السلامة (MSDS)، فحص تسريب الصهريج قبل الرحلة، معدات امتصاص انسكاب.',
};
function seedSafetyIfMissing() {
  for (const [code, rule] of Object.entries(SEED_SAFETY)) {
    try { D.db.prepare("UPDATE cargo_types SET safety_rules=? WHERE code=? AND (safety_rules IS NULL OR TRIM(safety_rules)='')").run(rule, code); } catch (e) {}
  }
}
try { seedSafetyIfMissing(); } catch (e) {}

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
const publicCatalog = () => ({ cargo: cargoList(false).map(c => ({ code: c.code, ar: c.name_ar, en: c.name_en, desc: c.descr || '' })), trailers: trailerList(false).map(t => ({ code: t.code, ar: t.name_ar, en: t.name_en })) });

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'cargo') return false;
  if (!READ.includes(u.role)) throw forbid('أنواع البضاعة للقراءة للموظفين');
  if (method === 'GET' && p[1] === 'active') {   // للقوايم الجديدة بس: المفعّل فقط (الموقوف بيفضل في الشحنات القديمة)
    const m = mapOf(); const mt = truckMap();
    return send(res, 200, { cargo: cargoList(false).map(c => ({ code: c.code, name_ar: c.name_ar, name_en: c.name_en, safety_rules: c.safety_rules || null, trailers: m[c.code] || [], trucks: mt[c.code] || [] })), trailers: trailerList(false).map(t => ({ code: t.code, name_ar: t.name_ar })) }), true;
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
    const safety = String(body.safety_rules || '').trim().slice(0, 500) || null;   // بند 194 (FM-30): قواعد سلامة قابلة للتعديل من نفس الشاشة
    if (ex) D.db.prepare('UPDATE cargo_types SET name_ar=?, name_en=?, descr=?, active=?, sort=?, safety_rules=? WHERE code=?').run(ar, String(body.name_en || '').slice(0, 80), String(body.descr || '').slice(0, 200), body.active === false ? 0 : 1, +body.sort || ex.sort || 0, safety != null ? safety : (ex.safety_rules || null), code);
    else D.db.prepare('INSERT INTO cargo_types (code,name_ar,name_en,descr,active,sort,safety_rules) VALUES (?,?,?,?,?,?,?)').run(code, ar, String(body.name_en || '').slice(0, 80), String(body.descr || '').slice(0, 200), body.active === false ? 0 : 1, +body.sort || 0, safety);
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
  throw nf();
}

module.exports = { route, seedIfEmpty, publicCatalog, cargoList, trailerList, mapOf, truckMap, trucksOf, bodyCode, codeOfBody, bodyNameOf, stdBodyNames, SEED_CARGO, SEED_TRAILERS };
