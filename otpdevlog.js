'use strict';
// OTP-DEV-LOG (١ يناير ٢٠٢٧، أمر main): على بيئة التيست بس، أكواد التحقق بتتكتب في ملف
// خارج الـwebroot عشان وكيل الفحص يقدر يقراها بدل ما نكسر التخزين المشفّر.
// شرط صريح: إعداد env_name لازم يكون "test" — أي قيمة تانية (برود "dashboard") ⇒ مفيش كتابة خالص.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const FILE = path.join(os.homedir(), 'otp-dev-codes.log');
function enabled() {
  try { const D = require('./db'); const S = D.getSettings() || {}; return String(S.env_name || '') === 'test'; } catch (e) { return false; }
}
function log(kind, who, code) {
  try {
    if (!enabled()) return;
    const line = JSON.stringify({ at: new Date().toISOString(), kind: String(kind || ''), who: String(who || ''), code: String(code || '') }) + '\n';
    let lines = [];
    try { lines = fs.readFileSync(FILE, 'utf8').split('\n').filter(Boolean); } catch (e) { lines = []; }
    lines.push(line.trim());
    if (lines.length > 20) lines = lines.slice(lines.length - 20);
    fs.writeFileSync(FILE, lines.join('\n') + '\n', { mode: 0o600 });
    try { fs.chmodSync(FILE, 0o600); } catch (e) {}
  } catch (e) { try { require('./procsafe').note('otpdevlog_write', e); } catch (x) {} }
}
module.exports = { log, FILE, enabled };
