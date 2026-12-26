'use strict';
// ops/load-check.js — فحص تحميل: require لكل ملف وحدة في الجذر و ops/ و monitor/ و templates/.
// السبب (٢٥ ديسمبر ٢٠٢٦): دمج proof-builds-batch2 شال تعريف sourceManifest وساب التصدير،
// فـ الاستدعاء القديم لـ backuparchive بقى بيرمي ReferenceError عند التحميل — ومسار النسخ الاحتياطي وقف بالكامل.
//   node ops/load-check.js        # خروج ١ لو أي ملف رمى ReferenceError/SyntaxError
// نسخة ٢: require جوه نفس العملية (أسرع بكتير من spawn) مع مسح require.cache بين كل ملف.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
// ٢٥ ديسمبر: ops/ مستثناة — فيها أدوات CLI بتعمل تعديلات على ملفات عند التحميل (زي ops/textfix.js)،
// وrequire ليها تنفيذ مش فحص. اللي بيهم للتحميل وقت التشغيل هو الجذر + monitor + templates.
const DIRS = ['', 'monitor', 'templates'];
// سكربتات تطبيق تعديلات: بتعدّل ملفات لما تتحمّل (apply-driver-identity.js بيدوّر على مراسي ويكتب).
// require ليها = تنفيذ مش فحص.
const SKIP = new Set(['ops/textfix.js', 'ops/load-check.js', 'apply-driver-identity.js']);

const before = new Set(Object.keys(require.cache));
let checked = 0; const bad = [];
for (const d of DIRS) {
  const dir = path.join(ROOT, d);
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js')); } catch (e) { continue; }
  for (const f of files) {
    const rel = (d ? d + '/' : '') + f;
    if (SKIP.has(rel)) continue;
    checked++;
    try {
      require(path.join(ROOT, rel));
    } catch (e) {
      const name = (e && e.constructor && e.constructor.name) || '';
      if (name === 'ReferenceError' || name === 'SyntaxError') bad.push(rel + ' :: ' + name + ': ' + String(e.message).slice(0, 120));
    }
    // مسح ما دخل من الملف ده عشان ما يلوّثش اللي بعده
    for (const k of Object.keys(require.cache)) if (!before.has(k)) delete require.cache[k];
  }
}
console.log('LOAD_CHECK checked=' + checked + ' failures=' + bad.length);
for (const b of bad) console.log('LOAD_FAIL ' + b);
process.exit(bad.length ? 1 : 0);
