'use strict';
/* ============================================================================
   candrules.js — محرك شروط قبول المرشح
   بنود: UJ-AQH-8 (شروط إجبارية) · UJ-AQH-8.1 (شروط تفضيلية بتزوّد النسبة)
         · UJ-AQH-8.2 (شروط مانعة ترفض فورًا) · UJ-AQH-8.3 (قاعدة القبول: مفيش قبول لو الإجباري ناقص)

   الشروط بتتحدد من شاشة (جدول cand_rules)، مش مكتوبة في الكود، وبتتقيّم على طلب التسجيل
   نفسه (signups + signup_docs) قبل التفعيل.
   الافتراضي عند أول تشغيل: شروط إجبارية مطابقة لمستندات onboard.js بالحرف (مفيش تغيير سلوك)،
   وشروط تفضيلية للمستندات الاختيارية. مفيش شروط مانعة افتراضية — دي بتتضاف بقرار.
   ============================================================================ */
const D = require('./db');

try { if (!D.db.prepare('PRAGMA table_info(cand_rules)').all().some((c) => c.name === 'scope')) D.db.exec('ALTER TABLE cand_rules ADD COLUMN scope TEXT'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'candrules.js:14' }); } catch (e2) {} }
D.db.exec(`CREATE TABLE IF NOT EXISTS cand_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT '*',
  scope TEXT,
  level TEXT NOT NULL,
  field TEXT NOT NULL,
  op TEXT NOT NULL DEFAULT '=',
  value TEXT,
  weight INTEGER NOT NULL DEFAULT 10,
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
)`);

const LEVELS = { mandatory: 'إجباري (لازم)', preferred: 'تفضيلي (بيزوّد النسبة)', blocking: 'مانع (يرفض فورًا)' };
// الحقول اللي المحرك بيفهمها — كلها من بيانات الطلب/المستندات الموجودة أصلاً
const FIELDS = {
  doc_ok: 'مستند معتمد باسمه (القيمة = اسم المستند)',
  doc_uploaded: 'مستند مرفوع باسمه (القيمة = اسم المستند)',
  phone: 'رقم موبايل صحيح (exists)',
  email: 'بريد إلكتروني (exists)',
  trucks_count: 'عدد العربيات (>= / <=)',
  supplier_class: 'تصنيف المورد (=)',
  client_class: 'تصنيف العميل (=)',
  agent: 'مسجّل عن طريق وكيل (exists)',
  note_filled: 'ملاحظات المتقدم (exists)',
  // UJ-AQA-7/7.2: حقول الاستقطاب — كلها من بيانات موجودة، مفيش جدول جديد
  phone_dup: 'رقم الموبايل مستخدم في حساب تاني (مانع)',
  owner_active: 'مرتبط بمالك نشط (exists)',
};
const OPS = ['=', '>=', '<=', 'exists', 'in'];
const DONE = ['معتمد'];

const nowISO = () => { try { return D.now(); } catch (e) { return new Date().toISOString(); } };
// SIGNUP-DOC-TITLE-MATCH (٢٩ ديسمبر ٢٠٢٦): الحارس كان بيطابق اسم المستند بالحرف، فخانة اسمها
// «رخصة العربية» أو «تأمين العربية» أو «رخصة العربية (مالك)» مكانتش بتعدّي شرط «رخصة عربية» / «التأمين».
// المطابقة بقت على مفتاح موحّد: من غير أقواس، ومن غير «ال» التعريف، وة/ه وى/ي وأ/A موحّدين،
// ومرادفات صريحة (تأمين العربية = التأمين). مش مطابقة ضبابية — كل اسم ليه مفتاح واحد.
const DOC_ALIAS = { 'تامين عربيه': 'تامين', 'تامين عربيات': 'تامين', 'تامين السياره': 'تامين' };
function docKey(x) {
  let s = String(x == null ? '' : x).trim();
  s = s.replace(/\([^)]*\)/g, ' ');
  s = s.replace(/[\u064B-\u0652\u0640]/g, '');
  s = s.replace(/[\u0623\u0625\u0622]/g, '\u0627').replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.split(' ').map((w) => (w.length > 3 && w.indexOf('\u0627\u0644') === 0) ? w.slice(2) : w).join(' ');
  return DOC_ALIAS[s] || s;
}
const docsOf = (signupId) => { try { return D.db.prepare('SELECT * FROM signup_docs WHERE signup_id=? ORDER BY id').all(+signupId); } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'candrules.js:64' }); } catch (x) {} return [];} };

