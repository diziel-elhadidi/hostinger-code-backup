'use strict';
// ops/paygate-allowlist-check.js — بوابة ما قبل النشر: قايمة المصرّح لهم لتغيير وضع بوابات الفلوس.
// القاعدة (٢٥ ديسمبر ٢٠٢٦): لو القايمة فاضية، أو فيها id مش موجود في برود، أو ناقصة 3/159 ⇒ النشر مايتمش.
//   node ops/paygate-allowlist-check.js            # خروج ١ لو الشرط فشل
//   DZ_PROD_DB=/path/app.db node ops/paygate-allowlist-check.js
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const A = require(path.join(ROOT, 'paygateauth'));
const DB = process.env.DZ_PROD_DB || '/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db';
let bad = 0;
const say = (c, l, x) => { if (!c) { bad++; console.log('PAYGATE_ALLOW_FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('ok ' + l); };
const list = A.allowedIds();
say(list.length > 0, 'القايمة مش فاضية', JSON.stringify(list));
say(list.includes(3) && list.includes(159), 'فيها 3 و159', JSON.stringify(list));
say(!list.includes(4), 'مفيهاش 4 (حساب متعطّل)', JSON.stringify(list));
try {
  const { execFileSync } = require('child_process');
  for (const id of list) {
    const out = execFileSync('sqlite3', ['-readonly', 'file:' + DB + '?mode=ro', 'SELECT id,active FROM users WHERE id=' + Number(id) + ';'], { encoding: 'utf8' }).trim();
    say(!!out, 'الحساب ' + id + ' موجود في برود', out || 'مش موجود');
    if (out) say(/|1$/.test(out), 'الحساب ' + id + ' نشط', out);
  }
} catch (e) { bad++; console.log('PAYGATE_ALLOW_FAIL تعذر قراءة قاعدة برود — ' + (e && e.message)); }
console.log('PAYGATE_ALLOWLIST ' + (bad ? 'BLOCKED' : 'OK') + ' failures=' + bad);
process.exit(bad ? 1 : 0);
