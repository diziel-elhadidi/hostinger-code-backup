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

function _line(kind, err, extra) {
  const e = (err && typeof err === 'object') ? err : { message: String(err) };
  return JSON.stringify(Object.assign({
    at: new Date().toISOString(),
    kind,
    pid: process.pid,
    uptime_s: Math.round(process.uptime()),
    node: process.version,
    message: String(e.message === undefined ? e : e.message).slice(0, 500),
    code: e.code || null,
    stack: String(e.stack || '').split('\n').slice(0, 12).join('\n').slice(0, 4000)
  }, extra || {}));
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
  try { console.error('[procsafe] ' + kind + ': ' + String((err && err.message) || err)); } catch (e) { }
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