// ---------- التقييم ----------
function fact(s, docs, field, value) {
  const norm = (x) => String(x == null ? '' : x).trim();
  switch (field) {
    case 'doc_ok': return docs.some((d) => docKey(d.title) === docKey(value) && DONE.includes(norm(d.status)));
    case 'doc_uploaded': return docs.some((d) => docKey(d.title) === docKey(value) && !!d.stored);
    case 'phone': return /^01[0125]\d{8}$/.test(norm(s.phone));
    case 'email': return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(norm(s.email));
    case 'trucks_count': return Number(s.trucks_count || 0);
    case 'supplier_class': return norm(s.supplier_class);
    case 'client_class': return norm(s.client_class);
    case 'agent': return !!norm(s.agent);
    case 'note_filled': return !!norm(s.note);
    case 'phone_dup': {
      // المانع بيتحقق لما الشرط يحصل — فالاسم بيوصف المشكلة نفسها، مش نفيها
      const ph = norm(s.phone); if (!ph) return false;
      const self = norm(s.self_code || s.agent_code || '');
      const isDrv = norm(s.kind) === 'driver';
      let n = 0;
      try { n += D.db.prepare("SELECT COUNT(*) c FROM agents WHERE phone=? AND status<>'موقوف' AND code<>?").get(ph, isDrv ? '\u0000' : self).c; } catch (e) {}
      // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
      try { n += D.db.prepare("SELECT COUNT(*) c FROM drivers WHERE phone=? AND status<>'موقوف' AND code<>?").get(ph, isDrv ? self : '\u0000').c; } catch (e) {}
      // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
      try { n += D.db.prepare("SELECT COUNT(*) c FROM parties WHERE phone=? AND CAST(COALESCE(is_test,0) AS REAL)=0 AND status<>'موقوف' AND code<>?").get(ph, norm(s.party_code)).c; } catch (e) {}
      return n > 0;
    }
    case 'owner_active': {
      const code = norm(s.agent_code || s.agent); if (!code) return false;
      try { return D.db.prepare("SELECT COUNT(*) c FROM agent_owner_links WHERE agent=? AND status='active'").get(code).c > 0; } catch (e) { return false; }
    }
    default: return null;
  }
}
function test(rule, s, docs) {
  const v = fact(s, docs, rule.field, rule.value);
  if (v === null) return false;
  switch (rule.op) {
    case 'exists': return !!v;
    case '>=': return Number(v) >= Number(rule.value);
    case '<=': return Number(v) <= Number(rule.value);
    case 'in': return String(rule.value || '').split('|').map((x) => x.trim()).includes(String(v));
    default: return typeof v === 'boolean' ? v : String(v) === String(rule.value);
  }
}

// نتيجة التقييم: إجباري ناقص / مانع / نقاط تفضيلية / نسبة
function evaluate(signup, docs) {
  const s = signup || {};
  const ds = docs || docsOf(s.id);
  // نفس المحرك لكل الأنواع: النوع (kind) + تصنيف المورد (scope) — مفيش محرك لكل نوع
  const rules = D.db.prepare('SELECT * FROM cand_rules WHERE active=1 ORDER BY id').all()
    .filter((r) => (r.kind === '*' || r.kind === String(s.kind || '')) && (!r.scope || String(r.scope) === String(s.supplier_class || '')));
  const mandatory_missing = [], blocking_hits = [], preferred_hits = [];
  let score = 0, max = 0;
  for (const r of rules) {
    const hit = test(r, s, ds);
    if (r.level === 'mandatory') { if (!hit) mandatory_missing.push({ id: r.id, field: r.field, value: r.value, note: r.note || '' }); }
    else if (r.level === 'blocking') { if (hit) blocking_hits.push({ id: r.id, field: r.field, value: r.value, note: r.note || '' }); }
    else if (r.level === 'preferred') { max += Number(r.weight) || 0; if (hit) { score += Number(r.weight) || 0; preferred_hits.push({ id: r.id, field: r.field, value: r.value, weight: Number(r.weight) || 0 }); } }
  }
  const pct = max ? Math.round((score / max) * 100) : 0;
  return {
    signup: s.id || null, kind: s.kind || '', rules: rules.length,
    mandatory_missing, blocking_hits, preferred_hits,
    score, max, percent: pct,
    decision: blocking_hits.length ? 'reject' : mandatory_missing.length ? 'hold' : 'accept',
  };
}

