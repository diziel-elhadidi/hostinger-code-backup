'use strict';
// 2026-12-08 (أمن): كتابة أكواد الدخول/الاسترجاع في ملف للتجربة فقط.
// القيود: الملف بيتعمل/بيتظبط على 600، وبيترفض تمامًا على قاعدة الإنتاج.
const fs = require('node:fs');
const P = String(process.env.DIZIEL_OTP_ECHO_FILE || '');
const PROD_DIRS = ['/home/u203575446/ops-data'];
const isProd = () => PROD_DIRS.some((d) => String(process.env.DATA_DIR || '') === d);

function append(user, code) {
  if (!P || isProd()) return false;
  try {
    fs.appendFileSync(P, String(user) + ' ' + String(code) + '\n', { mode: 0o600 });
    try { fs.chmodSync(P, 0o600); } catch { }
    return true;
  } catch { return false; }
}

module.exports = { append, enabled: !!P && !isProd() };
