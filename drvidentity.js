'use strict';
// كود السواق واسم المستخدم — قرار محمد 2026-12-07 (تليجرام 72386704) عبر Main.
//
// القاعدة: العميل في رحلة لسه ما بدأتتش يشوف كود السواق واسم المستخدم بس، وأول ما الرحلة تبدأ يظهر
// رقمه الشخصي، والتواصل بيتم على واتساب، والنظام يسجّل إن التواصل حصل ووقته.
//
// الموديول ده بيضمن الحاجة الأولى: كود فريد + اسم مستخدم لكل سواق، للموجودين والجديدين.
//   • الكود = drivers.code (DR-001، DR-002 ...) وبيتولد تلقائي وقت الإنشاء في db.nextCode.
//     عمود drivers.driver_code بيعكسه، وفيه trigger بيضمن إن أي سواق جديد بياخده في نفس اللحظة
//     حتى لو السجل اتكتب بـSQL مباشر أو استيراد (كل مسارات الإنشاء بتعدي على نفس الجدول).
//   • اسم المستخدم = drivers.display_handle بصيغة «كابتن <الاسم الأول> · <الكود>»:
//     فريد بحكم الكود، مش بيكشف الاسم الرباعي، وبيتبع الاسم: لو الاسم اتغيّر، الهاندل بيتحدّث لوحده
//     (trigger على UPDATE OF name) من غير أي تدخل يدوي. الكود نفسه هو اللي ثابت.
//   • الموجودين: backfill عند تحميل الموديول + أمر يدوي (node drvidentity.js).
//
// الدخول للسواق بيفضل برقم الموبايل زي ما هو — اسم المستخدم ده اسم عرض للعميل مش اسم دخول،
// ومسار الدخول متغيّرش في الباتش ده خالص.

const D = require('./db');

const COLS = [['driver_code', 'TEXT'], ['display_handle', 'TEXT']];
const CAP = 'كابتن';
const FALLBACK_FIRST = 'سواق';

// نفس صيغة الـtrigger بالحرف — أي سواق موجود واتولّد بالـJS لازم يطلع شبه اللي اتولّد بالـSQL
const firstWord = (name) => {
  const s = String(name == null ? '' : name).replace(/[\u064B-\u0652\u0670\u0640]/g, '').trim();
  const w = s ? s.split(/\s+/)[0] : '';
  return w || FALLBACK_FIRST;
};
const handleFor = (name, code) => CAP + ' ' + firstWord(name) + ' · ' + String(code == null ? '' : code).trim();

// الـtrigger اللي بيولّد للسواق الجديد. الكود من NEW.code نفسه مش من عدّاد منفصل،
// عشان driver_code يفضل مطابق لـcode على طول (العدّاد القديم كان بيفضل ورا الأكواد).
const TRG_AI = `CREATE TRIGGER trg_drivers_code_ai AFTER INSERT ON drivers
WHEN NEW.driver_code IS NULL OR TRIM(COALESCE(NEW.driver_code,''))=''
BEGIN
  UPDATE drivers SET
    driver_code = NEW.code,
    display_handle = '${CAP} ' || (CASE WHEN TRIM(COALESCE(NEW.name,''))='' THEN '${FALLBACK_FIRST}' ELSE substr(TRIM(NEW.name),1,instr(TRIM(NEW.name)||' ',' ')-1) END) || ' · ' || NEW.code
  WHERE id = NEW.id;
END`;
// اسم السواق بيتغيّر: الهاندل بيتبعه تلقائي (باگ ٩ ديسمبر: الهاندل كان بيتولّد على INSERT بس)
const TRG_AU = `CREATE TRIGGER IF NOT EXISTS trg_drivers_name_au AFTER UPDATE OF name ON drivers
WHEN TRIM(COALESCE(NEW.name,'')) <> TRIM(COALESCE(OLD.name,''))
BEGIN
  UPDATE drivers SET
    display_handle = '${CAP} ' || (CASE WHEN TRIM(COALESCE(NEW.name,''))='' THEN '${FALLBACK_FIRST}' ELSE substr(TRIM(NEW.name),1,instr(TRIM(NEW.name)||' ',' ')-1) END) || ' · ' || COALESCE(NULLIF(TRIM(NEW.driver_code),''), NEW.code)
  WHERE id = NEW.id;
END`;
const TRG_REQ = `CREATE TRIGGER IF NOT EXISTS trg_drivers_code_req BEFORE UPDATE OF driver_code ON drivers
WHEN NEW.driver_code IS NULL OR TRIM(NEW.driver_code)=''
BEGIN SELECT RAISE(ABORT,'driver_code required'); END`;
const TRG_IMM = `CREATE TRIGGER IF NOT EXISTS trg_drivers_code_immutable BEFORE UPDATE OF driver_code ON drivers
WHEN OLD.driver_code IS NOT NULL AND NEW.driver_code IS NOT OLD.driver_code
BEGIN SELECT RAISE(ABORT,'driver_code immutable'); END`;

let _ready = false;
let _log = [];