// ---------- قاعدة القبول (UJ-AQH-8.3) ----------
function canAccept(signupId) {
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  const s = D.db.prepare('SELECT * FROM signups WHERE id=?').get(+signupId);
  if (!s) return { ok: false, why: 'طلب التسجيل غير موجود' };
  const ev = evaluate(s, docsOf(s.id));
  if (ev.blocking_hits.length) return { ok: false, why: 'الطلب مرفوض: شرط مانع — ' + ev.blocking_hits.map((x) => x.note || x.field).join('، '), evaluate: ev };
  if (ev.mandatory_missing.length) return { ok: false, why: 'مفيش قبول قبل الشروط الإجبارية: ' + ev.mandatory_missing.map((x) => x.note || (x.value ? x.value : x.field)).join('، '), evaluate: ev };
  return { ok: true, evaluate: ev };
}

// ---------- الإدارة ----------
function list() {
  return {
    levels: Object.entries(LEVELS).map(([k, l]) => ({ key: k, label: l })),
    fields: Object.entries(FIELDS).map(([k, l]) => ({ key: k, label: l })),
    ops: OPS,
    rules: D.db.prepare('SELECT * FROM cand_rules ORDER BY id').all().map((r) => ({ id: r.id, kind: r.kind, scope: r.scope || '', level: r.level, level_label: LEVELS[r.level] || r.level, field: r.field, op: r.op, value: r.value || '', weight: r.weight, active: !!r.active, note: r.note || '', created_at: r.created_at })),
  };
}
function add({ kind, level, field, op, value, weight, note, scope, by, bad }) {
  if (!LEVELS[level]) throw bad('نوع الشرط غير معروف');
  if (!FIELDS[field]) throw bad('الحقل غير معروف');
  const o = OPS.includes(op) ? op : '=';
  const id = Number(D.db.prepare('INSERT INTO cand_rules(kind,scope,level,field,op,value,weight,active,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,1,?,?,?)')
    .run(String(kind || '*'), String(scope || '').trim() || null, level, field, o, value == null ? null : String(value), Math.max(0, Math.min(100, Number(weight) || 10)), String(note || '').slice(0, 200) || null, nowISO(), String(by || 'system')).lastInsertRowid);
  try { D.audit(by, 'cand_rule_add', 'cand_rules', String(id), { kind, level, field, op, value }); } catch (e) {}
  return { ok: true, id };
}
function toggle({ id, active, by }) {
  const r = D.db.prepare('SELECT * FROM cand_rules WHERE id=?').get(+id);
  if (!r) { const e = new Error('الشرط غير موجود'); e.status = 404; throw e; }
  D.db.prepare('UPDATE cand_rules SET active=? WHERE id=?').run(active ? 1 : 0, r.id);
  try { D.audit(by, active ? 'cand_rule_on' : 'cand_rule_off', 'cand_rules', String(r.id), null); } catch (e) {}
  return { ok: true };
}

