'use strict';
// test/public-no-secret-files.test.js — حارس على تسريب SEC-HTACCESS-INERT (2026-12-25)
//
// اللي ظهر في test/sec-htaccess-parity: التطبيق كان بيخدم /dz-sec-probe.sqlite و /dz-sec-probe.zip
// بـ200 من public/. الإصلاح منع الخدمة، والحارس ده بيمنع إن الملفات نفسها تتحط في الجذر الاستاتيكي
// من الأصل — دفاع تاني مستقل عن قاعدة المنع.
//
// المسموح في public/ (وممنوع خدمته أصلًا بالقاعدة): .htaccess · .gitkeep · .last_build_id
// أي ملف تاني من النوع ده (قاعدة/نسخة/لوج/بيئة/أرشيف) = فشل.
//
//   node test/public-no-secret-files.test.js

const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const PUB = path.join(ROOT, 'public');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const ALLOWED = new Set(['.htaccess', '.gitkeep', '.last_build_id']);
const BAD = /(^\.|\.(bak|old|orig|save|swp|sql|sqlite|db|log|env|zip|tar|gz|tgz|rar|7z)([-.].*)?$)/i;

function scan(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { scan(p, out); continue; }
    if (ALLOWED.has(e.name)) continue;
    if (BAD.test(e.name)) out.push(path.relative(ROOT, p));
  }
  return out;
}

// ١) الشجرة الحالية نضيفة
const found = scan(PUB, []);
ok(found.length === 0, 'SEC-HTACCESS-INERT: مفيش ملفات قاعدة/نسخ/لوج في public/', found.slice(0, 10));

// ٢) الحارس نفسه بيمسك (زرع ملف مؤقت ثم مسحه)
const probe = path.join(PUB, 'dz-guard-probe.sql');
let caught = [];
try {
  fs.writeFileSync(probe, 'CREATE TABLE x(i);');
  caught = scan(PUB, []);
} finally {
  try { fs.unlinkSync(probe); } catch (e) {}
}
ok(caught.length === 1 && /dz-guard-probe\.sql$/.test(caught[0]), 'SEC-HTACCESS-INERT: الحارس بيمسك ملف .sql لو اتحط في public/', caught);

// ٣) بعد المسح رجع نضيف
ok(scan(PUB, []).length === 0, 'SEC-HTACCESS-INERT: الشجرة رجعت نضيفة بعد المسح');

console.log('\nSEC-HTACCESS-INERT guard: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exitCode = fail ? 1 : 0;