// كل حاجة idempotent: عمودين + فهرسين فريدين + ٣ triggers. بتتنفذ مرة واحدة عند التحميل.
function ensure() {
  if (_ready) { _log = []; return true; }
  const done = [];
  _log = [];
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(drivers)').all().map((c) => c.name));
    for (const [n, t] of COLS) if (!have.has(n)) { D.db.prepare('ALTER TABLE drivers ADD COLUMN ' + n + ' ' + t).run(); done.push('column:' + n); }
  } catch (e) { return false; }   // جدول السواقين لسه مش موجود — نحاول تاني بعدين

  for (const [n, col] of [['ux_drivers_driver_code', 'driver_code'], ['ux_drivers_display_handle', 'display_handle']]) {
    try { D.db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS ' + n + ' ON drivers(' + col + ')').run(); } catch (e) { console.error('drvidentity index ' + n + ':', e && e.message); }
  }
  // الـtrigger بيتعاد بناه لو النسخة اللي على القاعدة قديمة (بتاعة العدّاد) أو مش موجود
  try {
    const cur = D.db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_drivers_code_ai'").get();
    if (!cur || !/NEW\.code/.test(String(cur.sql || ''))) {
      D.db.prepare('DROP TRIGGER IF EXISTS trg_drivers_code_ai').run();
      D.db.prepare(TRG_AI).run();
      done.push('trigger:trg_drivers_code_ai');
    }
  } catch (e) { console.error('drvidentity trigger:', e && e.message); }
  for (const [n, sql] of [['trg_drivers_name_au', TRG_AU], ['trg_drivers_code_req', TRG_REQ], ['trg_drivers_code_immutable', TRG_IMM]]) {
    try { const cur = D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name=?").get(n); if (!cur) { D.db.prepare(sql).run(); done.push('trigger:' + n); } } catch (e) { console.error('drvidentity ' + n + ':', e && e.message); }
  }

  _ready = true;
  _log = done;
  if (done.length) { try { D.audit('system', 'drvidentity_ensure', 'drivers', '', { created: done }); } catch (e) {} }
  return true;
}

// بيملا الناقص لسواق واحد. بيرجّع اللي اتغيّر، أو null لو مفيش حاجة ناقصة.
function assign(code) {
  if (!ensure()) return null;
  const c = String(code == null ? '' : code).trim();
  if (!c) return null;
  let r = null;
  try { r = D.db.prepare('SELECT code,name,driver_code,display_handle FROM drivers WHERE code=?').get(c); } catch (e) { return null; }
  if (!r) return null;
  const patch = {};
  if (!r.driver_code) patch.driver_code = r.code;
  if (!r.display_handle) patch.display_handle = handleFor(r.name, patch.driver_code || r.driver_code || r.code);
  const keys = Object.keys(patch);
  if (!keys.length) return null;
  const setSql = keys.map((k) => k + '=?').join(',');
  try {
    D.db.prepare('UPDATE drivers SET ' + setSql + ', updated_at=? WHERE code=?').run(...keys.map((k) => patch[k]), D.now(), r.code);
  } catch (e) {
    try { D.db.prepare('UPDATE drivers SET ' + setSql + ' WHERE code=?').run(...keys.map((k) => patch[k]), r.code); }   // جدول قديم من غير updated_at
    catch (e2) { console.error('drvidentity assign ' + r.code + ':', e2 && e2.message); return null; }
  }
  return Object.assign({ code: r.code, name: r.name }, patch);
}

// نفس assign بس بتبلع الأخطاء — للاستخدام في مسارات القراءة/الإنشاء
function stampNew(code) { try { return assign(code); } catch (e) { console.error('drvidentity:', e && e.message); return null; } }

// كل السواقين اللي ناقصهم كود أو اسم مستخدم
function backfill() {
  if (!ensure()) return [];
  let rows = [];
  try {
    rows = D.db.prepare("SELECT code FROM drivers WHERE COALESCE(driver_code,'')='' OR COALESCE(display_handle,'')='' ORDER BY id").all();
  } catch (e) { return []; }
  const out = [];
  for (const r of rows) { const p = assign(r.code); if (p) out.push(p); }
  return out;
}

// مطابقة الهاندل مع الاسم الحالي لكل السواقين (بتصلّح أي هاندل قديم اتعمل قبل الـtrigger الجديد).
// مش بتشتغل لوحدها عند التحميل — بتتنفذ في سكربت التطبيق أو بأمر يدوي، عشان مفيش كتابة مفاجئة.
function resync() {
  if (!ensure()) return [];
  let rows = [];
  try { rows = D.db.prepare("SELECT code,name,driver_code,display_handle FROM drivers WHERE COALESCE(display_handle,'')<>'' ORDER BY id").all(); } catch (e) { return []; }
  const out = [];
  for (const r of rows) {
    const want = handleFor(r.name, r.driver_code || r.code);
    if (want === r.display_handle) continue;
    try {
      D.db.prepare('UPDATE drivers SET display_handle=?, updated_at=? WHERE code=?').run(want, D.now(), r.code);
      out.push({ code: r.code, from: r.display_handle, to: want });
    } catch (e) { console.error('drvidentity resync ' + r.code + ':', e && e.message); }
  }
  return out;
}

// عند تحميل الموديول: تجهيز الأعمدة والـtrigger + توليد الناقص للموجودين (idempotent)
try {
  setImmediate(() => {
    try {
      const done = backfill();
      if (done.length) { try { D.audit('system', 'drvidentity_backfill', 'drivers', '', { count: done.length, sample: done.slice(0, 5).map((x) => x.code) }); } catch (e) {} }
    } catch (e) { console.error('drvidentity backfill:', e && e.message); }
  });
} catch (e) {}

module.exports = { ensure, firstWord, handleFor, assign, stampNew, backfill, resync, created: () => _log.slice() };

// تشغيل يدوي: node drvidentity.js
if (require.main === module) {
  ensure();
  const done = backfill();
  const fixed = resync();
  console.log(JSON.stringify({ created: _log, filled: done.length, resynced: fixed.length, sample: done.slice(0, 5).concat(fixed.slice(0, 5)) }, null, 1));
}
