'use strict';
// ============================================================================
// voiceops.js — بند UJ-GAP-03 «إدخال صوتي في مسارات التشغيل (مرحلة · عطل · عجز · ملاحظة تسليم)»
//   assist-voice.js بيعمل كلام→نص. الناقص كان تحويل النص لمدخل تشغيلي منظّم على النقلة.
//   هنا: تحليل النص العربي (فصحى/عامية) لأربع نوايا وبيرجّع حقول جاهزة للسجل:
//     · مرحلة   (وصلت التحميل / بدأت التفريغ / سلمت)      → stage
//     · عطل     (عطل · بُنْشر · كاوتش · مكنة)               → incident + severity
//     · عجز     (ناقص ٣ بالتات · ناقص ٢٠٠ كيلو)             → shortage qty/unit
//     · ملاحظة تسليم (العميل استلم · رفض يستلم · استلم ١٢ طن) → delivery note
//   مفيش تخمين أعمى: لو مفيش نية واضحة بيرجّع kind=null مع السبب — والشاشة تسأل.
//
//   POST /api/voice-ops/parse {text, op?}     تحليل جملة
//   GET  /api/voice-ops/kinds                 النوايا المدعومة وأمثلتها
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit };
  try { ensure(); } catch (e) { console.error('voiceops.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS voice_ops_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT, kind TEXT, text TEXT, parsed TEXT, by TEXT, at TEXT)`);
}
const AR = (s) => String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
const DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
const numOf = (s) => {
  const t = String(s || '').replace(/[٠-٩]/g, (d) => DIGITS[d] || d);
  const m = t.match(/(\d+(?:[.,]\d+)?)/);
  return m ? Number(m[1].replace(',', '.')) : null;
};
const KINDS = [
  { kind: 'مرحلة', examples: ['وصلت التحميل', 'بدأت التفريغ', 'سلمت الشحنة', 'اتحركت من المخزن'] },
  { kind: 'عطل', examples: ['عطل في الكاوتش', 'المكنة بطلت', 'حادث على الطريق'] },
  { kind: 'عجز', examples: ['ناقص ٣ بالتات', 'ناقص ٢٠٠ كيلو', 'فيه عجز ٥ شكاير'] },
  { kind: 'ملاحظة تسليم', examples: ['العميل استلم ١٢ طن', 'العميل رفض يستلم', 'استلم ناقص'] }
];
const STAGES = [
  { k: 'moving_to_load', re: /(اتحركت|تحركت|ماشي|رايح)\s*(الي|ل)?\s*(التحميل|المخزن)/ },
  { k: 'load_arrived', re: /(وصلت)\s*(التحميل|المخزن)/ },
  { k: 'load_done', re: /(خلصت|انتهيت من|تم)\s*(التحميل)/ },
  { k: 'unload_arrived', re: /(وصلت)\s*(التفريغ|العميل|المستلم)/ },
  { k: 'unload_done', re: /(خلصت|انتهيت من|تم)\s*(التفريغ)/ },
  { k: 'delivered', re: /(سلمت|تم التسليم|سلمت الشحنه)/ }
];

function parse(text) {
  const raw = String(text || '').trim();
  if (!raw) return { kind: null, reason: 'النص فاضي — مفيش حاجة تتحوّل لمدخل تشغيلي' };
  const t = AR(raw);
  // عجز
  const shortM = t.match(/(ناقص|عجز)\s*(.+)?/);
  if (shortM) {
    const qty = numOf(shortM[2] || t);
    const unit = /بالت/.test(t) ? 'بالتة' : /كيلو|كجم|كج/.test(t) ? 'كيلو' : /شكاير|شيكار/.test(t) ? 'شيكارة' : /طن/.test(t) ? 'طن' : null;
    return { kind: 'عجز', fields: { qty, unit }, note: raw, confidence: qty != null ? 'high' : 'medium' };
  }
  // عطل
  if (/(عطل|بطلت|باظ|كاوتش|مكنه|حادث|عربيه واقفه)/.test(t)) {
    const severity = /(حادث|انقلاب|حريق)/.test(t) ? 'جسيم' : /(كاوتش|مكنه|بطلت)/.test(t) ? 'متوسط' : 'بسيط';
    return { kind: 'عطل', fields: { severity, item: /كاوتش/.test(t) ? 'كاوتش' : /مكنه/.test(t) ? 'مكنة' : null }, note: raw, confidence: 'high' };
  }
  // ملاحظة تسليم
  if (/(العميل|المستلم)/.test(t) && /(استلم|رفض|وصل)/.test(t)) {
    const qty = numOf(t);
    const unit = /طن/.test(t) ? 'طن' : /بالت/.test(t) ? 'بالتة' : /كيلو|كج/.test(t) ? 'كيلو' : null;
    return { kind: 'ملاحظة تسليم', fields: { accepted: !/رفض/.test(t), qty, unit }, note: raw, confidence: 'high' };
  }
  // مرحلة
  for (const s of STAGES) if (s.re.test(t)) return { kind: 'مرحلة', fields: { stage: s.k }, note: raw, confidence: 'high' };
  return { kind: null, reason: 'مفيش نية تشغيلية واضحة في الجملة — اسأل السواق يوضّح', text: raw };
}

// تطبيق المرحلة على النقلة: بيكتب الطابع الزمني للعمود المطابق لو فاضي (مفيش كتابة فوق مسجّل)
const STAGE_COL = {
  moving_to_load: 'moving_to_load_at', load_arrived: 'load_arrived_at', load_done: 'load_done_at',
  unload_arrived: 'unload_arrived_at', unload_done: 'unload_done_at', delivered: 'unload_done_at'
};
function applyStage(op, stage, user) {
  const x = DB(); ensure();
  const col = STAGE_COL[String(stage || '')];
  if (!col) return { applied: false, reason: 'مرحلة غير معروفة: ' + stage };
  if (!op) return { applied: false, reason: 'مفيش نقلة محددة — سجّل النص بس' };
  let row = null;
  try { row = x.db.prepare('SELECT code, ' + col + ' AS at FROM operations WHERE code=?').get(String(op)); } catch (e) { return { applied: false, reason: 'عمود المرحلة مش موجود في قاعدة البيانات' }; }
  if (!row) return { applied: false, reason: 'النقلة غير موجودة: ' + op };
  if (row.at) return { applied: false, reason: 'المرحلة مسجلة قبل كده (' + row.at + ')', at: row.at };
  const at = (x.now && x.now()) || new Date().toISOString();
  x.db.prepare('UPDATE operations SET ' + col + '=?, updated_at=? WHERE code=?').run(at, at, String(op));
  try { x.audit(String((user && user.username) || 'system'), 'voice_stage', 'operations', String(op), { stage, at }); } catch (e) { }
  return { applied: true, stage, column: col, at };
}

function record(text, op, user) {
  const x = DB(); ensure();
  const p = parse(text);
  const at = (x.now && x.now()) || new Date().toISOString();
  if (p.kind === 'مرحلة' && p.fields && p.fields.stage) p.apply = applyStage(op, p.fields.stage, user);
  try { x.db.prepare('INSERT INTO voice_ops_log(op,kind,text,parsed,by,at) VALUES(?,?,?,?,?,?)').run(op ? String(op) : null, p.kind || null, String(text || '').slice(0, 500), JSON.stringify(p), String((user && user.username) || 'system'), at); } catch (e) { }
  return p;
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'voice-ops') return false;
  const role = String((u && u.role) || '');
  if (!['driver', 'operations', 'ops_mgr', 'admin', 'executive', 'data', 'portal'].includes(role)) throw forbid('الإدخال الصوتي لمسارات التشغيل');
  if (method === 'GET' && p[1] === 'kinds') return send(res, 200, { kinds: KINDS }), true;
  if (method === 'POST' && p[1] === 'parse') { const b = await readBody(req); return send(res, 200, record(b.text, b.op, u)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, parse, record, applyStage, KINDS, STAGES, STAGE_COL };
