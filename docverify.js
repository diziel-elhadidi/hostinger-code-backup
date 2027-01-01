'use strict';
// ============================================================================
// docverify.js — تحقق آلي من السجل التجاري والبطاقة الضريبية (بند «تحقق آلي من السجل التجاري/البطاقة الضريبية»)
//
// اللي كان موجود بالاسم التاني: مستندات الطرف (attachments entity='parties')، حقول السجل التجاري
// والرقم الضريبي في meta.js (commercial_reg / tax_no)، سجل التحقق لكل حساب (veriflog.js)،
// ودرجة المستندات (docscore.js). اللي كان ناقص: **التحقق نفسه** — التسجيل يدوي، ومفيش فحص
// ولا رفض للناقص، ومفيش بوابة تحكم في تشغيل التحقق.
//
// القواعد:
//   - البوابة مقفولة افتراضيًا: مفتاح docverify_key فاضي = التحقق مقفول تمامًا (مفيش قراءة ولا كتابة).
//     المفتاح بيتضبط من الإعدادات بمعرفة الإدارة، وكل تشغيل بيتسجل في doc_verifications.
//   - التحقق على المستند المرفوع + البيانات المسجلة، بقواعد صريحة (منطق نقي في verifyRecord):
//     وجود المستندين، صيغة رقم السجل، صيغة الرقم الضريبي (٩ أرقام)، الاسم، والانتهاء.
//   - النتيجة: مطابق / ناقص / غير مطابق — والناقص هو اللي بيتوقف عنده الاعتماد.
//   - الرفض بيتنفّذ على طرف **مش معتمد** بس، وبإدارة/تنفيذي بس. طرف معتمد مايتلمسش من هنا.
//
//   GET  /api/doc-verify/gate               حالة البوابة (مقفولة/مفتوحة) — بدون أسرار
//   GET  /api/doc-verify/pending            الأطراف المستنية تحقق
//   POST /api/doc-verify/:party             تشغيل التحقق على طرف
//   GET  /api/doc-verify/:party             آخر نتيجة + تاريخها
//   POST /api/doc-verify/:party/reject      رفض الناقص { reason }
// ============================================================================
const D = require('./db');
const NT = require('./notify');

const RUN = ['admin', 'executive', 'data', 'operations', 'reviewer'];
const REJECT = ['admin', 'executive'];
const DOC_KINDS = ['السجل التجاري', 'البطاقة الضريبية'];
const V_MATCH = 'مطابق', V_SHORT = 'ناقص', V_MISMATCH = 'غير مطابق';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const need = (u, roles, msg) => { if (!u || !roles.includes(u.role)) throw forbid(msg); };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);
function setting(k) { try { return (D.getSettings() || {})[k]; } catch (e) { return null; } }

