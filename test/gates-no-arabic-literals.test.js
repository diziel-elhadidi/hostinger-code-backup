'use strict';
// ============================================================================
// test/gates-no-arabic-literals.test.js — حارس صنف GATES (ورقة ٢٨ ديسمبر، القاعدة ٨)
//
// البوابات الأمنية والمالية كانت بتقارن **نص عربي مخزّن** بالحرف. الحارس ده بيمنع أي مقارنة
// نص عربي جديدة تدخل ملفات البوابات، وبيمنع إن القايمة القديمة تعيش للأبد (كلها بتاريخ انتهاء).
//
// القاعدة: `test/gates-arabic-allowlist.json` فيها المقارنات القديمة وعددها وتاريخ انتهائها.
//   - مقارنة مش في القايمة ⇒ فشل.
//   - مقارنة في القايمة لكن عددها زاد ⇒ فشل.
//   - تاريخ الانتهاء عدّى ⇒ فشل.
// وبيتأكد كمان إن دالة التحويل واحدة: `resolveStatusKey` في `statuskeys.js` بس.
//
// التشغيل: node test/gates-no-arabic-literals.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 400) : '')); } else { pass++; console.log('ok ' + l); } };

const ROOT = path.join(__dirname, '..');
const ALLOW = JSON.parse(fs.readFileSync(path.join(__dirname, 'gates-arabic-allowlist.json'), 'utf8'));
const AR = '\u0600-\u06FF';
const PATTERNS = [
  new RegExp('(===|!==|==|!=)\\s*([\'"])([^\'"\\n]*[' + AR + '][^\'"\\n]*)\\2', 'g'),
  new RegExp('(includes|indexOf|startsWith|endsWith)\\(\\s*([\'"])([^\'"\\n]*[' + AR + '][^\'"\\n]*)\\2', 'g'),
  // SQL: نص عربي جوّه شرط استعلام (مش تعيين رسالة) — لازم كلمة SQL قبله
  new RegExp("\\b(SELECT|UPDATE|DELETE FROM|WHERE|AND|OR|SET)\\s[^'\"\\n]*'([^'\"\\n]*[" + AR + "][^'\"\\n]*)'", 'g'),
];
function scan(file) {
  const out = [];
  const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
  lines.forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    for (const p of PATTERNS) { p.lastIndex = 0; let m; while ((m = p.exec(line)) !== null) out.push({ line: i + 1, frag: m[0].replace(/\s+/g, ' ').trim() }); }
  });
  return out;
}

console.log('== GATES: الحارس نفسه ==');
ok('القايمة ليها تاريخ انتهاء', !!ALLOW.expires, ALLOW.expires);
ok('تاريخ الانتهاء لسه في المستقبل (' + ALLOW.expires + ')', Date.parse(ALLOW.expires + 'T23:59:59') > Date.now(), ALLOW.expires);
ok('دالة التحويل واحدة: resolveStatusKey مصدَّرة من statuskeys.js', typeof require('../statuskeys').resolveStatusKey === 'function');
const dupDefs = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && f !== 'statuskeys.js' && /function\s+resolveStatusKey/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
ok('مفيش دالة تحويل تانية في أي ملف', dupDefs.length === 0, dupDefs.join(', '));

console.log('== GATES: مفيش مقارنة نص عربي جديدة ==');
for (const file of Object.keys(ALLOW.files)) {
  const allowed = new Map(ALLOW.files[file].snippets.map((s) => [s.snippet, s.allowed]));
  const found = scan(file);
  const counts = new Map();
  const firstLine = new Map();
  for (const f of found) { counts.set(f.frag, (counts.get(f.frag) || 0) + 1); if (!firstLine.has(f.frag)) firstLine.set(f.frag, f.line); }
  const news = [...counts.keys()].filter((k) => !allowed.has(k));
  const grown = [...counts.entries()].filter(([k, n]) => allowed.has(k) && n > allowed.get(k));
  ok(file + ': مفيش مقارنة نص عربي جديدة', news.length === 0, news.map((k) => '«' + k + '» سطر ' + firstLine.get(k)).join(' · '));
  ok(file + ': مفيش مقارنة قديمة زاد عددها', grown.length === 0, grown.map(([k, n]) => '«' + k + '» ' + n + ' > ' + allowed.get(k)).join(' · '));
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
