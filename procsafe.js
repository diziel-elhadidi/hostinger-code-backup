'use strict';
// ============================================================================
// procsafe.js — معالجات الأخطاء اللي بتقفل العملية: تسجيل دائم قبل الخروج
//   المشكلة قبل الملف ده: السيرفر عملية واحدة، ومفيش أي process.on('unhandledRejection')
//   ولا ('uncaughtException') في الشجرة. أي Promise مرفوض أو throw بره try بيقفل
//   العملية، والكونسول مش محفوظ، فالنظام بيقف من غير أي أثر يدل على السبب.
//   اللي بيعمله: بيكتب سطر JSON في api-errors.log (نفس ملف أخطاء الـAPI، بنفس الدوارة عند ٢ ميجا)
//   فيه الوقت وpid ووقت التشغيل والرسالة وأول ١٢ سطر من الستاك، وبعدها يخرج بكود ١.
//   DIZIEL_KEEP_ALIVE_ON_REJECTION=1 بيخلي الـrejection يتسجل والعملية تكمّل (للطوارئ فقط).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let _installed = false;
let _exiting = false;
let _dir = process.env.DATA_DIR || path.join(__dirname, 'data');

function _logFile() { return path.join(_dir, 'api-errors.log'); }

// ١ يناير ٢٠٢٧ (SILENT-CATCH-4784): التسجيل نفسه ممنوع يرمي.
//   قبل كده `String(e.message)` كان بينفّذ getter بيترمي، و`Object.assign(..., extra)` +
//   JSON.stringify كانوا بيرموا على كائن دائري — يعني الـcatch اللي بيحمي الشغل كان بيولّد عطل جديد.
//   دلوقتي كل قراءة معزولة، وأي فشل بيرجع سطر بديل بدل ما يطلع استثناء.
function _safeStr(v, max) {
  try { const t = String(v == null ? '' : v); return max ? t.slice(0, max) : t; } catch (e) { return '<unreadable>'; }
}
function _safeJson(o) {
  try { return JSON.stringify(o); }
  catch (e) {
    // كائن دائري أو getter بيرمي: بنسقط على المفاتيح المسطّحة بس
    try {
      const flat = {};
      for (const k of Object.keys(o || {})) { try { const v = o[k]; flat[k] = (v && typeof v === 'object') ? '[object]' : v; } catch (e2) { flat[k] = '<unreadable>'; } }
      return JSON.stringify(flat);
    } catch (e3) { return '{"note":"unserializable"}'; }
  }
}

function _line(kind, err, extra) {
  try {
    const e = (err && typeof err === 'object') ? err : { message: _safeStr(err) };
    const base = {
      at: new Date().toISOString(),
      kind,
      pid: process.pid,
      uptime_s: Math.round(process.uptime()),
      node: process.version,
      message: _safeStr(e.message === undefined ? e : e.message, 500),
      code: (() => { try { return e.code || null; } catch (e2) { return null; } })(),
      stack: (() => { try { return _safeStr(e.stack).split('\n').slice(0, 12).join('\n').slice(0, 4000); } catch (e2) { return ''; } })()
    };
    let merged = base;
    try { merged = Object.assign(base, extra || {}); } catch (e2) { merged = base; }
    return _safeJson(merged);
  } catch (e) {
    return '{"kind":"' + _safeStr(kind, 60) + '","message":"procsafe._line failed","at":"' + new Date().toISOString() + '"}';
  }
}

function _write(text) {
  try {
    fs.mkdirSync(_dir, { recursive: true });
    const f = _logFile();
    try { const st = fs.statSync(f); if (st.size > 2 * 1024 * 1024) fs.renameSync(f, f + '.1'); } catch (e0) { }
    fs.appendFileSync(f, text + '\n', { mode: 0o600 });
  } catch (e) {
    try { process.stderr.write(text + '\n'); } catch (e2) { }
  }
}

// تسجيل حدث قاتل — بيتنادى من المعالجات، وينفع من أي مكان تاني
function fatal(kind, err, extra) {
  const text = _line(kind, err, extra);
  _write(text);
  try { console.error('[procsafe] ' + kind + ': ' + _safeStr((err && err.message) || err, 300)); } catch (e) { }
  return text;
}

function _die(kind, err, keepAlive, extra) {
  fatal(kind, err, extra);
  if (keepAlive) return;
  if (_exiting) return;
  _exiting = true;
  process.exitCode = 1;
  process.exit(1);   // الكتابة sync، فمفيش داعي نستنى
}

function install(opts) {
  const o = opts || {};
  if (o.dir) _dir = o.dir;
  if (_installed) return;
  _installed = true;
  const keepRej = String(process.env.DIZIEL_KEEP_ALIVE_ON_REJECTION || '') === '1';
  process.on('unhandledRejection', (reason) => {
    const extra = { kept_alive: keepRej };
    if (keepRej) { fatal('unhandledRejection', reason, extra); return; }
    _die('unhandledRejection', reason, false, extra);
  });
  process.on('uncaughtException', (err) => {
    // خطأ متزامن بره أي try: العملية في حالة مش معروفة، فبنخرج بعد التسجيل بدل ما نكمل
    if (o.onFatal) { try { o.onFatal(err); } catch (e) { } }
    _die('uncaughtException', err, false, {});
  });
  return true;
}

module.exports = { install, fatal, note: fatal, logFile: _logFile };   // note = تسجيل من غير خروج (لفشل مايتبلعش)