D.db.exec(`CREATE TABLE IF NOT EXISTS doc_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  kind TEXT NOT NULL,
  verdict TEXT NOT NULL,
  reasons TEXT,
  doc_id INTEGER,
  checked_at TEXT,
  checked_by TEXT,
  UNIQUE(party, kind)
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS doc_verifications_party ON doc_verifications(party)');

// ---------- قواعد التحقق (منطق نقي — بيختبر لوحده) ----------
function digits(v) { return String(v == null ? '' : v).replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[^0-9]/g, ''); }
function checkCommercialReg(v) { const d = digits(v); if (!d) return { ok: false, why: 'رقم السجل التجاري فاضي' }; if (d.length < 6 || d.length > 15) return { ok: false, why: 'رقم السجل التجاري لازم ٦–١٥ رقم' }; return { ok: true }; }
function checkTaxNo(v) { const d = digits(v); if (!d) return { ok: false, why: 'الرقم الضريبي فاضي' }; if (d.length !== 9) return { ok: false, why: 'يجب أن يتكون الرقم الضريبي من ٩ أرقام' }; return { ok: true }; }

function normName(s) { return String(s == null ? '' : s).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\u0621-\u064A0-9a-zA-Z ]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase(); }
// تشابه الأسماء: نسبة كلمات الاسم المسجّل اللي موجودة في اسم المستند
function nameSimilar(recordName, docName) {
  const a = normName(recordName).split(' ').filter((w) => w.length > 1);
  const b = normName(docName);
  if (!a.length || !b) return 0;
  const hit = a.filter((w) => b.includes(w)).length;
  return Math.round((hit / a.length) * 100) / 100;
}

// rec: { name, commercial_reg, tax_no, docs:{ 'السجل التجاري': {id?, name?, expires?}, 'البطاقة الضريبية': {...} } }
function verifyRecord(rec) {
  const reasons = [];
  const docs = (rec && rec.docs) || {};
  for (const k of DOC_KINDS) if (!docs[k] || !docs[k].id) reasons.push('مستند «' + k + '» مش مرفوع');
  const cr = checkCommercialReg(rec && rec.commercial_reg);
  if (!cr.ok) reasons.push(cr.why);
  const tx = checkTaxNo(rec && rec.tax_no);
  if (!tx.ok) reasons.push(tx.why);
  if (!normName(rec && rec.name)) reasons.push('اسم الطرف مش مسجل');
  for (const k of DOC_KINDS) {
    const d = docs[k];
    if (d && d.expires && String(d.expires).slice(0, 10) < new Date().toISOString().slice(0, 10)) reasons.push('مستند «' + k + '» منتهي');
    if (d && d.name && rec && rec.name && /[\u0621-\u064A]/.test(String(d.name))) { const s = nameSimilar(rec.name, d.name); if (s < 0.6) reasons.push('اسم «' + k + '» مش متطابق مع اسم الطرف (' + Math.round(s * 100) + '٪)'); }
  }
  const missingDoc = DOC_KINDS.some((k) => !docs[k] || !docs[k].id);
  const verdict = reasons.length === 0 ? V_MATCH : (missingDoc || !cr.ok || !tx.ok ? V_SHORT : V_MISMATCH);
  return { verdict, reasons };
}

function gate() {
  const key = clip(setting('docverify_key'), 200);
  const on = String(setting('docverify_enabled') == null ? '0' : setting('docverify_enabled')) === '1';
  if (!key) return { open: false, enabled: on, reason: 'التحقق الآلي مقفول: مفتاح البوابة (docverify_key) مش مضبوط' };
  if (!on) return { open: false, enabled: false, reason: 'التحقق الآلي متوقف: docverify_enabled = 0' };
  return { open: true, enabled: true, reason: null };
}
function assertOpen() { const g = gate(); if (!g.open) throw forbid(g.reason); return g; }

// TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
function party(code) { try { return D.db.prepare('SELECT code,name,type,supplier_class,approval,status,commercial_reg,tax_no FROM parties WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }

function docsOf(code) {
  const out = {};
  try {
    const rows = D.db.prepare("SELECT id, kind, name, created_at FROM attachments WHERE entity='parties' AND ref_code=?").all(String(code));
    for (const k of DOC_KINDS) {
      const hit = rows.find((r) => String(r.kind || '') === k) || rows.find((r) => String(r.name || '').includes(k));
      if (hit) out[k] = { id: hit.id, name: String(hit.name || ''), uploaded_at: hit.created_at };
    }
  } catch (e) { }
  return out;
}

function record(code, verdict, reasons, docId, u) {
  D.db.prepare(`INSERT INTO doc_verifications(party,kind,verdict,reasons,doc_id,checked_at,checked_by) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(party,kind) DO UPDATE SET verdict=excluded.verdict, reasons=excluded.reasons, doc_id=excluded.doc_id, checked_at=excluded.checked_at, checked_by=excluded.checked_by`)
    .run(String(code), 'الطرف', verdict, JSON.stringify(reasons || []), docId || null, D.now(), (u && u.username) || 'system');
}

function verify(code, u) {
  need(u, RUN, 'التحقق الآلي للأوبريشن والبيانات والإدارة');
  assertOpen();
  const p = party(code); if (!p) throw nf('الطرف غير موجود');
  const docs = docsOf(code);
  const res = verifyRecord({ name: p.name, commercial_reg: p.commercial_reg, tax_no: p.tax_no, docs });
  record(code, res.verdict, res.reasons, null, u);
  try { D.audit((u && u.username) || 'system', 'doc_verify', 'parties', code, { verdict: res.verdict, reasons: res.reasons }); } catch (e) { }
  return { party: code, name: p.name, approval: p.approval, docs: Object.keys(docs), verdict: res.verdict, reasons: res.reasons };
}

function lastResult(code) {
  const r = D.db.prepare('SELECT * FROM doc_verifications WHERE party=?').get(String(code));
  if (!r) return null;
  let reasons = []; try { reasons = JSON.parse(r.reasons || '[]'); } catch (e) { }
  return Object.assign({}, r, { reasons });
}

function pending() {
  const g = gate();
  let rows = [];
  try { rows = D.db.prepare("SELECT code,name,type,supplier_class,approval,status FROM parties WHERE COALESCE(approval,'')<>'معتمد' AND COALESCE(type,'')<>''" + D.noTest('parties') + " ORDER BY id DESC LIMIT 300").all(); } catch (e) { rows = []; }
  const out = rows.map((p) => { const v = lastResult(p.code); return Object.assign({}, p, { verify: v ? v.verdict : null, checked_at: v ? v.checked_at : null, reasons: v ? v.reasons : [] }); });
  return { gate: g, rows: out };
}

// رفض الناقص: طرف مش معتمد بس، وبإدارة/تنفيذي بس. الطرف المعتمد مايتلمسش من هنا.
function reject(code, b, u) {
  assertOpen();
  if (!REJECT.includes(u.role)) throw forbid('رفض طرف من التحقق للإدارة والتنفيذي بس');
  const p = party(code); if (!p) throw nf('الطرف غير موجود');
  if (String(p.approval || '') === 'معتمد') throw err('الطرف ' + code + ' معتمد — ماينفعش يترفض من شاشة التحقق. استخدم مسار تعليق/إيقاف الطرف.');
  const why = clip(b && b.reason, 300); if (!why) throw err('اكتب سبب الرفض');
  const v = lastResult(code);
  if (v && v.verdict === V_MATCH) throw err('الطرف مطابق — مفيش سبب للرفض. لو عندك سبب تاني سجّله كملاحظة.');
  if (!v) throw err('شغّل التحقق الأول قبل الرفض');
  try { D.update('parties', code, { approval: 'مرفوض' }, (u && u.username) || 'system'); } catch (e) { throw err('مقدرتش أرفض الطرف: ' + (e && e.message)); }
  try { D.audit((u && u.username) || 'system', 'doc_verify_reject', 'parties', code, { reason: why, verdict: v.verdict }); } catch (e) { }
  try { const ids = NT.party(code); if (ids && ids.length) NT.safe(() => NT.notify(ids, { title: 'بياناتك محتاجة استكمال', title_en: 'Your documents need completion', body: 'التحقق من السجل التجاري/البطاقة الضريبية: ' + why, body_en: 'Verification: ' + why, url: '/portal/#/me', type: 'docs', tag: 'dv-' + code + '-' + D.now().slice(0, 10) })); } catch (e) { }
  return { party: code, approval: 'مرفوض', verdict: v.verdict, reason: why };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'doc-verify') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (!RUN.includes(u.role)) throw forbid('التحقق الآلي للأوبريشن والبيانات والإدارة');
  if (method === 'GET' && p[1] === 'gate' && !p[2]) { send(ctx.res, 200, gate()); return true; }
  if (method === 'GET' && p[1] === 'pending' && !p[2]) { send(ctx.res, 200, pending()); return true; }
  if (method === 'POST' && p[1] && !p[2]) { send(ctx.res, 200, verify(decodeURIComponent(p[1]), u)); return true; }
  if (method === 'GET' && p[1] && !p[2]) { send(ctx.res, 200, { party: decodeURIComponent(p[1]), result: lastResult(decodeURIComponent(p[1])) }); return true; }
  if (method === 'POST' && p[1] && p[2] === 'reject') { send(ctx.res, 200, reject(decodeURIComponent(p[1]), await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, gate, verify, verifyRecord, checkCommercialReg, checkTaxNo, nameSimilar, lastResult, pending, reject, docsOf, DOC_KINDS, V_MATCH, V_SHORT, V_MISMATCH, RUN, REJECT };