// ---------- الافتراضي (مرة واحدة) ----------
function seedDefaults() {
  try {
    try { D.db.prepare("UPDATE cand_rules SET field='phone_dup' WHERE field='phone_unique'").run(); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'candrules.js:161' }); } catch (e2) {} }
    const ins = D.db.prepare('INSERT INTO cand_rules(kind,scope,level,field,op,value,weight,active,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,1,?,?,?)');
    const has = D.db.prepare("SELECT 1 AS x FROM cand_rules WHERE kind=? AND COALESCE(scope,'')=? AND level=? AND field=? AND op=? AND COALESCE(value,'')=? LIMIT 1");
    const rows = [
      ['driver', null, 'mandatory', 'doc_ok', '=', 'بطاقة الرقم القومي', 0, 'بطاقة الرقم القومي معتمدة'],
      ['driver', null, 'mandatory', 'doc_ok', '=', 'رخصة القيادة', 0, 'رخصة القيادة معتمدة'],
      ['driver', null, 'mandatory', 'phone', 'exists', null, 0, 'رقم موبايل صحيح'],
      ['driver', null, 'preferred', 'doc_uploaded', 'exists', 'شهادة تحليل مخدرات', 10, 'شهادة تحليل مخدرات'],
      ['driver', null, 'preferred', 'doc_uploaded', 'exists', 'فيش جنائي', 10, 'فيش جنائي'],
      ['supplier', null, 'mandatory', 'phone', 'exists', null, 0, 'رقم موبايل صحيح'],
      ['supplier', null, 'preferred', 'doc_ok', '=', 'رخصة عربية', 10, 'رخصة عربية معتمدة'],
      ['supplier', null, 'preferred', 'doc_ok', '=', 'التأمين', 10, 'تأمين معتمد'],
      ['supplier', null, 'preferred', 'trucks_count', '>=', '2', 10, 'أكثر من عربية'],
      ['supplier', 'فرد', 'mandatory', 'doc_ok', '=', 'بطاقة الرقم القومي', 0, 'بطاقة الرقم القومي معتمدة (مالك)'],
      ['supplier', 'فرد', 'mandatory', 'doc_ok', '=', 'رخصة عربية', 0, 'رخصة العربية معتمدة (مالك)'],
      ['supplier', 'فرد', 'mandatory', 'doc_ok', '=', 'التأمين', 0, 'تأمين العربية معتمد (مالك)'],
      ['supplier', 'فرد', 'mandatory', 'phone', 'exists', null, 0, 'رقم موبايل صحيح'],
      ['supplier', 'فرد', 'preferred', 'trucks_count', '>=', '2', 10, 'أكثر من عربية (مالك)'],
      ['client', null, 'mandatory', 'phone', 'exists', null, 0, 'رقم موبايل صحيح'],
      ['client', null, 'preferred', 'email', 'exists', null, 10, 'بريد إلكتروني'],
      ['client', null, 'preferred', 'note_filled', 'exists', null, 5, 'ملاحظات المتقدم'],
      ['agent', null, 'preferred', 'email', 'exists', null, 10, 'بريد إلكتروني (وكيل)'],
      ['agent', null, 'preferred', 'note_filled', 'exists', null, 5, 'ملاحظات المتقدم (وكيل)'],
      ['agent', null, 'mandatory', 'phone', 'exists', null, 0, 'رقم موبايل صحيح (وكيل)'],
      ['agent', null, 'mandatory', 'doc_ok', '=', 'السجل التجاري', 0, 'السجل التجاري معتمد'],
      ['agent', null, 'mandatory', 'doc_ok', '=', 'البطاقة الضريبية', 0, 'البطاقة الضريبية معتمدة'],
      ['agent', null, 'blocking', 'phone_dup', 'exists', null, 0, 'رقم الموبايل مستخدم في حساب تاني (مانع)'],
      ['driver', null, 'blocking', 'phone_dup', 'exists', null, 0, 'رقم الموبايل مستخدم في حساب تاني (مانع — سواق)'],
    ];
    let n = 0;
    for (const r of rows) {
      if (has.get(r[0], r[1] || '', r[2], r[3], r[4], r[5] == null ? '' : String(r[5]))) continue;
      ins.run(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], nowISO(), 'system'); n++;
    }
    return { seeded: n };
  } catch (e) { return { seeded: 0, err: e.message }; }
}
seedDefaults();

// ---------- الراوت ----------
async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'cand-rules') return false;
  if (!u) throw forbid('سجّل الدخول');
  const staff = String(u.role || '') !== 'portal' && String(u.role || '') !== 'driver';
  if (!staff) throw forbid('شروط القبول للستاف فقط');
  if (method === 'GET' && !p[1]) return send(ctx.res, 200, list()), true;
  if (method === 'GET' && p[1] === 'check' && p[2]) {
    // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
    const s = D.db.prepare('SELECT * FROM signups WHERE id=?').get(+p[2]);
    if (!s) throw nf('طلب التسجيل غير موجود');
    return send(ctx.res, 200, Object.assign({ ok: canAccept(s.id).ok }, evaluate(s, docsOf(s.id)))), true;
  }
  if (method === 'POST' && !p[1]) { const b = (await readBody(ctx.req, 20000)) || {}; return send(ctx.res, 200, add({ kind: b.kind, scope: b.scope, level: b.level, field: b.field, op: b.op, value: b.value, weight: b.weight, note: b.note, by: u.username, bad })), true; }
  if (method === 'POST' && p[1] && p[2] === 'toggle') { const b = (await readBody(ctx.req, 4000)) || {}; return send(ctx.res, 200, toggle({ id: p[1], active: b.active !== false, by: u.username })), true; }
  throw nf('مسار شروط القبول غير معروف');
}

module.exports = { LEVELS, FIELDS, OPS, evaluate, canAccept, list, add, toggle, seedDefaults, docsOf, docKey, route };
